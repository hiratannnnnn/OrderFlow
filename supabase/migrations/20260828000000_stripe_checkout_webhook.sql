begin;

alter table public.payments
  add column last_provider_event_occurred_at timestamptz;

comment on column public.payments.last_provider_event_occurred_at is
  'Provider occurrence time of the latest applied payment event; used to ignore out-of-order webhooks.';

create function public.process_stripe_checkout_event(
  p_event_id text,
  p_event_type text,
  p_occurred_at timestamptz,
  p_payload_hash text,
  p_provider_checkout_id text,
  p_provider_payment_id text,
  p_payment_id uuid,
  p_order_id uuid,
  p_amount integer,
  p_currency text,
  p_payment_status text,
  p_outcome text,
  p_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted_id uuid;
  v_existing_hash text;
  v_event_status text;
  v_payment_status text;
  v_order_status text;
  v_store_id uuid;
  v_last_occurred_at timestamptz;
  v_existing_payment_id text;
  v_provider_payment_id text := nullif(p_provider_payment_id, '');
begin
  perform app_private.assert_state_request_id(p_request_id);

  if p_event_id is null or p_event_id !~ '^evt_[A-Za-z0-9_]+$'
    or char_length(p_event_id) > 255
    or p_event_type not in (
      'checkout.session.completed',
      'checkout.session.async_payment_succeeded',
      'checkout.session.async_payment_failed',
      'checkout.session.expired'
    )
    or p_occurred_at is null
    or p_payload_hash is null or char_length(p_payload_hash) <> 43
    or p_provider_checkout_id is null
    or p_provider_checkout_id !~ '^cs_(test|live)_[A-Za-z0-9_]+$'
    or char_length(p_provider_checkout_id) > 255
    or v_provider_payment_id is not null
      and (v_provider_payment_id !~ '^pi_[A-Za-z0-9_]+$'
        or char_length(v_provider_payment_id) > 255)
    or p_amount is null or p_amount < 0
    or p_currency is null or p_currency !~ '^[A-Z]{3}$'
    or p_payment_status not in ('paid', 'unpaid', 'no_payment_required')
    or p_outcome is null or p_outcome not in ('paid', 'failed', 'ignored')
  then
    raise exception using errcode = 'P0001', message = 'STRIPE_WEBHOOK_INPUT_INVALID';
  end if;

  if (
    p_event_type = 'checkout.session.completed'
    and (
      (p_payment_status = 'unpaid' and p_outcome <> 'ignored')
      or (p_payment_status <> 'unpaid' and p_outcome <> 'paid')
    )
  ) or (
    p_event_type = 'checkout.session.async_payment_succeeded'
    and (p_payment_status <> 'paid' or p_outcome <> 'paid')
  ) or (
    p_event_type in ('checkout.session.async_payment_failed', 'checkout.session.expired')
    and (p_payment_status <> 'unpaid' or p_outcome <> 'failed')
  ) then
    raise exception using errcode = 'P0001', message = 'STRIPE_WEBHOOK_OUTCOME_INVALID';
  end if;

  insert into public.webhook_events (
    provider, provider_event_id, event_type, provider_occurred_at,
    payload_hash, status, attempt_count
  ) values (
    'stripe', p_event_id, p_event_type, p_occurred_at,
    p_payload_hash, 'processing', 1
  )
  on conflict (provider, provider_event_id) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is null then
    select event.payload_hash, event.status
    into v_existing_hash, v_event_status
    from public.webhook_events as event
    where event.provider = 'stripe' and event.provider_event_id = p_event_id
    for update;

    if v_existing_hash <> p_payload_hash then
      return jsonb_build_object(
        'decision', 'failed', 'error_code', 'WEBHOOK_EVENT_PAYLOAD_MISMATCH'
      );
    end if;

    if v_event_status in ('processed', 'ignored') then
      select payment.status, orders.order_status
      into v_payment_status, v_order_status
      from public.payments as payment
      join public.orders as orders
        on orders.tenant_id = payment.tenant_id
        and orders.store_id = payment.store_id
        and orders.id = payment.order_id
      where payment.id = p_payment_id and orders.id = p_order_id;

      return jsonb_build_object(
        'decision', 'duplicate',
        'payment_status', coalesce(v_payment_status, 'unknown'),
        'order_status', coalesce(v_order_status, 'unknown')
      );
    end if;

    update public.webhook_events as event
    set status = 'processing', attempt_count = event.attempt_count + 1,
        last_error_code = null, processed_at = null
    where event.provider = 'stripe' and event.provider_event_id = p_event_id;
  end if;

  select payment.status, orders.order_status, payment.store_id,
         payment.last_provider_event_occurred_at, payment.provider_payment_id
  into v_payment_status, v_order_status, v_store_id,
       v_last_occurred_at, v_existing_payment_id
  from public.payments as payment
  join public.orders as orders
    on orders.tenant_id = payment.tenant_id
    and orders.store_id = payment.store_id
    and orders.id = payment.order_id
  where payment.id = p_payment_id
    and orders.id = p_order_id
    and payment.provider = 'stripe'
    and payment.provider_checkout_id = p_provider_checkout_id
    and payment.amount = p_amount
    and payment.currency = p_currency
  for update of payment, orders;

  if not found then
    update public.webhook_events
    set status = 'failed', last_error_code = 'STRIPE_PAYMENT_MISMATCH'
    where provider = 'stripe' and provider_event_id = p_event_id;
    return jsonb_build_object(
      'decision', 'failed', 'error_code', 'STRIPE_PAYMENT_MISMATCH'
    );
  end if;

  if v_existing_payment_id is not null
    and v_provider_payment_id is not null
    and v_existing_payment_id <> v_provider_payment_id
  then
    update public.webhook_events
    set status = 'failed', last_error_code = 'STRIPE_PAYMENT_ID_MISMATCH'
    where provider = 'stripe' and provider_event_id = p_event_id;
    return jsonb_build_object(
      'decision', 'failed', 'error_code', 'STRIPE_PAYMENT_ID_MISMATCH'
    );
  end if;

  if v_last_occurred_at is not null and p_occurred_at < v_last_occurred_at then
    update public.webhook_events
    set status = 'ignored', processed_at = statement_timestamp()
    where provider = 'stripe' and provider_event_id = p_event_id;
    return jsonb_build_object(
      'decision', 'ignored',
      'payment_status', v_payment_status,
      'order_status', v_order_status
    );
  end if;

  if p_outcome = 'ignored' or (p_outcome = 'failed' and v_payment_status = 'paid') then
    update public.webhook_events
    set status = 'ignored', processed_at = statement_timestamp()
    where provider = 'stripe' and provider_event_id = p_event_id;
    return jsonb_build_object(
      'decision', 'ignored',
      'payment_status', v_payment_status,
      'order_status', v_order_status
    );
  end if;

  if p_outcome = 'paid' and v_payment_status = 'failed' then
    update public.webhook_events
    set status = 'failed', last_error_code = 'PAYMENT_TERMINAL_CONFLICT'
    where provider = 'stripe' and provider_event_id = p_event_id;
    return jsonb_build_object(
      'decision', 'failed', 'error_code', 'PAYMENT_TERMINAL_CONFLICT'
    );
  end if;

  v_payment_status := public.record_payment_outcome(
    v_store_id, p_payment_id, p_outcome, p_event_id, p_request_id,
    'webhook:stripe'
  );

  update public.payments
  set provider_payment_id = coalesce(provider_payment_id, v_provider_payment_id),
      last_provider_event_occurred_at = p_occurred_at
  where id = p_payment_id and store_id = v_store_id;

  if p_outcome = 'paid' then
    v_order_status := public.confirm_order(
      v_store_id, p_order_id, p_request_id, 'webhook:stripe'
    );
  end if;

  update public.webhook_events
  set status = 'processed', processed_at = statement_timestamp()
  where provider = 'stripe' and provider_event_id = p_event_id;

  return jsonb_build_object(
    'decision', 'processed',
    'payment_status', v_payment_status,
    'order_status', v_order_status
  );
end;
$$;

comment on function public.process_stripe_checkout_event(
  text, text, timestamptz, text, text, text, uuid, uuid,
  integer, text, text, text, text
) is
  'Atomically deduplicates a verified Stripe Checkout event, validates trusted payment identity and totals, and applies its monotonic result.';

revoke all on function public.process_stripe_checkout_event(
  text, text, timestamptz, text, text, text, uuid, uuid,
  integer, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.process_stripe_checkout_event(
  text, text, timestamptz, text, text, text, uuid, uuid,
  integer, text, text, text, text
) to service_role;

commit;
