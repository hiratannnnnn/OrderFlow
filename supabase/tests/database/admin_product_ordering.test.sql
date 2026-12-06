begin;

select plan(15);

select has_function(
  'public', 'reorder_admin_products',
  array['uuid', 'uuid', 'text', 'text', 'uuid[]'],
  'admin product ordering function exists'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.reorder_admin_products(uuid,uuid,text,text,uuid[])',
    'EXECUTE'
  ),
  'anonymous clients cannot reorder products'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.reorder_admin_products(uuid,uuid,text,text,uuid[])',
    'EXECUTE'
  ),
  'authenticated clients cannot bypass the ordering API'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.reorder_admin_products(uuid,uuid,text,text,uuid[])',
    'EXECUTE'
  ),
  'service role can call the membership-checked ordering mutation'
);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
)
values
  (
    'ca100000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'order-active@example.invalid', '',
    now(), now(), now()
  ),
  (
    'ca100000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'order-inactive@example.invalid', '',
    now(), now(), now()
  );

insert into public.tenants (id, name)
values ('ca200000-0000-4000-8000-000000000001', 'Product order tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  'ca300000-0000-4000-8000-000000000001',
  'ca200000-0000-4000-8000-000000000001',
  'product-order-store', 'Product order store', 'Asia/Tokyo'
);

insert into public.admin_memberships (
  tenant_id, store_id, user_id, role, is_active
)
values
  (
    'ca200000-0000-4000-8000-000000000001',
    'ca300000-0000-4000-8000-000000000001',
    'ca100000-0000-4000-8000-000000000001', 'staff', true
  ),
  (
    'ca200000-0000-4000-8000-000000000001',
    'ca300000-0000-4000-8000-000000000001',
    'ca100000-0000-4000-8000-000000000002', 'staff', false
  );

insert into public.products (
  id, tenant_id, store_id, name, availability_status,
  publication_status, display_order
)
values
  (
    'ca500000-0000-4000-8000-000000000001',
    'ca200000-0000-4000-8000-000000000001',
    'ca300000-0000-4000-8000-000000000001',
    'First', 'available', 'published', 10
  ),
  (
    'ca500000-0000-4000-8000-000000000002',
    'ca200000-0000-4000-8000-000000000001',
    'ca300000-0000-4000-8000-000000000001',
    'Second', 'available', 'published', 20
  ),
  (
    'ca500000-0000-4000-8000-000000000003',
    'ca200000-0000-4000-8000-000000000001',
    'ca300000-0000-4000-8000-000000000001',
    'Third', 'available', 'published', 30
  );

select throws_ok(
  $$select public.reorder_admin_products(
    'ca300000-0000-4000-8000-000000000001',
    'ca100000-0000-4000-8000-000000000002',
    'product-order-inactive', repeat('i', 43),
    array[
      'ca500000-0000-4000-8000-000000000001'::uuid,
      'ca500000-0000-4000-8000-000000000002'::uuid,
      'ca500000-0000-4000-8000-000000000003'::uuid
    ]
  )$$,
  'P0001', 'ADMIN_ACTOR_FORBIDDEN',
  'an inactive administrator cannot reorder products'
);
select throws_ok(
  $$select public.reorder_admin_products(
    'ca300000-0000-4000-8000-000000000001',
    'ca100000-0000-4000-8000-000000000001',
    'product-order-duplicate', repeat('d', 43),
    array[
      'ca500000-0000-4000-8000-000000000001'::uuid,
      'ca500000-0000-4000-8000-000000000001'::uuid
    ]
  )$$,
  'P0001', 'ADMIN_PRODUCT_ORDER_INPUT_INVALID',
  'duplicate product IDs are rejected'
);
select throws_ok(
  $$select public.reorder_admin_products(
    'ca300000-0000-4000-8000-000000000001',
    'ca100000-0000-4000-8000-000000000001',
    'product-order-stale', repeat('s', 43),
    array[
      'ca500000-0000-4000-8000-000000000001'::uuid,
      'ca500000-0000-4000-8000-000000000002'::uuid
    ]
  )$$,
  'P0001', 'PRODUCT_ORDER_STALE',
  'an incomplete stale catalog is rejected'
);

create temporary table reordered_products on commit drop as
select public.reorder_admin_products(
  'ca300000-0000-4000-8000-000000000001',
  'ca100000-0000-4000-8000-000000000001',
  'product-order-success', repeat('a', 43),
  array[
    'ca500000-0000-4000-8000-000000000003'::uuid,
    'ca500000-0000-4000-8000-000000000001'::uuid,
    'ca500000-0000-4000-8000-000000000002'::uuid
  ]
) as payload;

select is(
  (select payload -> 'products' -> 0 ->> 'id' from reordered_products),
  'ca500000-0000-4000-8000-000000000003',
  'the response uses the persisted product order'
);
select results_eq(
  $$select id, display_order
    from public.products
    where store_id = 'ca300000-0000-4000-8000-000000000001'
    order by display_order$$,
  $$values
    ('ca500000-0000-4000-8000-000000000003'::uuid, 1),
    ('ca500000-0000-4000-8000-000000000001'::uuid, 2),
    ('ca500000-0000-4000-8000-000000000002'::uuid, 3)$$,
  'all display positions are replaced atomically and normalized'
);
select is(
  (
    select count(*)::integer
    from public.audit_logs
    where request_id = 'product-order-success'
      and action = 'product.reordered'
  ),
  1,
  'a successful reorder writes one audit event'
);
select is(
  (
    select actor_user_id
    from public.audit_logs
    where request_id = 'product-order-success'
  ),
  'ca100000-0000-4000-8000-000000000001'::uuid,
  'the audit event records the verified administrator'
);
select is(
  (
    select metadata
    from public.audit_logs
    where request_id = 'product-order-success'
  ),
  '{}'::jsonb,
  'the audit event does not copy product details into metadata'
);
select is(
  (
    select public.reorder_admin_products(
      'ca300000-0000-4000-8000-000000000001',
      'ca100000-0000-4000-8000-000000000001',
      'product-order-success', repeat('a', 43),
      array[
        'ca500000-0000-4000-8000-000000000003'::uuid,
        'ca500000-0000-4000-8000-000000000001'::uuid,
        'ca500000-0000-4000-8000-000000000002'::uuid
      ]
    ) -> 'products' -> 0 ->> 'id'
  ),
  'ca500000-0000-4000-8000-000000000003',
  'the same idempotency key and body replay the completed response'
);
select is(
  (
    select count(*)::integer
    from public.audit_logs
    where request_id = 'product-order-success'
  ),
  1,
  'an idempotent replay does not duplicate the audit event'
);
select throws_ok(
  $$select public.reorder_admin_products(
    'ca300000-0000-4000-8000-000000000001',
    'ca100000-0000-4000-8000-000000000001',
    'product-order-success', repeat('b', 43),
    array[
      'ca500000-0000-4000-8000-000000000001'::uuid,
      'ca500000-0000-4000-8000-000000000002'::uuid,
      'ca500000-0000-4000-8000-000000000003'::uuid
    ]
  )$$,
  'P0001', 'IDEMPOTENCY_KEY_REUSED',
  'reusing an idempotency key for another order is rejected'
);

select * from finish();
rollback;
