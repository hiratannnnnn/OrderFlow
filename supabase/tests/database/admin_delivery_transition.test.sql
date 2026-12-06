begin;

select plan(23);

select has_function(
  'public', 'transition_admin_delivery', array['uuid', 'uuid', 'text', 'text', 'uuid'],
  'admin delivery transition function exists'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.transition_admin_delivery(uuid, uuid, text, text, uuid)',
    'EXECUTE'
  ),
  'anonymous clients cannot transition deliveries'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.transition_admin_delivery(uuid, uuid, text, text, uuid)',
    'EXECUTE'
  ),
  'authenticated browser clients cannot transition deliveries directly'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.transition_admin_delivery(uuid, uuid, text, text, uuid)',
    'EXECUTE'
  ),
  'the server service role can transition deliveries'
);

insert into public.tenants (id, name)
values ('61000000-0000-0000-0000-000000000001', 'Admin delivery tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  '62000000-0000-0000-0000-000000000001',
  '61000000-0000-0000-0000-000000000001',
  'admin-delivery-store', 'Admin delivery store', 'Asia/Tokyo'
);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  (
    '61100000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'delivery-active@example.invalid', '',
    now(), now(), now()
  ),
  (
    '61100000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'delivery-inactive@example.invalid', '',
    now(), now(), now()
  );

insert into public.admin_memberships (
  tenant_id, store_id, user_id, role, is_active
) values
  (
    '61000000-0000-0000-0000-000000000001',
    '62000000-0000-0000-0000-000000000001',
    '61100000-0000-4000-8000-000000000001', 'staff', true
  ),
  (
    '61000000-0000-0000-0000-000000000001',
    '62000000-0000-0000-0000-000000000001',
    '61100000-0000-4000-8000-000000000002', 'staff', false
  );

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id, address_fingerprint,
  amount, currency, quoted_at, expires_at, requested_delivery_at
) values
  (
    '63000000-0000-0000-0000-000000000001',
    '61000000-0000-0000-0000-000000000001',
    '62000000-0000-0000-0000-000000000001',
    'fake_delivery', 'admin-delivery-quote-1', repeat('a', 43),
    800, 'JPY', now(), now() + interval '1 hour', now() + interval '2 hours'
  ),
  (
    '63000000-0000-0000-0000-000000000002',
    '61000000-0000-0000-0000-000000000001',
    '62000000-0000-0000-0000-000000000001',
    'fake_delivery', 'admin-delivery-quote-2', repeat('b', 43),
    900, 'JPY', now(), now() + interval '1 hour', now() + interval '2 hours'
  );

insert into public.orders (
  id, tenant_id, store_id, delivery_quote_id, public_reference,
  customer_name, customer_email, customer_phone, delivery_address,
  delivery_address_fingerprint, requested_delivery_at, total_quantity,
  acceptance_rule_snapshot, order_status, preparation_status, subtotal,
  tax_total, provider_delivery_quote_amount, customer_delivery_fee,
  delivery_quote_expires_at, total, currency, calculation_version
) values
  (
    '64000000-0000-0000-0000-000000000001',
    '61000000-0000-0000-0000-000000000001',
    '62000000-0000-0000-0000-000000000001',
    '63000000-0000-0000-0000-000000000001', 'admin_delivery_ready_0001',
    'Ready Customer', 'ready@example.invalid', '+810000000001',
    '{"line1":"Fictional delivery test"}', repeat('a', 43),
    now() + interval '2 hours', 1, '{}', 'confirmed', 'ready', 1000, 91,
    800, 800, now() + interval '1 hour', 1800, 'JPY', 'test-v1'
  ),
  (
    '64000000-0000-0000-0000-000000000002',
    '61000000-0000-0000-0000-000000000001',
    '62000000-0000-0000-0000-000000000001',
    '63000000-0000-0000-0000-000000000002', 'admin_delivery_not_ready_0001',
    'Not Ready Customer', 'not-ready@example.invalid', '+810000000002',
    '{"line1":"Fictional delivery test"}', repeat('b', 43),
    now() + interval '2 hours', 1, '{}', 'confirmed', 'preparing', 1000, 91,
    900, 900, now() + interval '1 hour', 1900, 'JPY', 'test-v1'
  );

insert into public.payments (
  tenant_id, store_id, order_id, provider, status, amount, currency
) values
  (
    '61000000-0000-0000-0000-000000000001',
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001',
    'fake_payment', 'paid', 1800, 'JPY'
  ),
  (
    '61000000-0000-0000-0000-000000000001',
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000002',
    'fake_payment', 'paid', 1900, 'JPY'
  );

select throws_ok(
  $$select public.transition_admin_delivery(
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001', 'picked_up',
    'admin-delivery-inactive', '61100000-0000-4000-8000-000000000002'
  )$$,
  'P0001', 'ADMIN_ACTOR_FORBIDDEN',
  'an inactive member cannot dispatch an order'
);
select throws_ok(
  $$select public.transition_admin_delivery(
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000002', 'picked_up',
    'admin-delivery-not-ready', '61100000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'ORDER_DELIVERY_PREREQUISITE_NOT_MET',
  'an order must be paid, confirmed, and ready before dispatch'
);
select throws_ok(
  $$select public.transition_admin_delivery(
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001', 'courier_assigned',
    'admin-delivery-invalid-target', '61100000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'INVALID_DELIVERY_TRANSITION',
  'the admin endpoint accepts only its two operational transitions'
);
select throws_ok(
  $$select public.transition_admin_delivery(
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001', null,
    'admin-delivery-null-target', '61100000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'INVALID_DELIVERY_TRANSITION',
  'a null delivery target is rejected explicitly'
);

select is(
  public.transition_admin_delivery(
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001', 'picked_up',
    'admin-delivery-dispatch', '61100000-0000-4000-8000-000000000001'
  ),
  'picked_up', 'a ready order can be recorded as dispatched'
);
select is(
  (select status from public.deliveries where order_id = '64000000-0000-0000-0000-000000000001'),
  'picked_up', 'dispatch persists the picked-up delivery status'
);
select is(
  (select provider from public.deliveries where order_id = '64000000-0000-0000-0000-000000000001'),
  'manual_admin', 'a missing provider delivery is represented as a manual dispatch'
);
select is(
  (select delivery_fee from public.deliveries where order_id = '64000000-0000-0000-0000-000000000001'),
  800, 'manual dispatch preserves the trusted quoted delivery fee'
);
select is(
  (select actor_user_id from public.audit_logs where action = 'delivery.status_changed' and resource_id = (select id::text from public.deliveries where order_id = '64000000-0000-0000-0000-000000000001')),
  '61100000-0000-4000-8000-000000000001'::uuid,
  'the human dispatcher is recorded in the delivery audit log'
);
select is(
  (select request_id from public.audit_logs where action = 'delivery.status_changed' and resource_id = (select id::text from public.deliveries where order_id = '64000000-0000-0000-0000-000000000001')),
  'admin-delivery-dispatch', 'the delivery audit log carries the idempotency key'
);
select is(
  public.transition_admin_delivery(
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001', 'picked_up',
    'admin-delivery-dispatch-retry', '61100000-0000-4000-8000-000000000001'
  ),
  'picked_up', 'repeating dispatch is idempotent'
);
select is(
  (select count(*) from public.audit_logs where action = 'delivery.status_changed' and resource_id = (select id::text from public.deliveries where order_id = '64000000-0000-0000-0000-000000000001')),
  1::bigint, 'idempotent dispatch does not duplicate the audit event'
);

select is(
  public.transition_admin_delivery(
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001', 'delivered',
    'admin-delivery-complete', '61100000-0000-4000-8000-000000000001'
  ),
  'delivered', 'a dispatched order can be completed'
);
select is(
  (select order_status from public.orders where id = '64000000-0000-0000-0000-000000000001'),
  'completed', 'delivery completion also completes the eligible order'
);
select is(
  (select metadata ->> 'to' from public.audit_logs where action = 'delivery.status_changed' and request_id = 'admin-delivery-complete'),
  'delivered', 'delivery completion is audited'
);
select is(
  (select actor_user_id from public.audit_logs where action = 'order.status_changed' and request_id = 'admin-delivery-complete'),
  '61100000-0000-4000-8000-000000000001'::uuid,
  'the linked order completion is attributed to the same member'
);
select throws_ok(
  $$select public.transition_admin_delivery(
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001', 'picked_up',
    'admin-delivery-reverse', '61100000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'INVALID_DELIVERY_TRANSITION',
  'a completed delivery cannot move backwards'
);
select is(
  public.transition_admin_delivery(
    '62000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001', 'delivered',
    'admin-delivery-complete-retry', '61100000-0000-4000-8000-000000000001'
  ),
  'delivered', 'repeating completion is idempotent'
);
select is(
  (select count(*) from public.deliveries where order_id = '64000000-0000-0000-0000-000000000001'),
  1::bigint, 'the lifecycle keeps a single delivery record'
);

select * from finish();
rollback;
