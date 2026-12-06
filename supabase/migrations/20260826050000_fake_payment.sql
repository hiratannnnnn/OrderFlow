begin;

create function public.complete_fake_payment(
  p_public_reference text,
  p_token_hash text,
  p_provider_checkout_id text,
  p_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_store_id uuid;
  v_payment_id uuid;
  v_payment_status text;
  v_order_status text;
begin
  perform app_private.assert_state_request_id(p_request_id);

  if p_provider_checkout_id is null
    or p_provider_checkout_id !~ '^cs_fake_[0-9a-f]{32}$'
  then
    raise exception using errcode = 'P0001', message = 'ORDER_ACCESS_DENIED';
  end if;

  select orders.id, orders.store_id, payment.id, payment.status, orders.order_status
  into v_order_id, v_store_id, v_payment_id, v_payment_status, v_order_status
  from public.orders as orders
  join public.order_access_tokens as token
    on token.tenant_id = orders.tenant_id
    and token.store_id = orders.store_id
    and token.order_id = orders.id
  join public.payments as payment
    on payment.tenant_id = orders.tenant_id
    and payment.store_id = orders.store_id
    and payment.order_id = orders.id
  where orders.public_reference = p_public_reference
    and token.token_hash = p_token_hash
    and token.revoked_at is null
    and token.expires_at > statement_timestamp()
    and payment.provider = 'fake_payment'
    and payment.provider_checkout_id = p_provider_checkout_id
  order by payment.created_at desc, payment.id desc
  limit 1
  for update of orders, payment;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_ACCESS_DENIED';
  end if;

  if v_payment_status = 'paid' and v_order_status in ('confirmed', 'completed') then
    return jsonb_build_object(
      'public_reference', p_public_reference,
      'payment_status', v_payment_status,
      'order_status', v_order_status
    );
  end if;

  if v_payment_status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'INVALID_PAYMENT_TRANSITION';
  end if;

  v_payment_status := public.record_payment_outcome(
    v_store_id,
    v_payment_id,
    'paid',
    'fake:' || p_provider_checkout_id,
    p_request_id
  );
  v_order_status := public.confirm_order(v_store_id, v_order_id, p_request_id);

  return jsonb_build_object(
    'public_reference', p_public_reference,
    'payment_status', v_payment_status,
    'order_status', v_order_status
  );
end;
$$;

comment on function public.complete_fake_payment(text, text, text, text) is
  'Completes a token-authorized Fake payment and confirms its order atomically for local testing.';

revoke all on function public.complete_fake_payment(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.complete_fake_payment(text, text, text, text)
  to service_role;

commit;
