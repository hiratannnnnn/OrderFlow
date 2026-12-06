begin;

select plan(27);

select has_table('public', 'delivery_request_operations', 'delivery request reservations exist');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.delivery_request_operations'::regclass),
  'delivery request reservations have RLS enabled'
);
select ok(
  not has_table_privilege('authenticated', 'public.delivery_request_operations', 'SELECT'),
  'browser sessions cannot inspect delivery request reservations'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.reserve_admin_delivery_request(uuid, uuid, text, text, uuid)',
    'EXECUTE'
  ),
  'only the server boundary can reserve a delivery request'
);

insert into public.tenants (id, name)
values ('71000000-0000-0000-0000-000000000001', 'Delivery request tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  '72000000-0000-0000-0000-000000000001',
  '71000000-0000-0000-0000-000000000001',
  'delivery-request-store', 'Delivery request store', 'Asia/Tokyo'
);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  (
    '71100000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'request-active@example.invalid', '',
    now(), now(), now()
  ),
  (
    '71100000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'request-inactive@example.invalid', '',
    now(), now(), now()
  );

insert into public.admin_memberships (
  tenant_id, store_id, user_id, role, is_active
) values
  (
    '71000000-0000-0000-0000-000000000001',
    '72000000-0000-0000-0000-000000000001',
    '71100000-0000-4000-8000-000000000001', 'staff', true
  ),
  (
    '71000000-0000-0000-0000-000000000001',
    '72000000-0000-0000-0000-000000000001',
    '71100000-0000-4000-8000-000000000002', 'staff', false
  );

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id, address_fingerprint,
  amount, currency, quoted_at, expires_at, requested_delivery_at
) values
  ('73000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 'fake_delivery', 'request-quote-1', repeat('a', 43), 800, 'JPY', now(), now() + interval '1 hour', now() + interval '2 hours'),
  ('73000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 'fake_delivery', 'request-quote-2', repeat('b', 43), 900, 'JPY', now(), now() + interval '1 hour', now() + interval '2 hours'),
  ('73000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 'fake_delivery', 'request-quote-3', repeat('c', 43), 1000, 'JPY', now(), now() + interval '1 hour', now() + interval '2 hours'),
  ('73000000-0000-0000-0000-000000000004', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 'fake_delivery', 'request-quote-4', repeat('d', 43), 1100, 'JPY', now(), now() + interval '1 hour', now() + interval '2 hours');

insert into public.orders (
  id, tenant_id, store_id, delivery_quote_id, public_reference,
  customer_name, customer_email, customer_phone, delivery_address,
  delivery_address_fingerprint, requested_delivery_at, total_quantity,
  acceptance_rule_snapshot, order_status, preparation_status, subtotal,
  tax_total, provider_delivery_quote_amount, customer_delivery_fee,
  delivery_quote_expires_at, total, currency, calculation_version
) values
  ('74000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000001', 'delivery_request_ready_1', 'Ready One', 'ready1@example.invalid', '+819000000001', '{"line1":"Fictional test"}', repeat('a', 43), now() + interval '2 hours', 1, '{}', 'confirmed', 'ready', 1000, 91, 800, 800, now() + interval '1 hour', 1800, 'JPY', 'test-v1'),
  ('74000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000002', 'delivery_request_ready_2', 'Ready Two', 'ready2@example.invalid', '+819000000002', '{"line1":"Fictional test"}', repeat('b', 43), now() + interval '2 hours', 1, '{}', 'confirmed', 'ready', 1000, 91, 900, 900, now() + interval '1 hour', 1900, 'JPY', 'test-v1'),
  ('74000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000003', 'delivery_request_ready_3', 'Ready Three', 'ready3@example.invalid', '+819000000003', '{"line1":"Fictional test"}', repeat('c', 43), now() + interval '2 hours', 1, '{}', 'confirmed', 'ready', 1000, 91, 1000, 1000, now() + interval '1 hour', 2000, 'JPY', 'test-v1'),
  ('74000000-0000-0000-0000-000000000004', '71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000004', 'delivery_request_not_ready', 'Not Ready', 'notready@example.invalid', '+819000000004', '{"line1":"Fictional test"}', repeat('d', 43), now() + interval '2 hours', 1, '{}', 'confirmed', 'preparing', 1000, 91, 1100, 1100, now() + interval '1 hour', 2100, 'JPY', 'test-v1');

insert into public.payments (
  tenant_id, store_id, order_id, provider, status, amount, currency
) values
  ('71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', 'fake_payment', 'paid', 1800, 'JPY'),
  ('71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000002', 'fake_payment', 'paid', 1900, 'JPY'),
  ('71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000003', 'fake_payment', 'paid', 2000, 'JPY'),
  ('71000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000004', 'fake_payment', 'paid', 2100, 'JPY');

select throws_ok(
  $$select public.reserve_admin_delivery_request('72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', 'uber_direct', 'request-inactive-1', '71100000-0000-4000-8000-000000000002')$$,
  'P0001', 'ADMIN_ACTOR_FORBIDDEN', 'inactive staff cannot reserve an external delivery'
);
select throws_ok(
  $$select public.reserve_admin_delivery_request('72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000004', 'uber_direct', 'request-not-ready', '71100000-0000-4000-8000-000000000001')$$,
  'P0001', 'ORDER_DELIVERY_PREREQUISITE_NOT_MET', 'an unready order cannot reserve a delivery'
);
select throws_ok(
  $$select public.reserve_admin_delivery_request('72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', 'Bad Provider', 'request-provider', '71100000-0000-4000-8000-000000000001')$$,
  'P0001', 'DELIVERY_PROVIDER_INVALID', 'invalid provider names are rejected'
);

create temporary table first_reservation as
select public.reserve_admin_delivery_request(
  '72000000-0000-0000-0000-000000000001',
  '74000000-0000-0000-0000-000000000001', 'uber_direct',
  'request-ready-one', '71100000-0000-4000-8000-000000000001'
) as result;

select is(result ->> 'should_execute', 'true', 'the first reservation owns the provider execution') from first_reservation;
select is(
  (select status from public.delivery_request_operations where id = ((select result ->> 'operation_id' from first_reservation))::uuid),
  'reserved', 'the operation is durable before the provider call'
);
select is(
  (select actor_user_id from public.audit_logs where action = 'delivery.request_reserved' and resource_id = (select result ->> 'operation_id' from first_reservation)),
  '71100000-0000-4000-8000-000000000001'::uuid,
  'the verified human actor is audited'
);
select is(
  (public.reserve_admin_delivery_request('72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', 'uber_direct', 'request-ready-one', '71100000-0000-4000-8000-000000000001') ->> 'should_execute'),
  'false', 'an identical retry cannot execute the provider twice'
);
select throws_ok(
  $$select public.reserve_admin_delivery_request('72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', 'fake_delivery', 'request-ready-one', '71100000-0000-4000-8000-000000000001')$$,
  'P0001', 'IDEMPOTENCY_KEY_REUSED', 'an idempotency key cannot change provider payload'
);
select throws_ok(
  $$select public.reserve_admin_delivery_request('72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', 'uber_direct', 'request-ready-other', '71100000-0000-4000-8000-000000000001')$$,
  'P0001', 'DELIVERY_REQUEST_ALREADY_RESERVED', 'a second key cannot reserve the same order'
);
select throws_ok(
  format(
    $$select public.succeed_admin_delivery_request('72000000-0000-0000-0000-000000000001', %L, 'dqt_new', 'del_invalid', -1, 'JPY', null, null, 'request-success-bad', '71100000-0000-4000-8000-000000000001')$$,
    (select result ->> 'operation_id' from first_reservation)
  ),
  'P0001', 'DELIVERY_REQUEST_RESULT_INVALID', 'negative provider fees cannot become a delivery'
);
select is(
  public.succeed_admin_delivery_request(
    '72000000-0000-0000-0000-000000000001',
    ((select result ->> 'operation_id' from first_reservation))::uuid,
    'dqt_new', 'del_external_1', 875, 'JPY',
    now() + interval '20 minutes', now() + interval '45 minutes',
    'request-success-one', '71100000-0000-4000-8000-000000000001'
  ),
  'succeeded', 'a valid provider result atomically succeeds'
);
select is(
  (select count(*) from public.deliveries where order_id = '74000000-0000-0000-0000-000000000001'),
  1::bigint, 'success creates exactly one delivery'
);
select is(
  (select provider_delivery_id from public.deliveries where order_id = '74000000-0000-0000-0000-000000000001'),
  'del_external_1', 'the external delivery ID is persisted'
);
select is(
  (select delivery_fee from public.deliveries where order_id = '74000000-0000-0000-0000-000000000001'),
  875, 'the provider delivery cost remains separate from the customer fee'
);
select is(
  public.succeed_admin_delivery_request(
    '72000000-0000-0000-0000-000000000001',
    ((select result ->> 'operation_id' from first_reservation))::uuid,
    'dqt_new', 'del_external_1', 875, 'JPY', null, null,
    'request-success-replay', '71100000-0000-4000-8000-000000000001'
  ),
  'succeeded', 'the same external result replays without another delivery'
);
select is(
  (select count(*) from public.audit_logs where action = 'delivery.request_succeeded' and resource_id = (select result ->> 'operation_id' from first_reservation)),
  1::bigint, 'success replay does not duplicate its audit event'
);

create temporary table ambiguous_reservation as
select public.reserve_admin_delivery_request(
  '72000000-0000-0000-0000-000000000001',
  '74000000-0000-0000-0000-000000000002', 'uber_direct',
  'request-ready-two', '71100000-0000-4000-8000-000000000001'
) as result;
select is(
  public.fail_admin_delivery_request(
    '72000000-0000-0000-0000-000000000001',
    ((select result ->> 'operation_id' from ambiguous_reservation))::uuid,
    'ambiguous', 'PROVIDER_RESULT_UNKNOWN', 'request-ambiguous-one',
    '71100000-0000-4000-8000-000000000001'
  ),
  'ambiguous', 'a post-send timeout is recorded separately from rejection'
);
select is(
  (select count(*) from public.deliveries where order_id = '74000000-0000-0000-0000-000000000002'),
  0::bigint, 'an ambiguous result is never fabricated as a successful delivery'
);
select throws_ok(
  $$select public.reserve_admin_delivery_request('72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000002', 'uber_direct', 'request-after-unknown', '71100000-0000-4000-8000-000000000001')$$,
  'P0001', 'DELIVERY_REQUEST_ALREADY_RESERVED', 'an ambiguous result blocks a duplicate courier request'
);

create temporary table rejected_reservation as
select public.reserve_admin_delivery_request(
  '72000000-0000-0000-0000-000000000001',
  '74000000-0000-0000-0000-000000000003', 'uber_direct',
  'request-ready-three', '71100000-0000-4000-8000-000000000001'
) as result;
select is(
  public.fail_admin_delivery_request(
    '72000000-0000-0000-0000-000000000001',
    ((select result ->> 'operation_id' from rejected_reservation))::uuid,
    'rejected', 'PROVIDER_REJECTED', 'request-rejected-one',
    '71100000-0000-4000-8000-000000000001'
  ),
  'rejected', 'a definitive rejection is recorded explicitly'
);
select is(
  public.fail_admin_delivery_request(
    '72000000-0000-0000-0000-000000000001',
    ((select result ->> 'operation_id' from rejected_reservation))::uuid,
    'rejected', 'PROVIDER_REJECTED', 'request-rejected-replay',
    '71100000-0000-4000-8000-000000000001'
  ),
  'rejected', 'a rejected result is idempotent'
);
select is(
  (public.reserve_admin_delivery_request('72000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000003', 'uber_direct', 'request-after-reject', '71100000-0000-4000-8000-000000000001') ->> 'should_execute'),
  'true', 'a definitive rejection permits an explicit new attempt'
);
select throws_ok(
  $$select public.fail_admin_delivery_request('72000000-0000-0000-0000-000000000001', '00000000-0000-4000-8000-000000000099', 'failed', 'bad code', 'request-failure-bad', '71100000-0000-4000-8000-000000000001')$$,
  'P0001', 'DELIVERY_REQUEST_FAILURE_INVALID', 'unknown outcomes and unsafe failure codes are rejected'
);

select * from finish();
rollback;
