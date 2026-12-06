begin;

create function app_private.rotate_order_access_token(
  p_store_id uuid,
  p_order_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant_id uuid;
begin
  select orders.tenant_id
  into v_tenant_id
  from public.orders
  where orders.store_id = p_store_id
    and orders.id = p_order_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;

  update public.order_access_tokens as token
  set revoked_at = transaction_timestamp()
  where token.store_id = p_store_id
    and token.order_id = p_order_id
    and token.revoked_at is null;

  insert into public.order_access_tokens (
    tenant_id, store_id, order_id, token_hash, expires_at
  ) values (
    v_tenant_id, p_store_id, p_order_id, p_token_hash, p_expires_at
  );
end;
$$;

revoke all on function app_private.rotate_order_access_token(uuid, uuid, text, timestamptz)
  from public;

create function public.begin_checkout(
  p_store_slug text,
  p_idempotency_key text,
  p_request_hash text,
  p_delivery_quote_id uuid,
  p_public_reference text,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address jsonb,
  p_delivery_address_fingerprint text,
  p_requested_delivery_at timestamptz,
  p_items jsonb,
  p_payment_provider text,
  p_order_access_token_hash text,
  p_order_access_token_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := transaction_timestamp();
  v_store_id uuid;
  v_scope text;
  v_inserted integer;
  v_record public.idempotency_records%rowtype;
  v_created record;
  v_context jsonb;
begin
  select store.id
  into v_store_id
  from public.stores as store
  where store.slug = p_store_slug;

  if not found then
    raise exception using errcode = 'P0001', message = 'STORE_NOT_FOUND';
  end if;

  v_scope := 'checkout:' || v_store_id::text;

  insert into public.idempotency_records (
    scope, idempotency_key, request_hash, status, locked_until
  ) values (
    v_scope, p_idempotency_key, p_request_hash, 'processing', v_now + interval '2 minutes'
  )
  on conflict (scope, idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;

  select record.*
  into v_record
  from public.idempotency_records as record
  where record.scope = v_scope
    and record.idempotency_key = p_idempotency_key
  for update;

  if v_record.request_hash <> p_request_hash then
    raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_KEY_REUSED';
  end if;

  if v_inserted = 0 and v_record.status = 'completed' then
    perform app_private.rotate_order_access_token(
      v_store_id,
      (v_record.response_body ->> 'order_id')::uuid,
      p_order_access_token_hash,
      p_order_access_token_expires_at
    );
    return v_record.response_body || jsonb_build_object('decision', 'replay');
  end if;

  if v_inserted = 0
    and v_record.status = 'processing'
    and v_record.locked_until > v_now
  then
    raise exception using errcode = 'P0001', message = 'CHECKOUT_IN_PROGRESS';
  end if;

  if v_inserted = 0 and v_record.response_body ? 'order_id' then
    update public.idempotency_records as record
    set status = 'processing',
        locked_until = v_now + interval '2 minutes',
        completed_at = null
    where record.id = v_record.id;

    perform app_private.rotate_order_access_token(
      v_store_id,
      (v_record.response_body ->> 'order_id')::uuid,
      p_order_access_token_hash,
      p_order_access_token_expires_at
    );
    return v_record.response_body || jsonb_build_object('decision', 'execute');
  end if;

  select created.order_id, created.payment_id
  into v_created
  from public.create_order(
    v_store_id,
    p_delivery_quote_id,
    p_public_reference,
    p_customer_name,
    p_customer_email,
    p_customer_phone,
    p_delivery_address,
    p_delivery_address_fingerprint,
    p_requested_delivery_at,
    p_items,
    p_payment_provider,
    p_order_access_token_hash,
    p_order_access_token_expires_at
  ) as created;

  select jsonb_build_object(
    'store_id', orders.store_id,
    'order_id', orders.id,
    'payment_id', payment.id,
    'public_reference', orders.public_reference,
    'amount', payment.amount,
    'currency', payment.currency,
    'provider_checkout_id', payment.provider_checkout_id,
    'redirect_url', null
  )
  into v_context
  from public.orders
  join public.payments as payment
    on payment.tenant_id = orders.tenant_id
    and payment.store_id = orders.store_id
    and payment.order_id = orders.id
  where orders.store_id = v_store_id
    and orders.id = v_created.order_id
    and payment.id = v_created.payment_id;

  update public.idempotency_records as record
  set response_body = v_context,
      locked_until = v_now + interval '2 minutes'
  where record.id = v_record.id;

  return v_context || jsonb_build_object('decision', 'execute');
end;
$$;

create function public.complete_checkout(
  p_store_id uuid,
  p_idempotency_key text,
  p_request_hash text,
  p_payment_id uuid,
  p_provider_checkout_id text,
  p_redirect_url text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_scope constant text := 'checkout:' || p_store_id::text;
  v_record public.idempotency_records%rowtype;
  v_payment public.payments%rowtype;
  v_response jsonb;
begin
  select record.*
  into v_record
  from public.idempotency_records as record
  where record.scope = v_scope
    and record.idempotency_key = p_idempotency_key
  for update;

  if not found
    or v_record.request_hash <> p_request_hash
    or (v_record.response_body ->> 'payment_id')::uuid <> p_payment_id
  then
    raise exception using errcode = 'P0001', message = 'CHECKOUT_CONTEXT_MISMATCH';
  end if;

  select payment.*
  into v_payment
  from public.payments as payment
  where payment.store_id = p_store_id
    and payment.id = p_payment_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'PAYMENT_NOT_FOUND';
  end if;
  if v_payment.provider_checkout_id is not null
    and v_payment.provider_checkout_id <> p_provider_checkout_id
  then
    raise exception using errcode = 'P0001', message = 'PAYMENT_CHECKOUT_CONFLICT';
  end if;

  update public.payments as payment
  set provider_checkout_id = p_provider_checkout_id
  where payment.id = p_payment_id;

  v_response := (v_record.response_body - 'last_error_code') || jsonb_build_object(
    'provider_checkout_id', p_provider_checkout_id,
    'redirect_url', p_redirect_url
  );

  update public.idempotency_records as record
  set status = 'completed',
      response_status = 201,
      response_body = v_response,
      completed_at = transaction_timestamp(),
      locked_until = transaction_timestamp()
  where record.id = v_record.id;

  return v_response;
end;
$$;

create function public.fail_checkout(
  p_store_id uuid,
  p_idempotency_key text,
  p_request_hash text,
  p_payment_id uuid,
  p_error_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_scope constant text := 'checkout:' || p_store_id::text;
begin
  if char_length(p_error_code) < 1 or char_length(p_error_code) > 100 then
    raise exception using errcode = 'P0001', message = 'CHECKOUT_ERROR_CODE_INVALID';
  end if;

  update public.idempotency_records as record
  set status = 'failed',
      locked_until = transaction_timestamp(),
      completed_at = null,
      response_body = record.response_body || jsonb_build_object(
        'last_error_code', p_error_code
      )
  where record.scope = v_scope
    and record.idempotency_key = p_idempotency_key
    and record.request_hash = p_request_hash
    and record.response_body ->> 'payment_id' = p_payment_id::text
    and record.status <> 'completed';

  if not found then
    if exists (
      select 1
      from public.idempotency_records as record
      where record.scope = v_scope
        and record.idempotency_key = p_idempotency_key
        and record.request_hash = p_request_hash
        and record.response_body ->> 'payment_id' = p_payment_id::text
        and record.status = 'completed'
    ) then
      return;
    end if;

    raise exception using errcode = 'P0001', message = 'CHECKOUT_CONTEXT_MISMATCH';
  end if;

end;
$$;

comment on function public.begin_checkout(text, text, text, uuid, text, text, text, text, jsonb, text, timestamptz, jsonb, text, text, timestamptz) is
  'Claims a checkout idempotency key and creates or resumes its order atomically.';
comment on function public.complete_checkout(uuid, text, text, uuid, text, text) is
  'Attaches one provider checkout and completes the replayable checkout response atomically.';
comment on function public.fail_checkout(uuid, text, text, uuid, text) is
  'Marks a provider checkout attempt as retryable without discarding its order context.';

revoke all on function public.begin_checkout(text, text, text, uuid, text, text, text, text, jsonb, text, timestamptz, jsonb, text, text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.complete_checkout(uuid, text, text, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.fail_checkout(uuid, text, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.begin_checkout(text, text, text, uuid, text, text, text, text, jsonb, text, timestamptz, jsonb, text, text, timestamptz)
  to service_role;
grant execute on function public.complete_checkout(uuid, text, text, uuid, text, text)
  to service_role;
grant execute on function public.fail_checkout(uuid, text, text, uuid, text)
  to service_role;

revoke insert, update, delete on public.idempotency_records from service_role;

commit;
