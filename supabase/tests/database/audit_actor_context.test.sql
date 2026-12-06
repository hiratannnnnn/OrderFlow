begin;

select plan(15);

select has_column('public', 'audit_logs', 'actor_kind', 'audit logs classify every actor');
select has_column('public', 'audit_logs', 'system_actor', 'audit logs identify non-human actors');
select ok(
  not has_table_privilege('service_role', 'public.audit_logs', 'INSERT'),
  'the service role cannot forge audit rows outside security-definer operations'
);
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values (
  'a1000000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'audit-user@example.invalid', '',
  now(), now(), now()
);
insert into public.tenants (id, name)
values ('a2000000-0000-4000-8000-000000000001', 'Audit actor tenant');
insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  'a3000000-0000-4000-8000-000000000001',
  'a2000000-0000-4000-8000-000000000001',
  'audit-actor-store', 'Audit actor store', 'Asia/Tokyo'
);

insert into public.audit_logs (
  tenant_id, store_id, actor_user_id, action, resource_type,
  resource_id, request_id, metadata
) values (
  'a2000000-0000-4000-8000-000000000001',
  'a3000000-0000-4000-8000-000000000001',
  'a1000000-0000-4000-8000-000000000001',
  'admin.test', 'order', 'test-user', 'audit-user-request-001', '{}'
);
select results_eq(
  $$select actor_kind, actor_user_id, system_actor
    from public.audit_logs where resource_id = 'test-user'$$,
  $$values ('user'::text, 'a1000000-0000-4000-8000-000000000001'::uuid, null::text)$$,
  'a human audit actor is represented only by its verified user ID'
);

insert into public.audit_logs (
  tenant_id, store_id, system_actor, action, resource_type,
  resource_id, request_id, metadata
) values
  (
    'a2000000-0000-4000-8000-000000000001',
    'a3000000-0000-4000-8000-000000000001',
    'webhook:payment_provider', 'system.test', 'payment',
    'test-webhook', 'audit-system-request-001', '{}'
  ),
  (
    'a2000000-0000-4000-8000-000000000001',
    'a3000000-0000-4000-8000-000000000001',
    'cron:order_confirmation_worker', 'system.test', 'outbox_job',
    'test-cron', 'audit-system-request-002', '{}'
  ),
  (
    'a2000000-0000-4000-8000-000000000001',
    'a3000000-0000-4000-8000-000000000001',
    'system:fake_payment', 'system.test', 'payment',
    'test-system', 'audit-system-request-003', '{}'
  );
select results_eq(
  $$select resource_id, actor_kind, system_actor
    from public.audit_logs
    where resource_id in ('test-webhook', 'test-cron', 'test-system')
    order by resource_id$$,
  $$values
    ('test-cron'::text, 'cron'::text, 'cron:order_confirmation_worker'::text),
    ('test-system'::text, 'system'::text, 'system:fake_payment'::text),
    ('test-webhook'::text, 'webhook'::text, 'webhook:payment_provider'::text)$$,
  'webhook, Cron and internal system actors remain distinguishable'
);

select throws_ok(
  $$insert into public.audit_logs (
      tenant_id, store_id, action, resource_type, request_id, metadata
    ) values (
      'a2000000-0000-4000-8000-000000000001',
      'a3000000-0000-4000-8000-000000000001',
      'invalid.test', 'order', 'audit-invalid-request-001', '{}'
    )$$,
  '23514',
  'new row for relation "audit_logs" violates check constraint "audit_logs_actor_identity_check"',
  'an audit row cannot omit its actor identity'
);
select throws_ok(
  $$insert into public.audit_logs (
      tenant_id, store_id, actor_user_id, system_actor,
      action, resource_type, request_id, metadata
    ) values (
      'a2000000-0000-4000-8000-000000000001',
      'a3000000-0000-4000-8000-000000000001',
      'a1000000-0000-4000-8000-000000000001', 'system:fake_payment',
      'invalid.test', 'order', 'audit-invalid-request-002', '{}'
    )$$,
  '23514',
  'new row for relation "audit_logs" violates check constraint "audit_logs_actor_identity_check"',
  'a human cannot also be represented as a system actor'
);
select throws_ok(
  $$insert into public.audit_logs (
      tenant_id, store_id, system_actor,
      action, resource_type, request_id, metadata
    ) values (
      'a2000000-0000-4000-8000-000000000001',
      'a3000000-0000-4000-8000-000000000001', 'worker',
      'invalid.test', 'order', 'audit-invalid-request-003', '{}'
    )$$,
  '23514',
  'new row for relation "audit_logs" violates check constraint "audit_logs_system_actor_check"',
  'a system actor must include an allowlisted actor kind prefix'
);

select lives_ok(
  $$insert into public.audit_logs (
      tenant_id, store_id, system_actor, action, resource_type,
      request_id, metadata
    ) values (
      'a2000000-0000-4000-8000-000000000001',
      'a3000000-0000-4000-8000-000000000001', 'system:database',
      'unknown.empty_metadata', 'order', 'audit-metadata-request-001', '{}'
    )$$,
  'an unknown future action may use empty metadata safely'
);
select throws_ok(
  $$insert into public.audit_logs (
      tenant_id, store_id, system_actor, action, resource_type,
      request_id, metadata
    ) values (
      'a2000000-0000-4000-8000-000000000001',
      'a3000000-0000-4000-8000-000000000001', 'system:database',
      'unknown.metadata', 'order', 'audit-metadata-request-002',
      '{"note":"not allowlisted"}'
    )$$,
  '23514',
  'new row for relation "audit_logs" violates check constraint "audit_logs_metadata_allowlist_check"',
  'unknown actions cannot add metadata without a migration'
);
select lives_ok(
  $$insert into public.audit_logs (
      tenant_id, store_id, system_actor, action, resource_type,
      request_id, metadata
    ) values (
      'a2000000-0000-4000-8000-000000000001',
      'a3000000-0000-4000-8000-000000000001', 'system:database',
      'order.status_changed', 'order', 'audit-metadata-request-003',
      '{"from":"pending_payment","to":"confirmed"}'
    )$$,
  'state audit metadata accepts exactly the documented keys'
);
select throws_ok(
  $$insert into public.audit_logs (
      tenant_id, store_id, system_actor, action, resource_type,
      request_id, metadata
    ) values (
      'a2000000-0000-4000-8000-000000000001',
      'a3000000-0000-4000-8000-000000000001', 'system:database',
      'order.status_changed', 'order', 'audit-metadata-request-004',
      '{"from":"pending_payment","to":"confirmed","email":"secret@example.invalid"}'
    )$$,
  '23514',
  'new row for relation "audit_logs" violates check constraint "audit_logs_metadata_allowlist_check"',
  'state audit metadata rejects non-allowlisted keys'
);
select throws_ok(
  $$update public.audit_logs set action = 'rewritten' where resource_id = 'test-user'$$,
  'P0001', 'audit_logs are append-only',
  'the expanded audit model remains append-only'
);
select throws_ok(
  $$delete from public.audit_logs where resource_id = 'test-user'$$,
  'P0001', 'audit_logs are append-only',
  'expanded audit rows still cannot be deleted'
);
delete from auth.users
where id = 'a1000000-0000-4000-8000-000000000001';
select is(
  (
    select actor_user_id
    from public.audit_logs
    where resource_id = 'test-user'
  ),
  'a1000000-0000-4000-8000-000000000001'::uuid,
  'deleting an Auth account preserves its historical audit identity'
);

select * from finish();
rollback;
