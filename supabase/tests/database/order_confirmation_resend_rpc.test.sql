begin;

select plan(30);

select has_function(
  'public', 'enqueue_order_confirmation_resend',
  array['uuid', 'uuid', 'uuid', 'text'],
  'order confirmation resend function exists'
);
select is(
  (
    select count(*)
    from pg_proc as procedure
    join pg_namespace as namespace on namespace.oid = procedure.pronamespace
    where namespace.nspname = 'public'
      and procedure.proname = 'enqueue_order_confirmation_resend'
      and (
        has_function_privilege('anon', procedure.oid, 'EXECUTE')
        or has_function_privilege('authenticated', procedure.oid, 'EXECUTE')
      )
  ),
  0::bigint,
  'browser roles cannot enqueue a confirmation resend'
);
select is(
  (
    select count(*)
    from pg_proc as procedure
    join pg_namespace as namespace on namespace.oid = procedure.pronamespace
    where namespace.nspname = 'public'
      and procedure.proname = 'enqueue_order_confirmation_resend'
      and has_function_privilege('service_role', procedure.oid, 'EXECUTE')
  ),
  1::bigint,
  'the service role can enqueue a confirmation resend'
);
select has_index(
  'public', 'outbox_jobs', 'outbox_order_confirmation_resend_request_idx',
  'resend request IDs are unique within a store'
);
select has_index(
  'public', 'outbox_jobs', 'outbox_one_active_order_confirmation_idx',
  'an order has at most one active confirmation job'
);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values (
  '81000000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'resend-admin@example.invalid', '',
  now(), '{}'::jsonb, '{}'::jsonb, now(), now()
);

insert into public.tenants (id, name)
values ('82000000-0000-4000-8000-000000000001', 'Resend tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values
  (
    '83000000-0000-4000-8000-000000000001',
    '82000000-0000-4000-8000-000000000001',
    'resend-store', 'Resend store', 'Asia/Tokyo'
  ),
  (
    '83000000-0000-4000-8000-000000000002',
    '82000000-0000-4000-8000-000000000001',
    'resend-other-store', 'Resend other store', 'Asia/Tokyo'
  );

insert into public.admin_memberships (
  tenant_id, store_id, user_id, role
) values (
  '82000000-0000-4000-8000-000000000001',
  '83000000-0000-4000-8000-000000000001',
  '81000000-0000-4000-8000-000000000001',
  'manager'
);

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id,
  address_fingerprint, amount, currency, quoted_at, expires_at,
  requested_delivery_at
)
select
  quote.id,
  '82000000-0000-4000-8000-000000000001'::uuid,
  '83000000-0000-4000-8000-000000000001'::uuid,
  'uber_direct', quote.provider_quote_id,
  repeat(quote.fingerprint_character, 43), 850, 'JPY',
  now() - interval '1 minute', now() + interval '10 minutes',
  now() + interval '2 hours'
from (
  values
    ('84000000-0000-4000-8000-000000000001'::uuid, 'resend-quote-a', 'a'),
    ('84000000-0000-4000-8000-000000000002'::uuid, 'resend-quote-b', 'b'),
    ('84000000-0000-4000-8000-000000000003'::uuid, 'resend-quote-c', 'c')
) as quote(id, provider_quote_id, fingerprint_character);

insert into public.orders (
  id, tenant_id, store_id, delivery_quote_id, public_reference,
  customer_name, customer_email, customer_phone, delivery_address,
  delivery_address_fingerprint, requested_delivery_at, total_quantity,
  acceptance_rule_snapshot, order_status, preparation_status, subtotal,
  tax_total, provider_delivery_quote_amount, customer_delivery_fee,
  delivery_quote_expires_at, total, currency, calculation_version
)
select
  order_fixture.id,
  '82000000-0000-4000-8000-000000000001'::uuid,
  '83000000-0000-4000-8000-000000000001'::uuid,
  order_fixture.quote_id,
  order_fixture.public_reference,
  'Resend Customer', 'resend-customer@example.invalid', '+819000000000',
  '{"line1":"Resend test"}'::jsonb,
  repeat(order_fixture.fingerprint_character, 43),
  now() + interval '2 hours', 1, '{}'::jsonb,
  order_fixture.order_status, 'not_started', 500, 37, 850, 850,
  now() + interval '10 minutes', 1350, 'JPY', 'jpy_tax_inclusive_v1'
from (
  values
    (
      '85000000-0000-4000-8000-000000000001'::uuid,
      '84000000-0000-4000-8000-000000000001'::uuid,
      'resend_order_a_0001', 'a', 'confirmed'
    ),
    (
      '85000000-0000-4000-8000-000000000002'::uuid,
      '84000000-0000-4000-8000-000000000002'::uuid,
      'resend_order_b_0001', 'b', 'confirmed'
    ),
    (
      '85000000-0000-4000-8000-000000000003'::uuid,
      '84000000-0000-4000-8000-000000000003'::uuid,
      'resend_order_c_0001', 'c', 'pending_payment'
    )
) as order_fixture(
  id, quote_id, public_reference, fingerprint_character, order_status
);

insert into public.outbox_jobs (
  id, tenant_id, store_id, job_type, payload, status, completed_at
) values (
  '86000000-0000-4000-8000-000000000001',
  '82000000-0000-4000-8000-000000000001',
  '83000000-0000-4000-8000-000000000001',
  'send_order_confirmation',
  '{"orderId":"85000000-0000-4000-8000-000000000001"}',
  'completed', now()
);

insert into public.order_access_tokens (
  id, tenant_id, store_id, order_id, token_hash, purpose, expires_at
)
values
  (
    '87000000-0000-4000-8000-000000000001',
    '82000000-0000-4000-8000-000000000001',
    '83000000-0000-4000-8000-000000000001',
    '85000000-0000-4000-8000-000000000001',
    repeat('e', 43), 'email_link', now() + interval '1 day'
  ),
  (
    '87000000-0000-4000-8000-000000000002',
    '82000000-0000-4000-8000-000000000001',
    '83000000-0000-4000-8000-000000000001',
    '85000000-0000-4000-8000-000000000001',
    repeat('c', 43), 'checkout_session', now() + interval '1 day'
  );

select throws_ok(
  $$select public.enqueue_order_confirmation_resend(
    '83000000-0000-4000-8000-000000000002',
    '85000000-0000-4000-8000-000000000001',
    '81000000-0000-4000-8000-000000000001',
    'resend-request-unauthorized'
  )$$,
  'P0001', 'RESEND_ACTOR_NOT_AUTHORIZED',
  'an actor without store membership cannot request a resend'
);
select throws_ok(
  $$select public.enqueue_order_confirmation_resend(
    '83000000-0000-4000-8000-000000000001',
    '85000000-0000-4000-8000-000000000003',
    '81000000-0000-4000-8000-000000000001',
    'resend-request-pending-order'
  )$$,
  'P0001', 'ORDER_CONFIRMATION_RESEND_NOT_ALLOWED',
  'an unconfirmed order cannot receive a confirmation resend'
);

create temporary table first_resend on commit drop as
select public.enqueue_order_confirmation_resend(
  '83000000-0000-4000-8000-000000000001',
  '85000000-0000-4000-8000-000000000001',
  '81000000-0000-4000-8000-000000000001',
  'resend-request-001'
) as result;

select ok(
  (select (result ->> 'created')::boolean
      and (result ->> 'job_id')::uuid is not null
      and (result ->> 'access_grant_id')::uuid is not null
   from first_resend),
  'the first request creates a job and a new access grant'
);
select results_eq(
  $$select payload - array['orderId', 'accessGrantId', 'resendRequestId']
    from public.outbox_jobs
    where id = (select (result ->> 'job_id')::uuid from first_resend)$$,
  $$values ('{}'::jsonb)$$,
  'the resend payload contains only allowlisted identifiers'
);
select is(
  (select payload ->> 'accessGrantId'
     from public.outbox_jobs
    where id = (select (result ->> 'job_id')::uuid from first_resend)),
  (select result ->> 'access_grant_id' from first_resend),
  'returned access grant matches the resend job payload'
);
select results_eq(
  $$select payload ->> 'orderId', payload ->> 'resendRequestId', status
    from public.outbox_jobs
    where id = (select (result ->> 'job_id')::uuid from first_resend)$$,
  $$values (
    '85000000-0000-4000-8000-000000000001'::text,
    'resend-request-001'::text,
    'pending'::text
  )$$,
  'the resend job is pending for the requested order'
);
select results_eq(
  $$select actor_user_id, action, request_id, metadata
    from public.audit_logs
    where action = 'order.confirmation_resend_requested'$$,
  $$values (
    '81000000-0000-4000-8000-000000000001'::uuid,
    'order.confirmation_resend_requested'::text,
    'resend-request-001'::text,
    '{}'::jsonb
  )$$,
  'the resend request is audited without PII or token data'
);
select ok(
  (select revoked_at is null from public.order_access_tokens
   where id = '87000000-0000-4000-8000-000000000001'),
  'enqueue keeps the previous email link active'
);
select ok(
  (select revoked_at is null from public.order_access_tokens
   where id = '87000000-0000-4000-8000-000000000002'),
  'enqueue keeps the checkout session active'
);

create temporary table replayed_resend on commit drop as
select public.enqueue_order_confirmation_resend(
  '83000000-0000-4000-8000-000000000001',
  '85000000-0000-4000-8000-000000000001',
  '81000000-0000-4000-8000-000000000001',
  'resend-request-001'
) as result;
select results_eq(
  $$select result ->> 'job_id', result ->> 'access_grant_id',
           (result ->> 'created')::boolean
    from replayed_resend$$,
  $$select result ->> 'job_id', result ->> 'access_grant_id', false
    from first_resend$$,
  'replaying one request returns the original job and grant'
);
select is(
  (select count(*) from public.outbox_jobs
   where payload ->> 'resendRequestId' = 'resend-request-001'),
  1::bigint,
  'replay creates no duplicate job'
);
select is(
  (select count(*) from public.audit_logs
   where request_id = 'resend-request-001'
     and action = 'order.confirmation_resend_requested'),
  1::bigint,
  'replay creates no duplicate audit log'
);
select throws_ok(
  $$select public.enqueue_order_confirmation_resend(
    '83000000-0000-4000-8000-000000000001',
    '85000000-0000-4000-8000-000000000002',
    '81000000-0000-4000-8000-000000000001',
    'resend-request-001'
  )$$,
  'P0001', 'RESEND_REQUEST_REUSED',
  'one request ID cannot be reused for another order'
);

insert into public.outbox_jobs (
  id, tenant_id, store_id, job_type, payload, status,
  attempt_count, max_attempts, locked_by, locked_until
) values (
  '86000000-0000-4000-8000-000000000002',
  '82000000-0000-4000-8000-000000000001',
  '83000000-0000-4000-8000-000000000001',
  'send_order_confirmation',
  '{"orderId":"85000000-0000-4000-8000-000000000002"}',
  'processing', 3, 3, 'final-attempt-worker', now() + interval '5 minutes'
);
select throws_ok(
  $$insert into public.outbox_jobs (
      tenant_id, store_id, job_type, payload
    ) values (
      '82000000-0000-4000-8000-000000000001',
      '83000000-0000-4000-8000-000000000001',
      'send_order_confirmation',
      '{"orderId":"85000000-0000-4000-8000-000000000002"}'
    )$$,
  '23505', null,
  'the unique index treats a processing final attempt as active'
);
select throws_ok(
  $$select public.enqueue_order_confirmation_resend(
    '83000000-0000-4000-8000-000000000001',
    '85000000-0000-4000-8000-000000000002',
    '81000000-0000-4000-8000-000000000001',
    'resend-request-final-attempt'
  )$$,
  'P0001', 'ORDER_CONFIRMATION_RESEND_IN_PROGRESS',
  'the resend RPC treats a processing final attempt as active'
);

update public.outbox_jobs
set status = 'failed', locked_by = null, locked_until = null
where id = '86000000-0000-4000-8000-000000000002';

select ok(
  (
    public.enqueue_order_confirmation_resend(
      '83000000-0000-4000-8000-000000000001',
      '85000000-0000-4000-8000-000000000002',
      '81000000-0000-4000-8000-000000000001',
      'resend-request-final-attempt'
    ) ->> 'created'
  )::boolean,
  'a resend is allowed after the exhausted final attempt becomes terminal'
);
select throws_ok(
  $$select public.enqueue_order_confirmation_resend(
    '83000000-0000-4000-8000-000000000001',
    '85000000-0000-4000-8000-000000000001',
    '81000000-0000-4000-8000-000000000001',
    'resend-request-002'
  )$$,
  'P0001', 'ORDER_CONFIRMATION_RESEND_IN_PROGRESS',
  'a second active confirmation job is rejected'
);

update public.outbox_jobs
set status = 'completed', completed_at = now()
where id = (select (result ->> 'job_id')::uuid from first_resend);

create temporary table second_resend on commit drop as
select public.enqueue_order_confirmation_resend(
  '83000000-0000-4000-8000-000000000001',
  '85000000-0000-4000-8000-000000000001',
  '81000000-0000-4000-8000-000000000001',
  'resend-request-002'
) as result;
select ok(
  (select (result ->> 'created')::boolean
      and result ->> 'access_grant_id' <>
        (select result ->> 'access_grant_id' from first_resend)
   from second_resend),
  'a later explicit resend receives a new access grant'
);

create temporary table issued_resend_grant on commit drop as
select public.issue_order_email_access_grant(
  '85000000-0000-4000-8000-000000000001',
  (select (result ->> 'access_grant_id')::uuid from second_resend),
  repeat('n', 43)
) as context;
select ok(
  (select context ->> 'access_grant_id' =
          (select result ->> 'access_grant_id' from second_resend)
   from issued_resend_grant),
  'the resend grant can be prepared by the email worker'
);
select ok(
  (select revoked_at is null from public.order_access_tokens
   where id = '87000000-0000-4000-8000-000000000001'),
  'preparing the resend still preserves the previous email link'
);
select ok(
  public.activate_order_email_access_grant(
    (select (result ->> 'access_grant_id')::uuid from second_resend)
  ),
  'the successfully delivered resend grant is activated'
);
select ok(
  (select revoked_at is not null from public.order_access_tokens
   where id = '87000000-0000-4000-8000-000000000001'),
  'successful resend delivery revokes the previous email link'
);
select ok(
  (select revoked_at is null from public.order_access_tokens
   where id = '87000000-0000-4000-8000-000000000002'),
  'successful resend delivery preserves the checkout session'
);
select ok(
  (select revoked_at is null and purpose = 'email_link'
   from public.order_access_tokens
   where id = (select (result ->> 'access_grant_id')::uuid from second_resend)),
  'the newly delivered email link remains active'
);
select throws_ok(
  $$select public.enqueue_order_confirmation_resend(
    '83000000-0000-4000-8000-000000000001',
    '85000000-0000-4000-8000-000000000001',
    '81000000-0000-4000-8000-000000000001',
    'short'
  )$$,
  'P0001', 'STATE_REQUEST_ID_INVALID',
  'a malformed resend request ID is rejected'
);

select * from finish();
rollback;
