begin;

select plan(10);

select has_function(
  'public', 'get_public_menu', array['text'],
  'public menu function exists'
);
select ok(
  not has_function_privilege('anon', 'public.get_public_menu(text)', 'EXECUTE'),
  'anonymous clients cannot query menu tables through the RPC directly'
);
select ok(
  not has_function_privilege('authenticated', 'public.get_public_menu(text)', 'EXECUTE'),
  'authenticated clients cannot query the public menu RPC directly'
);
select ok(
  has_function_privilege('service_role', 'public.get_public_menu(text)', 'EXECUTE'),
  'the server service role can query the public menu'
);

insert into public.tenants (id, name)
values ('31000000-0000-0000-0000-000000000001', 'Public menu tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  '32000000-0000-0000-0000-000000000001',
  '31000000-0000-0000-0000-000000000001',
  'public-menu-store', 'Public menu store', 'Asia/Tokyo'
);

insert into public.products (
  id, tenant_id, store_id, name, description, image_path,
  availability_status, publication_status, display_order
)
values
  (
    '33000000-0000-0000-0000-000000000001',
    '31000000-0000-0000-0000-000000000001',
    '32000000-0000-0000-0000-000000000001',
    'Second product', 'Shown second', 'products/second.webp',
    'available', 'published', 2
  ),
  (
    '33000000-0000-0000-0000-000000000002',
    '31000000-0000-0000-0000-000000000001',
    '32000000-0000-0000-0000-000000000001',
    'First product', 'Shown first', null,
    'available', 'published', 1
  ),
  (
    '33000000-0000-0000-0000-000000000003',
    '31000000-0000-0000-0000-000000000001',
    '32000000-0000-0000-0000-000000000001',
    'Sold out product', 'Must not be public', null,
    'sold_out', 'published', 3
  ),
  (
    '33000000-0000-0000-0000-000000000004',
    '31000000-0000-0000-0000-000000000001',
    '32000000-0000-0000-0000-000000000001',
    'Draft product', 'Must not be public', null,
    'available', 'draft', 4
  );

insert into public.tax_rules (
  id, tenant_id, store_id, code, rate_basis_points, pricing_mode,
  effective_from, effective_until
)
values (
  '34000000-0000-0000-0000-000000000001',
  '31000000-0000-0000-0000-000000000001',
  '32000000-0000-0000-0000-000000000001',
  'public_food', 800, 'tax_inclusive', now() - interval '1 day', now() + interval '1 day'
);

insert into public.product_prices (
  tenant_id, store_id, product_id, tax_rule_id, amount, currency,
  effective_from, effective_until
)
select
  '31000000-0000-0000-0000-000000000001'::uuid,
  '32000000-0000-0000-0000-000000000001'::uuid,
  product.product_id,
  '34000000-0000-0000-0000-000000000001'::uuid,
  product.amount,
  'JPY',
  now() - interval '1 day',
  now() + interval '1 day'
from (
  values
    ('33000000-0000-0000-0000-000000000001'::uuid, 500),
    ('33000000-0000-0000-0000-000000000002'::uuid, 600),
    ('33000000-0000-0000-0000-000000000003'::uuid, 700),
    ('33000000-0000-0000-0000-000000000004'::uuid, 800)
) as product(product_id, amount);

insert into public.order_acceptance_rules (
  tenant_id, store_id, lead_time_min_minutes, lead_time_max_minutes,
  max_total_quantity, effective_from
) values
  (
    '31000000-0000-0000-0000-000000000001',
    '32000000-0000-0000-0000-000000000001',
    60, 1440, 30, now() - interval '1 day'
  ),
  (
    '31000000-0000-0000-0000-000000000001',
    '32000000-0000-0000-0000-000000000001',
    1440, null, null, now() - interval '1 day'
  );

create temporary table public_menu_result on commit drop as
select public.get_public_menu('public-menu-store') as payload;

select is(
  (select payload ->> 'store_id' from public_menu_result),
  '32000000-0000-0000-0000-000000000001',
  'the menu identifies its store without exposing the tenant'
);
select is(
  (select payload ->> 'store_name' from public_menu_result),
  'Public menu store',
  'the menu includes the public store name'
);
select is(
  (select jsonb_array_length(payload -> 'items') from public_menu_result),
  2,
  'only published and available products with current pricing are returned'
);
select is(
  (select payload -> 'acceptance_rules' from public_menu_result),
  '[{"max_total_quantity": 30, "lead_time_max_minutes": 1440, "lead_time_min_minutes": 60}, {"max_total_quantity": null, "lead_time_max_minutes": null, "lead_time_min_minutes": 1440}]'::jsonb,
  'the menu exposes current non-sensitive acceptance limits for early guidance'
);
select results_eq(
  $$select
      item ->> 'product_id',
      item ->> 'product_name',
      (item ->> 'unit_price')::integer,
      item ->> 'currency',
      (item ->> 'tax_rate_basis_points')::integer
    from public_menu_result,
    lateral jsonb_array_elements(payload -> 'items') as item$$,
  $$values
    ('33000000-0000-0000-0000-000000000002', 'First product', 600, 'JPY', 800),
    ('33000000-0000-0000-0000-000000000001', 'Second product', 500, 'JPY', 800)$$,
  'menu items use current trusted price and tax data in display order'
);
select throws_ok(
  $$select public.get_public_menu('missing-store')$$,
  'P0001', 'STORE_NOT_FOUND',
  'an unknown store slug is not confused with an empty menu'
);

select * from finish();
rollback;
