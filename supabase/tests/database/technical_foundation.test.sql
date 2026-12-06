begin;

select plan(21);

select has_table('public', 'tenants', 'tenants table exists');
select has_table('public', 'stores', 'stores table exists');
select has_table('public', 'admin_memberships', 'admin memberships table exists');
select has_table('public', 'idempotency_records', 'idempotency records table exists');
select has_table('public', 'webhook_events', 'webhook events table exists');
select has_table('public', 'audit_logs', 'audit logs table exists');

select is(
  (select relrowsecurity from pg_class where oid = 'public.tenants'::regclass),
  true,
  'tenants has row level security enabled'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.stores'::regclass),
  true,
  'stores has row level security enabled'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.admin_memberships'::regclass),
  true,
  'admin memberships has row level security enabled'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.idempotency_records'::regclass),
  true,
  'idempotency records has row level security enabled'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.webhook_events'::regclass),
  true,
  'webhook events has row level security enabled'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.audit_logs'::regclass),
  true,
  'audit logs has row level security enabled'
);

select ok(not has_table_privilege('anon', 'public.tenants', 'SELECT'), 'anonymous users cannot select tenants');
select ok(not has_table_privilege('anon', 'public.stores', 'SELECT'), 'anonymous users cannot select stores');
select ok(not has_table_privilege('anon', 'public.admin_memberships', 'SELECT'), 'anonymous users cannot select admin memberships');
select ok(not has_table_privilege('anon', 'public.idempotency_records', 'SELECT'), 'anonymous users cannot select idempotency records');
select ok(not has_table_privilege('anon', 'public.webhook_events', 'SELECT'), 'anonymous users cannot select webhook events');
select ok(not has_table_privilege('anon', 'public.audit_logs', 'SELECT'), 'anonymous users cannot select audit logs');

select has_function('app_private', 'can_access_store', array['uuid'], 'store access helper exists');
select has_trigger('public', 'audit_logs', 'audit_logs_reject_update', 'audit logs reject updates');
select has_trigger('public', 'audit_logs', 'audit_logs_reject_delete', 'audit logs reject deletes');

select * from finish();
rollback;
