begin;

select plan(21);

select has_table('public', 'uber_delivery_webhook_events', 'Uber delivery webhook details exist');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.uber_delivery_webhook_events'::regclass),
  'Uber delivery webhook details have RLS enabled'
);
select ok(
  not has_table_privilege('authenticated', 'public.uber_delivery_webhook_events', 'SELECT'),
  'browser sessions cannot inspect delivery webhook details'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.receive_uber_delivery_event(text, text, timestamptz, text, uuid, text, text, boolean, text)',
    'EXECUTE'
  ),
  'the server boundary can receive an Uber event'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.receive_uber_delivery_event(text, text, timestamptz, text, uuid, text, text, boolean, text)',
    'EXECUTE'
  ),
  'browser sessions cannot invoke the Uber inbox'
);
select hasnt_column(
  'public', 'uber_delivery_webhook_events', 'payload',
  'verified raw payloads are not retained'
);

insert into public.tenants (id, name)
values ('81000000-0000-0000-0000-000000000001', 'Uber webhook tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  '82000000-0000-0000-0000-000000000001',
  '81000000-0000-0000-0000-000000000001',
  'uber-webhook-store', 'Uber webhook store', 'Asia/Tokyo'
);

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id, address_fingerprint,
  amount, currency, quoted_at, expires_at, requested_delivery_at
) values
  ('83000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000001', 'uber_direct', 'webhook-quote-1', repeat('a', 43), 800, 'JPY', now(), now() + interval '1 hour', now() + interval '2 hours'),
  ('83000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000001', 'uber_direct', 'webhook-quote-2', repeat('b', 43), 900, 'JPY', now(), now() + interval '1 hour', now() + interval '2 hours');

insert into public.orders (
  id, tenant_id, store_id, delivery_quote_id, public_reference,
  customer_name, customer_email, customer_phone, delivery_address,
  delivery_address_fingerprint, requested_delivery_at, total_quantity,
  acceptance_rule_snapshot, order_status, preparation_status, subtotal,
  tax_total, provider_delivery_quote_amount, customer_delivery_fee,
  delivery_quote_expires_at, total, currency, calculation_version
) values
  ('84000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000001', '83000000-0000-0000-0000-000000000001', 'uber_webhook_order_1', 'Webhook One', 'one@example.invalid', '+819000000001', '{"line1":"Fictional test"}', repeat('a', 43), now() + interval '2 hours', 1, '{}', 'confirmed', 'ready', 1000, 91, 800, 800, now() + interval '1 hour', 1800, 'JPY', 'test-v1'),
  ('84000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000001', '82000000-0000-0000-0000-000000000001', '83000000-0000-0000-0000-000000000002', 'uber_webhook_order_2', 'Webhook Two', 'two@example.invalid', '+819000000002', '{"line1":"Fictional test"}', repeat('b', 43), now() + interval '2 hours', 1, '{}', 'confirmed', 'ready', 1000, 91, 900, 900, now() + interval '1 hour', 1900, 'JPY', 'test-v1');

insert into public.delivery_request_operations (
  id, tenant_id, store_id, order_id, provider, idempotency_key, status,
  provider_quote_id, provider_delivery_id, resolved_at
) values (
  '85000000-0000-4000-8000-000000000001',
  '81000000-0000-0000-0000-000000000001',
  '82000000-0000-0000-0000-000000000001',
  '84000000-0000-0000-0000-000000000001',
  'uber_direct', 'uber-webhook-request-1', 'succeeded',
  'webhook-quote-1', 'uber-delivery-1', now()
);

insert into public.deliveries (
  tenant_id, store_id, order_id, provider, provider_quote_id,
  provider_delivery_id, status, delivery_fee, currency
) values (
  '81000000-0000-0000-0000-000000000001',
  '82000000-0000-0000-0000-000000000001',
  '84000000-0000-0000-0000-000000000001',
  'uber_direct', 'webhook-quote-1', 'uber-delivery-1',
  'delivery_requested', 800, 'JPY'
);

select is(
  public.receive_uber_delivery_event(
    '86000000-0000-4000-8000-000000000001', 'dapi.status_changed',
    '2026-09-02 00:00:00+00', repeat('a', 43),
    '85000000-0000-4000-8000-000000000001', 'uber-delivery-1',
    'EN_ROUTE_TO_PICKUP', false, 'uber-webhook-receive-1'
  ) ->> 'decision',
  'received', 'a matching verified event enters the inbox'
);
select is(
  (select status from public.webhook_events where provider_event_id = '86000000-0000-4000-8000-000000000001'),
  'received', 'a matching event remains pending for application'
);
select is(
  (select provider_status from public.uber_delivery_webhook_events where external_id = '85000000-0000-4000-8000-000000000001'),
  'EN_ROUTE_TO_PICKUP', 'only the parsed delivery fields are retained'
);
select is(
  public.receive_uber_delivery_event(
    '86000000-0000-4000-8000-000000000001', 'dapi.status_changed',
    '2026-09-02 00:00:00+00', repeat('a', 43),
    '85000000-0000-4000-8000-000000000001', 'uber-delivery-1',
    'EN_ROUTE_TO_PICKUP', false, 'uber-webhook-receive-2'
  ) ->> 'decision',
  'duplicate', 'an exact replay is acknowledged without another event'
);
select is(
  (select attempt_count from public.webhook_events where provider_event_id = '86000000-0000-4000-8000-000000000001'),
  2, 'exact replays are counted for operations'
);
select is(
  (select count(*) from public.uber_delivery_webhook_events where webhook_event_id = (
    select id from public.webhook_events where provider_event_id = '86000000-0000-4000-8000-000000000001'
  )),
  1::bigint, 'exact replays cannot duplicate detail rows'
);
select is(
  public.receive_uber_delivery_event(
    '86000000-0000-4000-8000-000000000001', 'dapi.status_changed',
    '2026-09-02 00:00:00+00', repeat('b', 43),
    '85000000-0000-4000-8000-000000000001', 'uber-delivery-1',
    'EN_ROUTE_TO_PICKUP', false, 'uber-webhook-tamper-1'
  ) ->> 'error_code',
  'WEBHOOK_EVENT_PAYLOAD_MISMATCH', 'the same provider ID cannot be replayed with another payload'
);

select is(
  public.receive_uber_delivery_event(
    '86000000-0000-4000-8000-000000000002', 'dapi.status_changed',
    '2026-09-02 00:01:00+00', repeat('c', 43),
    '85000000-0000-4000-8000-000000000002', 'uber-delivery-2',
    'SCHEDULED', false, 'uber-webhook-early-1'
  ) ->> 'error_code',
  'UBER_DELIVERY_MISMATCH', 'an event arriving before its delivery is fail-closed'
);
select is(
  (select status from public.webhook_events where provider_event_id = '86000000-0000-4000-8000-000000000002'),
  'failed', 'an early event remains available for provider retry'
);

insert into public.delivery_request_operations (
  id, tenant_id, store_id, order_id, provider, idempotency_key, status,
  provider_quote_id, provider_delivery_id, resolved_at
) values (
  '85000000-0000-4000-8000-000000000002',
  '81000000-0000-0000-0000-000000000001',
  '82000000-0000-0000-0000-000000000001',
  '84000000-0000-0000-0000-000000000002',
  'uber_direct', 'uber-webhook-request-2', 'succeeded',
  'webhook-quote-2', 'uber-delivery-2', now()
);
insert into public.deliveries (
  tenant_id, store_id, order_id, provider, provider_quote_id,
  provider_delivery_id, status, delivery_fee, currency
) values (
  '81000000-0000-0000-0000-000000000001',
  '82000000-0000-0000-0000-000000000001',
  '84000000-0000-0000-0000-000000000002',
  'uber_direct', 'webhook-quote-2', 'uber-delivery-2',
  'delivery_requested', 900, 'JPY'
);

select is(
  public.receive_uber_delivery_event(
    '86000000-0000-4000-8000-000000000002', 'dapi.status_changed',
    '2026-09-02 00:01:00+00', repeat('c', 43),
    '85000000-0000-4000-8000-000000000002', 'uber-delivery-2',
    'SCHEDULED', false, 'uber-webhook-early-2'
  ) ->> 'decision',
  'received', 'an exact retry recovers after the delivery transaction commits'
);
select is(
  (select status from public.webhook_events where provider_event_id = '86000000-0000-4000-8000-000000000002'),
  'received', 'a recovered event returns to the pending queue'
);
select is(
  public.receive_uber_delivery_event(
    '86000000-0000-4000-8000-000000000003', 'dapi.status_changed',
    '2026-09-02 00:02:00+00', repeat('d', 43),
    '85000000-0000-4000-8000-000000000001', 'another-delivery',
    'COMPLETED', false, 'uber-webhook-wrong-delivery'
  ) ->> 'error_code',
  'UBER_DELIVERY_MISMATCH', 'an external operation cannot authorize another delivery ID'
);
select throws_ok(
  $$select public.receive_uber_delivery_event('not-a-uuid', 'dapi.status_changed', now(), repeat('e', 43), '85000000-0000-4000-8000-000000000001', 'uber-delivery-1', 'COMPLETED', false, 'uber-webhook-invalid-id')$$,
  'P0001', 'UBER_WEBHOOK_INPUT_INVALID', 'malformed event IDs are rejected'
);
select throws_ok(
  $$select public.receive_uber_delivery_event('86000000-0000-4000-8000-000000000004', 'dapi.status_changed', now(), repeat('+', 43), '85000000-0000-4000-8000-000000000001', 'uber-delivery-1', 'COMPLETED', false, 'uber-webhook-invalid-hash')$$,
  'P0001', 'UBER_WEBHOOK_INPUT_INVALID', 'non-base64url payload hashes are rejected'
);
select throws_ok(
  $$select public.receive_uber_delivery_event('86000000-0000-4000-8000-000000000005', 'dapi.status_changed', now(), repeat('f', 43), '85000000-0000-4000-8000-000000000001', 'uber-delivery-1', 'DELIVERED-ish', false, 'uber-webhook-invalid-status')$$,
  'P0001', 'UBER_WEBHOOK_INPUT_INVALID', 'unknown provider states are rejected'
);

select * from finish();
rollback;
