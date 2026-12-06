begin;

select plan(32);

select has_function(
  'public',
  'create_order',
  array[
    'uuid', 'uuid', 'text', 'text', 'text', 'text', 'jsonb', 'text',
    'timestamp with time zone', 'jsonb', 'text', 'text', 'timestamp with time zone'
  ],
  'atomic order creation function exists'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.create_order(uuid,uuid,text,text,text,text,jsonb,text,timestamp with time zone,jsonb,text,text,timestamp with time zone)',
    'EXECUTE'
  ),
  'anonymous clients cannot execute order creation directly'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.create_order(uuid,uuid,text,text,text,text,jsonb,text,timestamp with time zone,jsonb,text,text,timestamp with time zone)',
    'EXECUTE'
  ),
  'authenticated clients cannot execute order creation directly'
);
select ok(
  not has_function_privilege(
    'service_role',
    'app_private.create_order_core(uuid,uuid,text,text,text,text,jsonb,text,timestamp with time zone,jsonb,text,text,timestamp with time zone)',
    'EXECUTE'
  ),
  'the service role cannot bypass the public item validation wrapper'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.create_order(uuid,uuid,text,text,text,text,jsonb,text,timestamp with time zone,jsonb,text,text,timestamp with time zone)',
    'EXECUTE'
  ),
  'the server service role can execute order creation'
);

insert into public.tenants (id, name)
values ('11000000-0000-0000-0000-000000000001', 'Order RPC tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values
  (
    '12000000-0000-0000-0000-000000000001',
    '11000000-0000-0000-0000-000000000001',
    'order-rpc-store',
    'Order RPC store',
    'Asia/Tokyo'
  ),
  (
    '12000000-0000-0000-0000-000000000002',
    '11000000-0000-0000-0000-000000000001',
    'order-rpc-other',
    'Other order RPC store',
    'Asia/Tokyo'
  );

insert into public.products (
  id, tenant_id, store_id, name, availability_status, publication_status, display_order
)
values
  (
    '13000000-0000-0000-0000-000000000001',
    '11000000-0000-0000-0000-000000000001',
    '12000000-0000-0000-0000-000000000001',
    'RPC cream puff', 'available', 'published', 0
  ),
  (
    '13000000-0000-0000-0000-000000000002',
    '11000000-0000-0000-0000-000000000001',
    '12000000-0000-0000-0000-000000000001',
    'Unavailable RPC product', 'sold_out', 'published', 1
  ),
  (
    '13000000-0000-0000-0000-000000000003',
    '11000000-0000-0000-0000-000000000001',
    '12000000-0000-0000-0000-000000000001',
    'RPC product without price', 'available', 'published', 2
  ),
  (
    '13000000-0000-0000-0000-000000000004',
    '11000000-0000-0000-0000-000000000001',
    '12000000-0000-0000-0000-000000000001',
    'RPC USD product', 'available', 'published', 3
  ),
  (
    '13000000-0000-0000-0000-000000000005',
    '11000000-0000-0000-0000-000000000001',
    '12000000-0000-0000-0000-000000000002',
    'Other store RPC product', 'available', 'published', 0
  );

insert into public.tax_rules (
  id, tenant_id, store_id, code, rate_basis_points, pricing_mode,
  effective_from, effective_until
)
values (
  '14000000-0000-0000-0000-000000000001',
  '11000000-0000-0000-0000-000000000001',
  '12000000-0000-0000-0000-000000000001',
  'rpc_food', 800, 'tax_inclusive', now() - interval '1 day', now() + interval '1 day'
);

insert into public.product_prices (
  tenant_id, store_id, product_id, tax_rule_id, amount, currency,
  effective_from, effective_until
)
values
  (
    '11000000-0000-0000-0000-000000000001',
    '12000000-0000-0000-0000-000000000001',
    '13000000-0000-0000-0000-000000000001',
    '14000000-0000-0000-0000-000000000001',
    500, 'JPY', now() - interval '1 day', now() + interval '1 day'
  ),
  (
    '11000000-0000-0000-0000-000000000001',
    '12000000-0000-0000-0000-000000000001',
    '13000000-0000-0000-0000-000000000004',
    '14000000-0000-0000-0000-000000000001',
    10, 'USD', now() - interval '1 day', now() + interval '1 day'
  );

insert into public.order_acceptance_rules (
  id, tenant_id, store_id, lead_time_min_minutes, lead_time_max_minutes,
  max_total_quantity, effective_from, effective_until
)
values (
  '15000000-0000-0000-0000-000000000001',
  '11000000-0000-0000-0000-000000000001',
  '12000000-0000-0000-0000-000000000001',
  60, 240, 5, now() - interval '1 day', now() + interval '1 day'
);

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id, address_fingerprint,
  amount, currency, quoted_at, expires_at, requested_delivery_at
)
select
  quote.id,
  '11000000-0000-0000-0000-000000000001'::uuid,
  '12000000-0000-0000-0000-000000000001'::uuid,
  'uber_direct',
  quote.provider_quote_id,
  quote.address_fingerprint,
  1000,
  'JPY',
  quote.quoted_at,
  quote.expires_at,
  quote.requested_delivery_at
from (
  values
    ('16000000-0000-0000-0000-000000000001'::uuid, 'rpc-success', repeat('a', 43), now() - interval '1 minute', now() + interval '10 minutes', now() + interval '2 hours'),
    ('16000000-0000-0000-0000-000000000002'::uuid, 'rpc-expired', repeat('a', 43), now() - interval '20 minutes', now() - interval '1 minute', now() + interval '2 hours'),
    ('16000000-0000-0000-0000-000000000003'::uuid, 'rpc-address', repeat('b', 43), now() - interval '1 minute', now() + interval '10 minutes', now() + interval '2 hours'),
    ('16000000-0000-0000-0000-000000000004'::uuid, 'rpc-time', repeat('a', 43), now() - interval '1 minute', now() + interval '10 minutes', now() + interval '3 hours'),
    ('16000000-0000-0000-0000-000000000005'::uuid, 'rpc-unavailable', repeat('a', 43), now() - interval '1 minute', now() + interval '10 minutes', now() + interval '2 hours'),
    ('16000000-0000-0000-0000-000000000006'::uuid, 'rpc-no-price', repeat('a', 43), now() - interval '1 minute', now() + interval '10 minutes', now() + interval '2 hours'),
    ('16000000-0000-0000-0000-000000000007'::uuid, 'rpc-quantity', repeat('a', 43), now() - interval '1 minute', now() + interval '10 minutes', now() + interval '2 hours'),
    ('16000000-0000-0000-0000-000000000008'::uuid, 'rpc-currency', repeat('a', 43), now() - interval '1 minute', now() + interval '10 minutes', now() + interval '2 hours'),
    ('16000000-0000-0000-0000-000000000009'::uuid, 'rpc-rollback', repeat('a', 43), now() - interval '1 minute', now() + interval '10 minutes', now() + interval '2 hours'),
    ('16000000-0000-0000-0000-000000000010'::uuid, 'rpc-other-product', repeat('a', 43), now() - interval '1 minute', now() + interval '10 minutes', now() + interval '2 hours'),
    ('16000000-0000-0000-0000-000000000011'::uuid, 'rpc-duplicate-product', repeat('a', 43), now() - interval '1 minute', now() + interval '10 minutes', now() + interval '2 hours')
) as quote(id, provider_quote_id, address_fingerprint, quoted_at, expires_at, requested_delivery_at);

create temporary table created_order_result on commit drop as
select *
from public.create_order(
  '12000000-0000-0000-0000-000000000001',
  '16000000-0000-0000-0000-000000000001',
  'rpc_order_success_001',
  'RPC Customer',
  'rpc@example.invalid',
  '+810000000001',
  '{"line1":"RPC test"}'::jsonb,
  repeat('a', 43),
  now() + interval '2 hours',
  '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":2}]'::jsonb,
  'stripe',
  repeat('t', 43),
  now() + interval '1 day'
);

select ok(
  (select order_id is not null and payment_id is not null from created_order_result),
  'order creation returns only the new order and payment identifiers'
);
select is(
  (select subtotal from public.orders where public_reference = 'rpc_order_success_001'),
  1000,
  'the subtotal is calculated from the current database price'
);
select is(
  (select tax_total from public.orders where public_reference = 'rpc_order_success_001'),
  74,
  'inclusive tax uses the pinned half-up calculation'
);
select is(
  (select total from public.orders where public_reference = 'rpc_order_success_001'),
  2000,
  'the trusted subtotal and delivery quote form the order total'
);
select is(
  (select total_quantity from public.orders where public_reference = 'rpc_order_success_001'),
  2,
  'the total quantity is calculated from the item input'
);
select is(
  (select acceptance_rule_snapshot ->> 'id' from public.orders where public_reference = 'rpc_order_success_001'),
  '15000000-0000-0000-0000-000000000001',
  'the applied acceptance rule is snapshotted'
);
select results_eq(
  $$select product_name_snapshot, unit_price_snapshot, tax_rate_basis_points_snapshot,
           tax_amount_snapshot, quantity, options_snapshot, line_total
    from public.order_items
    where order_id = (select order_id from created_order_result)$$,
  $$values (
    'RPC cream puff'::text, 500, 800, 74, 2,
    '[]'::jsonb, 1000
  )$$,
  'order item values are snapshotted from trusted product, price, and tax data'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000002',
    'rpc_order_options_001', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":1,"options":[{"name":"cream","value":"vanilla"}]}]',
    'stripe', repeat('p', 43), now() + interval '1 day'
  )$$,
  'P0001', 'ORDER_ITEM_OPTIONS_UNSUPPORTED',
  'untrusted product options are rejected at the public database boundary'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000002',
    'rpc_order_extra_00001', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":1,"note":"extra"}]',
    'stripe', repeat('x', 43), now() + interval '1 day'
  )$$,
  'P0001', 'ORDER_ITEMS_INVALID',
  'unknown order item fields are rejected at the public database boundary'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000011',
    'rpc_order_duplicate_1', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":1},{"product_id":"13000000-0000-0000-0000-000000000001","quantity":1}]',
    'stripe', repeat('d', 43), now() + interval '1 day'
  )$$,
  'P0001', 'ORDER_ITEMS_INVALID',
  'duplicate product lines are rejected before order creation'
);
select is(
  (select used_at from public.delivery_quotes
   where id = '16000000-0000-0000-0000-000000000011'),
  null::timestamptz,
  'duplicate product rejection leaves the delivery quote reusable'
);
select results_eq(
  $$select status, provider, amount, currency
    from public.payments
    where id = (select payment_id from created_order_result)$$,
  $$values ('pending'::text, 'stripe'::text, 2000, 'JPY'::text)$$,
  'a matching pending payment attempt is created'
);
select is(
  (select token_hash from public.order_access_tokens where order_id = (select order_id from created_order_result)),
  repeat('t', 43),
  'only the supplied order access token hash is stored'
);
select ok(
  (select used_at is not null from public.delivery_quotes where id = '16000000-0000-0000-0000-000000000001'),
  'the delivery quote is consumed in the same transaction'
);

select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000002',
    'rpc_order_expired_001', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":1}]',
    'stripe', repeat('e', 43), now() + interval '1 day'
  )$$,
  'P0001', 'DELIVERY_QUOTE_EXPIRED', 'an expired delivery quote is rejected'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000003',
    'rpc_order_address_001', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":1}]',
    'stripe', repeat('a', 42) || 'c', now() + interval '1 day'
  )$$,
  'P0001', 'DELIVERY_QUOTE_MISMATCH', 'an address fingerprint mismatch is rejected'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000004',
    'rpc_order_time_00001', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":1}]',
    'stripe', repeat('m', 43), now() + interval '1 day'
  )$$,
  'P0001', 'DELIVERY_QUOTE_MISMATCH', 'a requested delivery time mismatch is rejected'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000002', '16000000-0000-0000-0000-000000000003',
    'rpc_order_store_0001', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('b', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":1}]',
    'stripe', repeat('s', 43), now() + interval '1 day'
  )$$,
  'P0001', 'DELIVERY_QUOTE_MISMATCH', 'a quote from another store is rejected'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000005',
    'rpc_order_unavail_001', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000002","quantity":1}]',
    'stripe', repeat('u', 43), now() + interval '1 day'
  )$$,
  'P0001', 'PRODUCT_UNAVAILABLE', 'a product that is not available is rejected'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000010',
    'rpc_order_otherprod_1', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000005","quantity":1}]',
    'stripe', repeat('o', 43), now() + interval '1 day'
  )$$,
  'P0001', 'PRODUCT_UNAVAILABLE', 'a product from another store is rejected'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000006',
    'rpc_order_noprice_001', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000003","quantity":1}]',
    'stripe', repeat('p', 43), now() + interval '1 day'
  )$$,
  'P0001', 'PRODUCT_PRICE_UNAVAILABLE', 'a product without a current price is rejected'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000007',
    'rpc_order_quantity_01', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":6}]',
    'stripe', repeat('q', 43), now() + interval '1 day'
  )$$,
  'P0001', 'ORDER_QUANTITY_LIMIT_EXCEEDED', 'an order over the accepted quantity is rejected'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000008',
    'rpc_order_currency_01', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000004","quantity":1}]',
    'stripe', repeat('c', 43), now() + interval '1 day'
  )$$,
  'P0001', 'ORDER_CURRENCY_MISMATCH', 'a product currency that differs from the quote is rejected'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000001',
    'rpc_order_reuse_00001', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":1}]',
    'stripe', repeat('r', 43), now() + interval '1 day'
  )$$,
  'P0001', 'DELIVERY_QUOTE_ALREADY_USED', 'a consumed quote cannot create another order'
);
select throws_ok(
  $$select * from public.create_order(
    '12000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000009',
    'rpc_order_rollback_01', 'RPC Customer', 'rpc@example.invalid', '+810000000001',
    '{"line1":"RPC test"}', repeat('a', 43), now() + interval '2 hours',
    '[{"product_id":"13000000-0000-0000-0000-000000000001","quantity":1}]',
    'stripe', repeat('t', 43), now() + interval '1 day'
  )$$,
  '23505', null, 'a late token uniqueness failure aborts order creation'
);
select is(
  (select used_at from public.delivery_quotes where id = '16000000-0000-0000-0000-000000000009'),
  null::timestamptz,
  'a late failure rolls back delivery quote consumption'
);
select is(
  (select count(*) from public.orders where public_reference = 'rpc_order_rollback_01'),
  0::bigint,
  'a late failure leaves no partial order or dependent records'
);

select * from finish();
rollback;
