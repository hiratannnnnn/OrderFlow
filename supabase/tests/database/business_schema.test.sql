begin;

select plan(40);

select has_column('public', 'stores', 'slug', 'stores expose a public slug');
select has_column('public', 'stores', 'time_zone', 'stores retain an IANA time zone');

select has_table('public', 'products', 'products table exists');
select has_table('public', 'product_prices', 'product prices table exists');
select has_table('public', 'tax_rules', 'tax rules table exists');
select has_table('public', 'order_acceptance_rules', 'order acceptance rules table exists');
select has_table('public', 'delivery_quotes', 'delivery quotes table exists');
select has_table('public', 'orders', 'orders table exists');
select has_table('public', 'order_items', 'order items table exists');
select has_table('public', 'payments', 'payments table exists');
select has_table('public', 'deliveries', 'deliveries table exists');
select has_table('public', 'order_access_tokens', 'order access tokens table exists');
select has_table('public', 'outbox_jobs', 'outbox jobs table exists');

select is(
  (select count(*)::integer from pg_class relation
   join pg_namespace namespace on namespace.oid = relation.relnamespace
   where namespace.nspname = 'public'
     and relation.relname in (
       'products', 'product_prices', 'tax_rules', 'order_acceptance_rules',
       'delivery_quotes', 'orders', 'order_items', 'payments', 'deliveries',
       'order_access_tokens', 'outbox_jobs'
     )
     and relation.relrowsecurity),
  11,
  'all business tables have row level security enabled'
);

select ok(not has_table_privilege('anon', 'public.products', 'SELECT'), 'anonymous users cannot select products directly');
select ok(not has_table_privilege('anon', 'public.product_prices', 'SELECT'), 'anonymous users cannot select prices directly');
select ok(not has_table_privilege('anon', 'public.tax_rules', 'SELECT'), 'anonymous users cannot select tax rules directly');
select ok(not has_table_privilege('anon', 'public.order_acceptance_rules', 'SELECT'), 'anonymous users cannot select acceptance rules directly');
select ok(not has_table_privilege('anon', 'public.delivery_quotes', 'SELECT'), 'anonymous users cannot select delivery quotes directly');
select ok(not has_table_privilege('anon', 'public.orders', 'SELECT'), 'anonymous users cannot select orders directly');
select ok(not has_table_privilege('anon', 'public.order_items', 'SELECT'), 'anonymous users cannot select order items directly');
select ok(not has_table_privilege('anon', 'public.payments', 'SELECT'), 'anonymous users cannot select payments directly');
select ok(not has_table_privilege('anon', 'public.deliveries', 'SELECT'), 'anonymous users cannot select deliveries directly');
select ok(not has_table_privilege('anon', 'public.order_access_tokens', 'SELECT'), 'anonymous users cannot select order access tokens directly');
select ok(not has_table_privilege('anon', 'public.outbox_jobs', 'SELECT'), 'anonymous users cannot select outbox jobs directly');

select has_trigger('public', 'products', 'products_set_updated_at', 'products update their timestamp');
select has_trigger('public', 'orders', 'orders_set_updated_at', 'orders update their timestamp');
select has_trigger('public', 'payments', 'payments_set_updated_at', 'payments update their timestamp');
select has_trigger('public', 'deliveries', 'deliveries_set_updated_at', 'deliveries update their timestamp');
select has_trigger('public', 'outbox_jobs', 'outbox_jobs_set_updated_at', 'outbox jobs update their timestamp');

insert into public.tenants (id, name)
values ('10000000-0000-0000-0000-000000000001', 'Test tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'test-store', 'Test store', 'Asia/Tokyo'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'other-store', 'Other store', 'Asia/Tokyo');

insert into public.products (id, tenant_id, store_id, name, availability_status, publication_status, display_order)
values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Cream puff', 'available', 'published', 0),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'Other product', 'available', 'published', 0);

select throws_ok(
  $$insert into public.products (tenant_id, store_id, name, availability_status, publication_status, display_order)
    values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Invalid', 'unknown', 'published', 0)$$,
  '23514',
  null,
  'unknown product availability is rejected'
);

insert into public.tax_rules (id, tenant_id, store_id, code, rate_basis_points, pricing_mode, effective_from)
values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'food', 800, 'tax_inclusive', '2026-01-01T00:00:00Z');

insert into public.product_prices (tenant_id, store_id, product_id, tax_rule_id, amount, currency, effective_from, effective_until)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 500, 'JPY', '2026-01-01T00:00:00Z', '2027-01-01T00:00:00Z');

select throws_ok(
  $$insert into public.product_prices (tenant_id, store_id, product_id, tax_rule_id, amount, currency, effective_from, effective_until)
    values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 550, 'JPY', '2026-06-01T00:00:00Z', '2027-06-01T00:00:00Z')$$,
  '23P01',
  null,
  'overlapping prices for one product are rejected'
);

select throws_ok(
  $$insert into public.product_prices (tenant_id, store_id, product_id, tax_rule_id, amount, currency, effective_from)
    values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', 500, 'JPY', '2028-01-01T00:00:00Z')$$,
  '23503',
  null,
  'a price cannot reference a product from another store'
);

insert into public.order_acceptance_rules (
  tenant_id, store_id, lead_time_min_minutes, lead_time_max_minutes,
  max_total_quantity, effective_from
)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 60, 1440, 30, '2026-01-01T00:00:00Z');

select throws_ok(
  $$insert into public.order_acceptance_rules (
      tenant_id, store_id, lead_time_min_minutes, lead_time_max_minutes,
      max_total_quantity, effective_from
    ) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 120, 2880, 80, '2026-01-01T00:00:00Z')$$,
  '23P01',
  null,
  'simultaneously effective overlapping lead-time rules are rejected'
);

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id, address_fingerprint,
  amount, currency, quoted_at, expires_at, requested_delivery_at
)
values (
  '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001', 'uber_direct', 'quote-test',
  repeat('a', 43), 1000, 'JPY', '2026-08-24T00:00:00Z',
  '2026-08-24T00:15:00Z', '2026-08-24T03:00:00Z'
);

insert into public.orders (
  id, tenant_id, store_id, delivery_quote_id, public_reference,
  customer_name, customer_email, customer_phone, delivery_address,
  delivery_address_fingerprint, requested_delivery_at, total_quantity,
  acceptance_rule_snapshot, order_status, preparation_status, subtotal,
  tax_total, provider_delivery_quote_amount, customer_delivery_fee,
  delivery_quote_expires_at, total, currency, calculation_version
)
values (
  '60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001',
  'order_test_reference_001', 'Test Customer', 'test@example.invalid', '+810000000000',
  '{"line1":"test"}', repeat('a', 43), '2026-08-24T03:00:00Z', 1,
  '{"leadTimeMinMinutes":60,"maxTotalQuantity":30}', 'pending_payment', 'not_started',
  500, 37, 1000, 1000, '2026-08-24T00:15:00Z', 1500, 'JPY', 'v1'
);

select throws_ok(
  $$update public.orders
    set customer_phone = '--------'
    where id = '60000000-0000-0000-0000-000000000001'$$,
  '23514',
  null,
  'an order cannot persist a phone-shaped value without contactable digits'
);

select throws_ok(
  $$insert into public.orders (
      tenant_id, store_id, delivery_quote_id, public_reference, customer_name,
      customer_email, customer_phone, delivery_address, delivery_address_fingerprint,
      requested_delivery_at, total_quantity, acceptance_rule_snapshot, subtotal,
      tax_total, provider_delivery_quote_amount, customer_delivery_fee,
      delivery_quote_expires_at, total, currency, calculation_version
    ) values (
      '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
      '50000000-0000-0000-0000-000000000001', 'order_invalid_total_001', 'Test',
      'test@example.invalid', '+810000000000', '{}', repeat('a', 43),
      '2026-08-24T03:00:00Z', 1, '{}', 500, 37, 1000, 1000,
      '2026-08-24T00:15:00Z', 1499, 'JPY', 'v1'
    )$$,
  '23514',
  null,
  'order total must equal subtotal plus customer delivery fee'
);

select throws_ok(
  $$insert into public.order_items (
      tenant_id, store_id, order_id, product_id, product_name_snapshot,
      unit_price_snapshot, tax_rate_basis_points_snapshot, tax_amount_snapshot,
      quantity, options_snapshot, line_total
    ) values (
      '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
      '60000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002',
      'Other product', 500, 800, 37, 1, '[]', 500
    )$$,
  '23503',
  null,
  'an order item cannot reference a product from another store'
);

select throws_ok(
  $$insert into public.payments (tenant_id, store_id, order_id, provider, status, amount, currency)
    values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'stripe', 'unknown', 1500, 'JPY')$$,
  '23514',
  null,
  'unknown payment status is rejected'
);

insert into public.deliveries (tenant_id, store_id, order_id, provider, status, delivery_fee, currency)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'uber_direct', 'delivery_requested', 1100, 'JPY');

select throws_ok(
  $$insert into public.deliveries (tenant_id, store_id, order_id, provider, status, delivery_fee, currency)
    values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'uber_direct', 'delivering', 1200, 'JPY')$$,
  '23505',
  null,
  'an order cannot have two active deliveries'
);

select throws_ok(
  $$insert into public.order_access_tokens (tenant_id, store_id, order_id, token_hash, expires_at)
    values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'too-short', '2026-08-25T00:00:00Z')$$,
  '23514',
  null,
  'order access tokens store a fixed-length hash only'
);

select * from finish();
rollback;
