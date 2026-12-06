begin;

select plan(36);

select has_function(
  'public', 'claim_outbox_jobs', array['text', 'text[]', 'integer', 'integer'],
  'outbox claim function exists'
);
select has_function(
  'public', 'renew_outbox_job_lease', array['uuid', 'text', 'integer'],
  'outbox lease renewal function exists'
);
select has_function(
  'public', 'complete_outbox_job', array['uuid', 'text'],
  'outbox completion function exists'
);
select has_function(
  'public', 'fail_outbox_job', array['uuid', 'text', 'text'],
  'outbox failure function exists'
);
select is(
  (
    select count(*)
    from pg_proc as procedure
    join pg_namespace as namespace on namespace.oid = procedure.pronamespace
    where namespace.nspname = 'public'
      and procedure.proname in (
        'claim_outbox_jobs', 'renew_outbox_job_lease',
        'complete_outbox_job', 'fail_outbox_job'
      )
      and (
        has_function_privilege('anon', procedure.oid, 'EXECUTE')
        or has_function_privilege('authenticated', procedure.oid, 'EXECUTE')
      )
  ),
  0::bigint,
  'browser roles cannot execute outbox worker functions'
);
select is(
  (
    select count(*)
    from pg_proc as procedure
    join pg_namespace as namespace on namespace.oid = procedure.pronamespace
    where namespace.nspname = 'public'
      and procedure.proname in (
        'claim_outbox_jobs', 'renew_outbox_job_lease',
        'complete_outbox_job', 'fail_outbox_job'
      )
      and has_function_privilege('service_role', procedure.oid, 'EXECUTE')
  ),
  4::bigint,
  'the service role can execute all outbox worker functions'
);
select matches(
  pg_get_functiondef('public.claim_outbox_jobs(text,text[],integer,integer)'::regprocedure),
  'for update skip locked',
  'claim serializes candidates without blocking another worker'
);
select has_index(
  'public', 'outbox_jobs', 'outbox_jobs_expired_lease_idx',
  'expired processing leases have a claim index'
);

insert into public.tenants (id, name)
values ('71000000-0000-4000-8000-000000000001', 'Outbox worker tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  '72000000-0000-4000-8000-000000000001',
  '71000000-0000-4000-8000-000000000001',
  'outbox-worker-store', 'Outbox worker store', 'Asia/Tokyo'
);

insert into public.outbox_jobs (
  id, tenant_id, store_id, job_type, payload, status, attempt_count,
  max_attempts, available_at, locked_by, locked_until
)
values
  (
    '73000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001',
    'send_order_confirmation',
    '{"orderId":"74000000-0000-4000-8000-000000000001"}',
    'pending', 0, 3, now() - interval '5 minutes', null, null
  ),
  (
    '73000000-0000-4000-8000-000000000002',
    '71000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001',
    'send_order_confirmation',
    '{"orderId":"74000000-0000-4000-8000-000000000002"}',
    'failed', 1, 3, now() - interval '4 minutes', null, null
  ),
  (
    '73000000-0000-4000-8000-000000000003',
    '71000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001',
    'send_order_confirmation',
    '{"orderId":"74000000-0000-4000-8000-000000000003"}',
    'processing', 1, 3, now() - interval '3 minutes',
    'dead-worker', now() - interval '1 minute'
  ),
  (
    '73000000-0000-4000-8000-000000000004',
    '71000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001',
    'send_order_confirmation',
    '{"orderId":"74000000-0000-4000-8000-000000000004"}',
    'processing', 2, 2, now() - interval '2 minutes',
    'dead-worker', now() - interval '1 minute'
  ),
  (
    '73000000-0000-4000-8000-000000000005',
    '71000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001',
    'send_order_confirmation',
    '{"orderId":"74000000-0000-4000-8000-000000000005"}',
    'pending', 0, 3, now() + interval '1 hour', null, null
  ),
  (
    '73000000-0000-4000-8000-000000000006',
    '71000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001',
    'reconcile_provider_state', '{}',
    'pending', 0, 3, now() - interval '10 minutes', null, null
  ),
  (
    '73000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000001',
    '72000000-0000-4000-8000-000000000001',
    'send_order_confirmation',
    '{"orderId":"74000000-0000-4000-8000-000000000007"}',
    'pending', 2, 2, now() - interval '1 minute', null, null
  );

select throws_ok(
  $$select public.claim_outbox_jobs('', array['send_order_confirmation'], 1, 60)$$,
  'P0001', 'OUTBOX_CLAIM_INVALID',
  'claim rejects an empty worker ID'
);
select throws_ok(
  $$select public.claim_outbox_jobs('worker-a', array['INVALID'], 1, 60)$$,
  'P0001', 'OUTBOX_CLAIM_INVALID',
  'claim rejects malformed job types'
);
select throws_ok(
  $$select public.claim_outbox_jobs(
    'worker-a', array['send_order_confirmation', null], 1, 60
  )$$,
  'P0001', 'OUTBOX_CLAIM_INVALID',
  'claim rejects null job types'
);
select throws_ok(
  $$select public.claim_outbox_jobs(
    'worker-a', array['send_order_confirmation'], null, 60
  )$$,
  'P0001', 'OUTBOX_CLAIM_INVALID',
  'claim requires an explicit batch size'
);
select throws_ok(
  $$select public.claim_outbox_jobs('worker-a', array['send_order_confirmation'], 101, 60)$$,
  'P0001', 'OUTBOX_CLAIM_INVALID',
  'claim bounds its batch size'
);

create temporary table first_claim on commit drop as
select * from public.claim_outbox_jobs(
  'worker-a', array['send_order_confirmation'], 1, 60
);
select results_eq(
  $$select id, job_type, attempt_count, max_attempts
    from first_claim$$,
  $$values (
    '73000000-0000-4000-8000-000000000001'::uuid,
    'send_order_confirmation'::text, 1, 3
  )$$,
  'claim returns the oldest due matching job and increments its attempt'
);
select results_eq(
  $$select status, locked_by, locked_until > now()
    from public.outbox_jobs
    where id = '73000000-0000-4000-8000-000000000001'$$,
  $$values ('processing'::text, 'worker-a'::text, true)$$,
  'claim persists the active worker lease'
);
select is(
  (select status = 'processing' and locked_until > now()
   from public.outbox_jobs
   where id = '73000000-0000-4000-8000-000000000001'),
  true,
  'another worker cannot claim an active lease'
);
select throws_ok(
  $$select public.renew_outbox_job_lease(
    '73000000-0000-4000-8000-000000000001', 'worker-b', 60
  )$$,
  'P0001', 'OUTBOX_LEASE_LOST',
  'another worker cannot renew the lease'
);
select ok(
  public.renew_outbox_job_lease(
    '73000000-0000-4000-8000-000000000001', 'worker-a', 120
  ) > now() + interval '110 seconds',
  'the owner can renew an active lease'
);
select throws_ok(
  $$select public.complete_outbox_job(
    '73000000-0000-4000-8000-000000000001', 'worker-b'
  )$$,
  'P0001', 'OUTBOX_LEASE_LOST',
  'another worker cannot complete the job'
);
select ok(
  public.complete_outbox_job(
    '73000000-0000-4000-8000-000000000001', 'worker-a'
  ),
  'the lease owner can complete the job'
);
select results_eq(
  $$select status, locked_by, locked_until, completed_at is not null
    from public.outbox_jobs
    where id = '73000000-0000-4000-8000-000000000001'$$,
  $$values ('completed'::text, null::text, null::timestamptz, true)$$,
  'completion clears the lease and records completion time'
);
select ok(
  public.complete_outbox_job(
    '73000000-0000-4000-8000-000000000001', 'worker-a'
  ),
  'completion is idempotent after an ambiguous response'
);

create temporary table retry_claim on commit drop as
select * from public.claim_outbox_jobs(
  'worker-retry', array['send_order_confirmation'], 1, 60
);
select results_eq(
  $$select id, attempt_count from retry_claim$$,
  $$values ('73000000-0000-4000-8000-000000000002'::uuid, 2)$$,
  'a due failed job is claimed for its next attempt'
);
create temporary table retry_failure on commit drop as
select public.fail_outbox_job(
  '73000000-0000-4000-8000-000000000002',
  'worker-retry', 'EMAIL_PROVIDER_UNAVAILABLE'
) as result;
select results_eq(
  $$select (result ->> 'attempt_count')::integer,
           (result ->> 'will_retry')::boolean
    from retry_failure$$,
  $$values (2, true)$$,
  'a failure below the attempt limit remains retryable'
);
select ok(
  (select status = 'failed'
      and locked_by is null
      and last_error_code = 'EMAIL_PROVIDER_UNAVAILABLE'
      and available_at between now() + interval '55 seconds'
                           and now() + interval '65 seconds'
   from public.outbox_jobs
   where id = '73000000-0000-4000-8000-000000000002'),
  'the second failed attempt receives an exponential backoff'
);
select is(
  (select status = 'failed' and available_at > now()
   from public.outbox_jobs
   where id = '73000000-0000-4000-8000-000000000002'),
  true,
  'a job cannot be reclaimed before its backoff expires'
);

update public.outbox_jobs
set available_at = now() - interval '10 minutes'
where id = '73000000-0000-4000-8000-000000000002';
create temporary table terminal_claim on commit drop as
select * from public.claim_outbox_jobs(
  'worker-terminal', array['send_order_confirmation'], 1, 60
);
select results_eq(
  $$select id, attempt_count, max_attempts from terminal_claim$$,
  $$values ('73000000-0000-4000-8000-000000000002'::uuid, 3, 3)$$,
  'the final allowed attempt can be claimed'
);
create temporary table terminal_failure on commit drop as
select public.fail_outbox_job(
  '73000000-0000-4000-8000-000000000002',
  'worker-terminal', 'EMAIL_PROVIDER_REJECTED'
) as result;
select is(
  (select (result ->> 'will_retry')::boolean from terminal_failure),
  false,
  'a failure at the attempt limit becomes terminal'
);
select is(
  (select status = 'failed' and attempt_count >= max_attempts
   from public.outbox_jobs
   where id = '73000000-0000-4000-8000-000000000002'),
  true,
  'a terminal failure cannot be claimed again'
);

create temporary table expired_claim on commit drop as
select * from public.claim_outbox_jobs(
  'worker-recovery', array['send_order_confirmation'], 1, 60
);
select results_eq(
  $$select id, attempt_count from expired_claim$$,
  $$values ('73000000-0000-4000-8000-000000000003'::uuid, 2)$$,
  'an expired lease below the limit is reclaimed'
);
select is(
  (select last_error_code from public.outbox_jobs
   where id = '73000000-0000-4000-8000-000000000003'),
  'WORKER_LEASE_EXPIRED',
  'reclaim records the expired lease as the previous failure'
);
select results_eq(
  $$select status, locked_by, locked_until, last_error_code
    from public.outbox_jobs
    where id = '73000000-0000-4000-8000-000000000004'$$,
  $$values (
    'failed'::text, null::text, null::timestamptz,
    'WORKER_LEASE_EXPIRED'::text
  )$$,
  'an expired final lease becomes a terminal failure'
);
select is(
  (select status from public.outbox_jobs
   where id = '73000000-0000-4000-8000-000000000005'),
  'pending',
  'a future job remains pending'
);
select is(
  (select status from public.outbox_jobs
   where id = '73000000-0000-4000-8000-000000000006'),
  'pending',
  'claim filters out unrequested job types'
);
select throws_ok(
  $$select public.fail_outbox_job(
    '73000000-0000-4000-8000-000000000003',
    'worker-recovery', 'contains-sensitive-detail'
  )$$,
  'P0001', 'OUTBOX_FAILURE_INVALID',
  'failure accepts only bounded machine-readable error codes'
);
select throws_ok(
  $$select public.fail_outbox_job(
    '73000000-0000-4000-8000-000000000003',
    'worker-other', 'EMAIL_PROVIDER_UNAVAILABLE'
  )$$,
  'P0001', 'OUTBOX_LEASE_LOST',
  'another worker cannot fail the job'
);

select * from finish();
rollback;
