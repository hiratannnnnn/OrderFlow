begin;

select plan(7);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
)
values
  (
    '91000000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'admin-a@example.invalid', '',
    now(), now(), now()
  ),
  (
    '91000000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'admin-b@example.invalid', '',
    now(), now(), now()
  );

insert into public.tenants (id, name)
values
  ('92000000-0000-4000-8000-000000000001', 'Admin auth tenant A'),
  ('92000000-0000-4000-8000-000000000002', 'Admin auth tenant B');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values
  (
    '93000000-0000-4000-8000-000000000001',
    '92000000-0000-4000-8000-000000000001',
    'admin-auth-store-a', 'Admin auth store A', 'Asia/Tokyo'
  ),
  (
    '93000000-0000-4000-8000-000000000002',
    '92000000-0000-4000-8000-000000000002',
    'admin-auth-store-b', 'Admin auth store B', 'Asia/Tokyo'
  );

insert into public.admin_memberships (
  tenant_id, store_id, user_id, role, is_active
)
values
  (
    '92000000-0000-4000-8000-000000000001',
    '93000000-0000-4000-8000-000000000001',
    '91000000-0000-4000-8000-000000000001', 'manager', true
  ),
  (
    '92000000-0000-4000-8000-000000000002',
    '93000000-0000-4000-8000-000000000002',
    '91000000-0000-4000-8000-000000000002', 'manager', true
  ),
  (
    '92000000-0000-4000-8000-000000000002',
    '93000000-0000-4000-8000-000000000002',
    '91000000-0000-4000-8000-000000000001', 'staff', false
  );

set local role authenticated;
select set_config(
  'request.jwt.claim.sub', '91000000-0000-4000-8000-000000000001', true
);

select is(
  (select count(*) from public.admin_memberships),
  1::bigint,
  'an authenticated user sees only their own active membership'
);
select is(
  (select store_id from public.admin_memberships),
  '93000000-0000-4000-8000-000000000001'::uuid,
  'the visible membership belongs to the expected store'
);
select is(
  (select count(*) from public.stores),
  1::bigint,
  'an authenticated user sees only stores they can access'
);
select is(
  (
    select count(*)
    from public.stores
    where id = '93000000-0000-4000-8000-000000000002'::uuid
  ),
  0::bigint,
  'an inactive membership does not grant store access'
);

reset role;

select throws_ok(
  $$insert into public.admin_memberships (
      tenant_id, store_id, user_id, role, is_active
    ) values (
      '92000000-0000-4000-8000-000000000001',
      '93000000-0000-4000-8000-000000000001',
      '91000000-0000-4000-8000-000000000001', 'superuser', true
    )$$,
  '23514',
  'new row for relation "admin_memberships" violates check constraint "admin_memberships_role_check"',
  'membership roles are restricted to the application vocabulary'
);

select throws_ok(
  $$insert into public.audit_logs (
      tenant_id, store_id, actor_user_id, action, resource_type,
      resource_id, request_id, metadata
    ) values (
      '92000000-0000-4000-8000-000000000001',
      '93000000-0000-4000-8000-000000000002',
      '91000000-0000-4000-8000-000000000001',
      'admin.test', 'order', 'test-order', 'audit-request-001', '{}'
    )$$,
  '23503',
  'insert or update on table "audit_logs" violates foreign key constraint "audit_logs_tenant_id_store_id_fkey"',
  'audit rows cannot pair a tenant with another tenant store'
);
select lives_ok(
  $$insert into public.audit_logs (
      tenant_id, store_id, actor_user_id, action, resource_type,
      resource_id, request_id, metadata
    ) values (
      '92000000-0000-4000-8000-000000000001',
      '93000000-0000-4000-8000-000000000001',
      '91000000-0000-4000-8000-000000000001',
      'admin.test', 'order', 'test-order', 'audit-request-002', '{}'
    )$$,
  'a matching tenant, store and actor can be audited'
);

select * from finish();
rollback;
