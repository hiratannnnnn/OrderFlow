begin;

select plan(20);

select has_function(
  'public', 'list_admin_orders',
  array['uuid', 'integer', 'timestamp with time zone', 'uuid', 'text', 'text'],
  'admin order list function exists'
);
select has_function(
  'public', 'get_admin_order', array['uuid', 'uuid'],
  'admin order detail function exists'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.list_admin_orders(uuid,integer,timestamp with time zone,uuid,text,text)',
    'EXECUTE'
  ),
  'anonymous clients cannot list admin orders'
);
select ok(
  not has_function_privilege(
    'anon', 'public.get_admin_order(uuid,uuid)', 'EXECUTE'
  ),
  'anonymous clients cannot read admin order details'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.list_admin_orders(uuid,integer,timestamp with time zone,uuid,text,text)',
    'EXECUTE'
  ),
  'authenticated sessions can call the membership-checked list function'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.get_admin_order(uuid,uuid)', 'EXECUTE'
  ),
  'authenticated sessions can call the membership-checked detail function'
);
select ok(
  not has_table_privilege('authenticated', 'public.orders', 'SELECT'),
  'authenticated clients cannot bypass the allowlisted order read functions'
);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
)
values
  (
    'b1000000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'orders-admin@example.invalid', '',
    now(), now(), now()
  ),
  (
    'b1000000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'orders-other@example.invalid', '',
    now(), now(), now()
  );

insert into public.tenants (id, name)
values
  ('b2000000-0000-4000-8000-000000000001', 'Admin orders tenant A'),
  ('b2000000-0000-4000-8000-000000000002', 'Admin orders tenant B');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values
  (
    'b3000000-0000-4000-8000-000000000001',
    'b2000000-0000-4000-8000-000000000001',
    'admin-orders-a', 'Admin orders A', 'Asia/Tokyo'
  ),
  (
    'b3000000-0000-4000-8000-000000000002',
    'b2000000-0000-4000-8000-000000000002',
    'admin-orders-b', 'Admin orders B', 'Asia/Tokyo'
  );

insert into public.admin_memberships (
  tenant_id, store_id, user_id, role, is_active
)
values
  (
    'b2000000-0000-4000-8000-000000000001',
    'b3000000-0000-4000-8000-000000000001',
    'b1000000-0000-4000-8000-000000000001', 'staff', true
  ),
  (
    'b2000000-0000-4000-8000-000000000001',
    'b3000000-0000-4000-8000-000000000001',
    'b1000000-0000-4000-8000-000000000002', 'staff', false
  );

insert into public.products (
  id, tenant_id, store_id, name, availability_status, publication_status
)
values (
  'b4000000-0000-4000-8000-000000000001',
  'b2000000-0000-4000-8000-000000000001',
  'b3000000-0000-4000-8000-000000000001',
  'Admin cream puff', 'available', 'published'
);

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id, address_fingerprint,
  amount, currency, quoted_at, expires_at, requested_delivery_at
)
values
  (
    'b5000000-0000-4000-8000-000000000001',
    'b2000000-0000-4000-8000-000000000001',
    'b3000000-0000-4000-8000-000000000001',
    'fake_delivery', 'admin-orders-quote-a1', repeat('a', 43), 800, 'JPY',
    '2026-08-27 08:00:00+00', '2026-08-27 09:00:00+00',
    '2026-08-27 10:00:00+00'
  ),
  (
    'b5000000-0000-4000-8000-000000000002',
    'b2000000-0000-4000-8000-000000000001',
    'b3000000-0000-4000-8000-000000000001',
    'fake_delivery', 'admin-orders-quote-a2', repeat('b', 43), 900, 'JPY',
    '2026-08-27 09:00:00+00', '2026-08-27 10:00:00+00',
    '2026-08-27 11:00:00+00'
  ),
  (
    'b5000000-0000-4000-8000-000000000003',
    'b2000000-0000-4000-8000-000000000002',
    'b3000000-0000-4000-8000-000000000002',
    'fake_delivery', 'admin-orders-quote-b1', repeat('c', 43), 1000, 'JPY',
    '2026-08-27 09:00:00+00', '2026-08-27 10:00:00+00',
    '2026-08-27 11:00:00+00'
  );

insert into public.orders (
  id, tenant_id, store_id, delivery_quote_id, public_reference,
  customer_name, customer_email, customer_phone, delivery_address,
  delivery_address_fingerprint, requested_delivery_at, total_quantity,
  acceptance_rule_snapshot, order_status, preparation_status,
  subtotal, tax_total, provider_delivery_quote_amount, customer_delivery_fee,
  delivery_quote_expires_at, total, currency, calculation_version, created_at
)
values
  (
    'b6000000-0000-4000-8000-000000000001',
    'b2000000-0000-4000-8000-000000000001',
    'b3000000-0000-4000-8000-000000000001',
    'b5000000-0000-4000-8000-000000000001',
    'ord_admin_orders_00001',
    'Older Customer', 'older@example.invalid', '+819000000001',
    '{"city":"藤井寺市","countryCode":"JP","postalCode":"5830000","state":"大阪府","streetAddress":["まぼろし町2-2"]}',
    repeat('a', 43), '2026-08-27 10:00:00+00', 2, '{}',
    'confirmed', 'preparing', 1000, 80, 800, 800,
    '2026-08-27 09:00:00+00', 1800, 'JPY', 'v1',
    '2026-08-27 07:00:00+00'
  ),
  (
    'b6000000-0000-4000-8000-000000000002',
    'b2000000-0000-4000-8000-000000000001',
    'b3000000-0000-4000-8000-000000000001',
    'b5000000-0000-4000-8000-000000000002',
    'ord_admin_orders_00002',
    'Newer Customer', 'newer@example.invalid', '+819000000002',
    '{"city":"藤井寺市","countryCode":"JP","postalCode":"5830000","state":"大阪府","streetAddress":["空想町3-3"]}',
    repeat('b', 43), '2026-08-27 11:00:00+00', 1, '{}',
    'pending_payment', 'not_started', 500, 40, 900, 900,
    '2026-08-27 10:00:00+00', 1400, 'JPY', 'v1',
    '2026-08-27 08:00:00+00'
  ),
  (
    'b6000000-0000-4000-8000-000000000003',
    'b2000000-0000-4000-8000-000000000002',
    'b3000000-0000-4000-8000-000000000002',
    'b5000000-0000-4000-8000-000000000003',
    'ord_admin_orders_00003',
    'Other Store Customer', 'other@example.invalid', '+819000000003',
    '{"city":"藤井寺市","countryCode":"JP","postalCode":"5830000","state":"大阪府","streetAddress":["おとぎ町4-4"]}',
    repeat('c', 43), '2026-08-27 11:00:00+00', 1, '{}',
    'confirmed', 'not_started', 500, 40, 1000, 1000,
    '2026-08-27 10:00:00+00', 1500, 'JPY', 'v1',
    '2026-08-27 09:00:00+00'
  );

insert into public.order_items (
  id, tenant_id, store_id, order_id, product_id, product_name_snapshot,
  unit_price_snapshot, tax_rate_basis_points_snapshot,
  tax_amount_snapshot, quantity, options_snapshot, line_total
)
values (
  'b7000000-0000-4000-8000-000000000001',
  'b2000000-0000-4000-8000-000000000001',
  'b3000000-0000-4000-8000-000000000001',
  'b6000000-0000-4000-8000-000000000001',
  'b4000000-0000-4000-8000-000000000001',
  'Admin cream puff', 500, 800, 80, 2,
  '[{"name":"cream","value":"vanilla"}]', 1000
);

insert into public.payments (
  tenant_id, store_id, order_id, provider, provider_checkout_id,
  status, amount, currency, created_at
)
values
  (
    'b2000000-0000-4000-8000-000000000001',
    'b3000000-0000-4000-8000-000000000001',
    'b6000000-0000-4000-8000-000000000001',
    'fake_payment', 'admin-secret-checkout-a1', 'paid', 1800, 'JPY',
    '2026-08-27 07:00:00+00'
  ),
  (
    'b2000000-0000-4000-8000-000000000001',
    'b3000000-0000-4000-8000-000000000001',
    'b6000000-0000-4000-8000-000000000002',
    'fake_payment', 'admin-secret-checkout-a2', 'pending', 1400, 'JPY',
    '2026-08-27 08:00:00+00'
  ),
  (
    'b2000000-0000-4000-8000-000000000002',
    'b3000000-0000-4000-8000-000000000002',
    'b6000000-0000-4000-8000-000000000003',
    'fake_payment', 'admin-secret-checkout-b1', 'paid', 1500, 'JPY',
    '2026-08-27 09:00:00+00'
  );

insert into public.deliveries (
  tenant_id, store_id, order_id, provider, provider_quote_id,
  provider_delivery_id, status, delivery_fee, currency,
  estimated_pickup_at, estimated_dropoff_at, failure_code, failure_message
)
values (
  'b2000000-0000-4000-8000-000000000001',
  'b3000000-0000-4000-8000-000000000001',
  'b6000000-0000-4000-8000-000000000001',
  'fake_delivery', 'admin-secret-quote', 'admin-secret-delivery',
  'delivery_requested', 800, 'JPY',
  '2026-08-27 09:30:00+00', '2026-08-27 10:00:00+00',
  null, null
);

set local role authenticated;
select set_config(
  'request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000002', true
);
select throws_ok(
  $$select public.list_admin_orders(
    'b3000000-0000-4000-8000-000000000001', 20, null, null, null, null
  )$$,
  'P0001', 'STORE_ACCESS_DENIED',
  'an inactive member cannot list orders'
);

select set_config(
  'request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000001', true
);

create temporary table admin_order_list on commit drop as
select public.list_admin_orders(
  'b3000000-0000-4000-8000-000000000001', 20, null, null, null, null
) as payload;

select is(
  (select jsonb_array_length(payload -> 'orders') from admin_order_list),
  2,
  'the list contains only orders in the authorized store'
);
select results_eq(
  $$select value ->> 'id'
    from admin_order_list, jsonb_array_elements(payload -> 'orders')$$,
  $$values
    ('b6000000-0000-4000-8000-000000000002'::text),
    ('b6000000-0000-4000-8000-000000000001'::text)$$,
  'orders use stable newest-first ordering'
);

create temporary table first_admin_order_page on commit drop as
select public.list_admin_orders(
  'b3000000-0000-4000-8000-000000000001', 1, null, null, null, null
) as payload;
select results_eq(
  $$select jsonb_array_length(payload -> 'orders'),
           payload -> 'next_cursor' ->> 'id'
    from first_admin_order_page$$,
  $$values (1, 'b6000000-0000-4000-8000-000000000002'::text)$$,
  'a full page returns the last visible row as the next cursor'
);
select is(
  (
    select public.list_admin_orders(
      'b3000000-0000-4000-8000-000000000001', 1,
      (payload -> 'next_cursor' ->> 'created_at')::timestamptz,
      (payload -> 'next_cursor' ->> 'id')::uuid,
      null, null
    ) -> 'orders' -> 0 ->> 'id'
    from first_admin_order_page
  ),
  'b6000000-0000-4000-8000-000000000001',
  'the keyset cursor retrieves the next order without overlap'
);
select is(
  (
    select jsonb_array_length(
      public.list_admin_orders(
        'b3000000-0000-4000-8000-000000000001', 20, null, null,
        'confirmed', 'preparing'
      ) -> 'orders'
    )
  ),
  1,
  'order and preparation filters are applied together'
);

create temporary table admin_order_detail on commit drop as
select public.get_admin_order(
  'b3000000-0000-4000-8000-000000000001',
  'b6000000-0000-4000-8000-000000000001'
) as payload;
select results_eq(
  $$select payload ->> 'customer_name', payload ->> 'customer_email',
           payload ->> 'customer_phone', payload -> 'delivery_address'
    from admin_order_detail$$,
  $$values (
    'Older Customer'::text, 'older@example.invalid'::text,
    '+819000000001'::text,
    '{"city":"藤井寺市","countryCode":"JP","postalCode":"5830000","state":"大阪府","streetAddress":["まぼろし町2-2"]}'::jsonb
  )$$,
  'the authorized detail contains fulfillment contact and address fields'
);
select results_eq(
  $$select item ->> 'name', (item ->> 'quantity')::integer,
           (item ->> 'tax_amount')::integer, item -> 'options'
    from admin_order_detail,
         jsonb_array_elements(payload -> 'items') as item$$,
  $$values (
    'Admin cream puff'::text, 2, 80,
    '[{"name":"cream","value":"vanilla"}]'::jsonb
  )$$,
  'the detail contains immutable item and tax snapshots'
);
select ok(
  (
    select not payload ?| array[
      'tenant_id', 'delivery_address_fingerprint', 'provider_checkout_id',
      'provider_payment_id', 'provider_delivery_id', 'token_hash'
    ]
    from admin_order_detail
  ),
  'the admin detail excludes tenant internals, provider IDs and token material'
);

select throws_ok(
  $$select public.get_admin_order(
    'b3000000-0000-4000-8000-000000000002',
    'b6000000-0000-4000-8000-000000000003'
  )$$,
  'P0001', 'STORE_ACCESS_DENIED',
  'membership in one store cannot read another store order'
);
select throws_ok(
  $$select public.get_admin_order(
    'b3000000-0000-4000-8000-000000000001',
    'b6000000-0000-4000-8000-000000000099'
  )$$,
  'P0001', 'ORDER_NOT_FOUND',
  'a missing order returns the documented not-found code'
);
select throws_ok(
  $$select public.list_admin_orders(
    'b3000000-0000-4000-8000-000000000001', 51, null, null, null, null
  )$$,
  'P0001', 'ADMIN_ORDER_QUERY_INVALID',
  'the database rejects an excessive page size'
);
select throws_ok(
  $$select public.list_admin_orders(
    'b3000000-0000-4000-8000-000000000001', 20,
    '2026-08-27 08:00:00+00', null, null, null
  )$$,
  'P0001', 'ADMIN_ORDER_QUERY_INVALID',
  'cursor timestamp and ID must be supplied together'
);

select * from finish();
rollback;
