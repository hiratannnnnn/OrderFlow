begin;

select plan(40);

select has_function(
  'public', 'list_admin_products', array['uuid'],
  'admin product list function exists'
);
select has_function(
  'public', 'save_admin_product',
  array[
    'uuid', 'uuid', 'uuid', 'text', 'text', 'text', 'text', 'integer', 'text',
    'text', 'integer', 'integer', 'uuid'
  ],
  'admin product save function exists'
);
select has_function(
  'public', 'set_admin_product_image',
  array['uuid', 'uuid', 'uuid', 'text', 'text'],
  'admin product image reference function exists'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.set_admin_product_image(uuid,uuid,uuid,text,text)',
    'EXECUTE'
  ),
  'anonymous clients cannot update product image references'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.set_admin_product_image(uuid,uuid,uuid,text,text)',
    'EXECUTE'
  ),
  'authenticated clients cannot bypass the image upload API'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.set_admin_product_image(uuid,uuid,uuid,text,text)',
    'EXECUTE'
  ),
  'service role can call the membership-checked image mutation'
);
select is(
  (select public from storage.buckets where id = 'product-images'),
  false,
  'product image bucket is private'
);
select is(
  (select file_size_limit from storage.buckets where id = 'product-images'),
  5242880::bigint,
  'product image bucket enforces the 5 MiB limit'
);
select is(
  (
    select cardinality(allowed_mime_types)
    from storage.buckets
    where id = 'product-images'
  ),
  3,
  'product image bucket only allows the three MVP MIME types'
);
select ok(
  not has_function_privilege(
    'anon', 'public.list_admin_products(uuid)', 'EXECUTE'
  ),
  'anonymous clients cannot list admin products'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.list_admin_products(uuid)', 'EXECUTE'
  ),
  'authenticated sessions can call the membership-checked list function'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.save_admin_product(uuid,uuid,uuid,text,text,text,text,integer,text,text,integer,integer,uuid)',
    'EXECUTE'
  ),
  'authenticated clients cannot call the service-role mutation directly'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.save_admin_product(uuid,uuid,uuid,text,text,text,text,integer,text,text,integer,integer,uuid)',
    'EXECUTE'
  ),
  'service role can call the membership-checked mutation'
);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
)
values
  (
    'c1000000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'products-admin@example.invalid', '',
    now(), now(), now()
  ),
  (
    'c1000000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'products-inactive@example.invalid', '',
    now(), now(), now()
  );

insert into public.tenants (id, name)
values
  ('c2000000-0000-4000-8000-000000000001', 'Admin products tenant A'),
  ('c2000000-0000-4000-8000-000000000002', 'Admin products tenant B');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values
  (
    'c3000000-0000-4000-8000-000000000001',
    'c2000000-0000-4000-8000-000000000001',
    'admin-products-a', 'Admin products A', 'Asia/Tokyo'
  ),
  (
    'c3000000-0000-4000-8000-000000000002',
    'c2000000-0000-4000-8000-000000000002',
    'admin-products-b', 'Admin products B', 'Asia/Tokyo'
  );

insert into public.admin_memberships (
  tenant_id, store_id, user_id, role, is_active
)
values
  (
    'c2000000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000001', 'staff', true
  ),
  (
    'c2000000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000002', 'staff', false
  );

insert into public.tax_rules (
  id, tenant_id, store_id, code, rate_basis_points, pricing_mode,
  effective_from
)
values
  (
    'c4000000-0000-4000-8000-000000000001',
    'c2000000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001',
    'standard', 1000, 'tax_inclusive', now() - interval '1 day'
  ),
  (
    'c4000000-0000-4000-8000-000000000002',
    'c2000000-0000-4000-8000-000000000002',
    'c3000000-0000-4000-8000-000000000002',
    'other', 800, 'tax_inclusive', now() - interval '1 day'
  );

insert into public.products (
  id, tenant_id, store_id, name, description, availability_status,
  publication_status, display_order, content_quantity
)
values
  (
    'c5000000-0000-4000-8000-000000000001',
    'c2000000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001',
    'Draft product', '', 'sold_out', 'draft', 2, 4
  ),
  (
    'c5000000-0000-4000-8000-000000000002',
    'c2000000-0000-4000-8000-000000000002',
    'c3000000-0000-4000-8000-000000000002',
    'Other product', '', 'available', 'published', 0, 10
  );

insert into public.product_prices (
  tenant_id, store_id, product_id, tax_rule_id, amount, currency,
  effective_from
)
values (
  'c2000000-0000-4000-8000-000000000001',
  'c3000000-0000-4000-8000-000000000001',
  'c5000000-0000-4000-8000-000000000001',
  'c4000000-0000-4000-8000-000000000001',
  500, 'JPY', now() - interval '1 day'
);

set local role authenticated;
select set_config(
  'request.jwt.claim.sub', 'c1000000-0000-4000-8000-000000000002', true
);
select throws_ok(
  $$select public.list_admin_products(
    'c3000000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'STORE_ACCESS_DENIED',
  'an inactive member cannot list products'
);

select set_config(
  'request.jwt.claim.sub', 'c1000000-0000-4000-8000-000000000001', true
);
create temporary table admin_product_list on commit drop as
select public.list_admin_products(
  'c3000000-0000-4000-8000-000000000001'
) as payload;

select is(
  (select jsonb_array_length(payload -> 'products') from admin_product_list),
  1,
  'the list contains all statuses only from the authorized store'
);
select is(
  (
    select payload -> 'products' -> 0 ->> 'availability_status'
    from admin_product_list
  ),
  'sold_out',
  'the list includes non-publicly-available products'
);
select is(
  (select jsonb_array_length(payload -> 'tax_rules') from admin_product_list),
  1,
  'the list includes active tax rules for editing'
);
select is(
  (select (payload -> 'products' -> 0 ->> 'content_quantity')::integer from admin_product_list),
  4,
  'the list exposes the trusted number of individual products in each set'
);

reset role;

select throws_ok(
  $$select public.save_admin_product(
    'c3000000-0000-4000-8000-000000000001', null,
    'c1000000-0000-4000-8000-000000000002',
    'inactive-actor-01', repeat('z', 43), 'Blocked', '', 4, 'available',
    'draft', 0, 100, 'c4000000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'ADMIN_ACTOR_FORBIDDEN',
  'an inactive actor cannot create a product'
);

create temporary table created_admin_product on commit drop as
select public.save_admin_product(
  'c3000000-0000-4000-8000-000000000001', null,
  'c1000000-0000-4000-8000-000000000001',
  'create-product-01', repeat('a', 43), ' New product ', 'Description', 6,
  'available', 'published', 1, 1200,
  'c4000000-0000-4000-8000-000000000001'
) as payload;

select is(
  (select payload ->> 'name' from created_admin_product),
  'New product',
  'create trims and returns the product name'
);
select is(
  (
    select count(*)::integer
    from public.products
    where store_id = 'c3000000-0000-4000-8000-000000000001'
      and name = 'New product'
  ),
  1,
  'create inserts one product'
);
select is(
  (
    select content_quantity
    from public.products
    where store_id = 'c3000000-0000-4000-8000-000000000001'
      and name = 'New product'
  ),
  6,
  'create persists the number of individual products in the set'
);
select is(
  (
    select count(*)::integer
    from public.product_prices
    where product_id = (
      select (payload ->> 'id')::uuid from created_admin_product
    )
  ),
  1,
  'create inserts the first effective price'
);
select is(
  (
    select public.save_admin_product(
      'c3000000-0000-4000-8000-000000000001', null,
      'c1000000-0000-4000-8000-000000000001',
      'create-product-01', repeat('a', 43), ' New product ', 'Description', 6,
      'available', 'published', 1, 1200,
      'c4000000-0000-4000-8000-000000000001'
    ) ->> 'id'
  ),
  (select payload ->> 'id' from created_admin_product),
  'create replays the original response for the same key and payload'
);
select is(
  (
    select count(*)::integer
    from public.products
    where store_id = 'c3000000-0000-4000-8000-000000000001'
      and name = 'New product'
  ),
  1,
  'create replay does not duplicate the product'
);
select throws_ok(
  $$select public.save_admin_product(
    'c3000000-0000-4000-8000-000000000001', null,
    'c1000000-0000-4000-8000-000000000001',
    'create-product-01', repeat('b', 43), 'Different', '', 2, 'available',
    'draft', 0, 100, 'c4000000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'IDEMPOTENCY_KEY_REUSED',
  'reusing a key for a different payload is rejected'
);

create temporary table updated_admin_product on commit drop as
select public.save_admin_product(
  'c3000000-0000-4000-8000-000000000001',
  'c5000000-0000-4000-8000-000000000001',
  'c1000000-0000-4000-8000-000000000001',
  'update-product-01', repeat('c', 43), 'Updated product', 'Updated', 8,
  'available', 'published', 3, 650,
  'c4000000-0000-4000-8000-000000000001'
) as payload;

select is(
  (select (payload -> 'current_price' ->> 'amount')::integer from updated_admin_product),
  650,
  'update returns the new price'
);
select is(
  (
    select count(*)::integer
    from public.product_prices
    where product_id = 'c5000000-0000-4000-8000-000000000001'
  ),
  2,
  'price changes preserve price history'
);
select results_eq(
  $$select name, availability_status, publication_status, display_order
    from public.products
    where id = 'c5000000-0000-4000-8000-000000000001'$$,
  $$values ('Updated product'::text, 'available'::text, 'published'::text, 3)$$,
  'update persists editable product fields'
);
select is(
  (
    select count(*)::integer
    from public.audit_logs
    where store_id = 'c3000000-0000-4000-8000-000000000001'
      and action in ('product.created', 'product.updated')
  ),
  2,
  'successful mutations record one user audit event each'
);
select throws_ok(
  $$select public.save_admin_product(
    'c3000000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000002',
    'c1000000-0000-4000-8000-000000000001',
    'cross-store-product', repeat('d', 43), 'Cross store', '', 2, 'available',
    'draft', 0, 100, 'c4000000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'PRODUCT_NOT_FOUND',
  'an actor cannot update a product from another store'
);
select throws_ok(
  $$select public.save_admin_product(
    'c3000000-0000-4000-8000-000000000001', null,
    'c1000000-0000-4000-8000-000000000001',
    'cross-store-tax', repeat('e', 43), 'Wrong tax', '', 2, 'available',
    'draft', 0, 100, 'c4000000-0000-4000-8000-000000000002'
  )$$,
  'P0001', 'TAX_RULE_NOT_AVAILABLE',
  'an actor cannot use a tax rule from another store'
);

select throws_ok(
  $$select public.set_admin_product_image(
    'c3000000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000002',
    'image-inactive-actor',
    'c3000000-0000-4000-8000-000000000001/c5000000-0000-4000-8000-000000000001/c7000000-0000-4000-8000-000000000001.webp'
  )$$,
  'P0001', 'ADMIN_ACTOR_FORBIDDEN',
  'an inactive actor cannot update an image reference'
);
select throws_ok(
  $$select public.set_admin_product_image(
    'c3000000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000001',
    'image-invalid-path', '../outside.svg'
  )$$,
  'P0001', 'ADMIN_PRODUCT_IMAGE_INPUT_INVALID',
  'an image reference outside its store and product scope is rejected'
);

create temporary table updated_admin_product_image on commit drop as
select public.set_admin_product_image(
  'c3000000-0000-4000-8000-000000000001',
  'c5000000-0000-4000-8000-000000000001',
  'c1000000-0000-4000-8000-000000000001',
  'image-update-01',
  'c3000000-0000-4000-8000-000000000001/c5000000-0000-4000-8000-000000000001/c7000000-0000-4000-8000-000000000001.webp'
) as payload;

select is(
  (select payload ->> 'image_path' from updated_admin_product_image),
  'c3000000-0000-4000-8000-000000000001/c5000000-0000-4000-8000-000000000001/c7000000-0000-4000-8000-000000000001.webp',
  'image update returns the new private Storage reference'
);
select is(
  (
    select image_path
    from public.products
    where id = 'c5000000-0000-4000-8000-000000000001'
  ),
  'c3000000-0000-4000-8000-000000000001/c5000000-0000-4000-8000-000000000001/c7000000-0000-4000-8000-000000000001.webp',
  'image update persists the scoped reference'
);
select is(
  (
    select count(*)::integer
    from public.audit_logs
    where request_id = 'image-update-01'
      and actor_user_id = 'c1000000-0000-4000-8000-000000000001'
      and action = 'product.updated'
  ),
  1,
  'image update records the verified administrator audit event'
);
select throws_ok(
  $$select public.set_admin_product_image(
    'c3000000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000002',
    'c1000000-0000-4000-8000-000000000001',
    'image-cross-store', null
  )$$,
  'P0001', 'PRODUCT_NOT_FOUND',
  'an administrator cannot remove another store product image'
);

create temporary table removed_admin_product_image on commit drop as
select public.set_admin_product_image(
  'c3000000-0000-4000-8000-000000000001',
  'c5000000-0000-4000-8000-000000000001',
  'c1000000-0000-4000-8000-000000000001',
  'image-remove-01', null
) as payload;

select is(
  (select payload ->> 'old_image_path' from removed_admin_product_image),
  'c3000000-0000-4000-8000-000000000001/c5000000-0000-4000-8000-000000000001/c7000000-0000-4000-8000-000000000001.webp',
  'image removal returns the old object for cleanup'
);
select is(
  (
    select image_path
    from public.products
    where id = 'c5000000-0000-4000-8000-000000000001'
  ),
  null,
  'image removal clears the product reference'
);

select * from finish();
rollback;
