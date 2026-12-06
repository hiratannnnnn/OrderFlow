begin;

drop index public.outbox_jobs_claim_idx;
create index outbox_jobs_claim_idx
  on public.outbox_jobs (available_at, created_at, id)
  where status in ('pending', 'failed');
create index outbox_jobs_expired_lease_idx
  on public.outbox_jobs (locked_until, created_at, id)
  where status = 'processing';

create function public.claim_outbox_jobs(
  p_worker_id text,
  p_job_types text[],
  p_limit integer,
  p_lease_seconds integer
)
returns table (
  id uuid,
  tenant_id uuid,
  store_id uuid,
  job_type text,
  payload jsonb,
  attempt_count integer,
  max_attempts integer,
  locked_until timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := transaction_timestamp();
begin
  if p_worker_id is null
    or p_worker_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    or p_job_types is null
    or cardinality(p_job_types) not between 1 and 20
    or exists (
      select 1 from unnest(p_job_types) as requested(job_type)
      where requested.job_type is null
        or requested.job_type !~ '^[a-z][a-z0-9_]{1,99}$'
    )
    or p_limit is null
    or p_limit not between 1 and 100
    or p_lease_seconds is null
    or p_lease_seconds not between 15 and 900
  then
    raise exception using errcode = 'P0001', message = 'OUTBOX_CLAIM_INVALID';
  end if;

  with exhausted as (
    select job.id
    from public.outbox_jobs as job
    where job.job_type = any(p_job_types)
      and job.status = 'processing'
      and job.locked_until <= v_now
      and job.attempt_count >= job.max_attempts
    for update skip locked
  )
  update public.outbox_jobs as job
  set status = 'failed',
      locked_by = null,
      locked_until = null,
      last_error_code = 'WORKER_LEASE_EXPIRED',
      available_at = v_now
  from exhausted
  where job.id = exhausted.id;

  return query
  with candidates as (
    select job.id
    from public.outbox_jobs as job
    where job.job_type = any(p_job_types)
      and job.attempt_count < job.max_attempts
      and (
        (job.status in ('pending', 'failed') and job.available_at <= v_now)
        or (job.status = 'processing' and job.locked_until <= v_now)
      )
    order by job.available_at, job.created_at, job.id
    for update skip locked
    limit p_limit
  ), claimed as (
    update public.outbox_jobs as job
    set status = 'processing',
        attempt_count = job.attempt_count + 1,
        locked_by = p_worker_id,
        locked_until = v_now + make_interval(secs => p_lease_seconds),
        last_error_code = case
          when job.status = 'processing' then 'WORKER_LEASE_EXPIRED'
          else job.last_error_code
        end
    from candidates
    where job.id = candidates.id
    returning job.*
  )
  select
    claimed.id,
    claimed.tenant_id,
    claimed.store_id,
    claimed.job_type,
    claimed.payload,
    claimed.attempt_count,
    claimed.max_attempts,
    claimed.locked_until
  from claimed
  order by claimed.available_at, claimed.created_at, claimed.id;
end;
$$;

comment on function public.claim_outbox_jobs(text, text[], integer, integer) is
  'Atomically claims due outbox jobs with SKIP LOCKED and reclaims expired leases.';

create function public.renew_outbox_job_lease(
  p_job_id uuid,
  p_worker_id text,
  p_lease_seconds integer
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := transaction_timestamp();
  v_locked_until timestamptz;
begin
  if p_job_id is null
    or p_worker_id is null
    or p_worker_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    or p_lease_seconds is null
    or p_lease_seconds not between 15 and 900
  then
    raise exception using errcode = 'P0001', message = 'OUTBOX_LEASE_INVALID';
  end if;

  update public.outbox_jobs as job
  set locked_until = v_now + make_interval(secs => p_lease_seconds)
  where job.id = p_job_id
    and job.status = 'processing'
    and job.locked_by = p_worker_id
    and job.locked_until > v_now
  returning job.locked_until into v_locked_until;

  if not found then
    raise exception using errcode = 'P0001', message = 'OUTBOX_LEASE_LOST';
  end if;
  return v_locked_until;
end;
$$;

create function public.complete_outbox_job(
  p_job_id uuid,
  p_worker_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := transaction_timestamp();
begin
  if p_job_id is null
    or p_worker_id is null
    or p_worker_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
  then
    raise exception using errcode = 'P0001', message = 'OUTBOX_LEASE_INVALID';
  end if;

  update public.outbox_jobs as job
  set status = 'completed',
      locked_by = null,
      locked_until = null,
      last_error_code = null,
      completed_at = v_now
  where job.id = p_job_id
    and job.status = 'processing'
    and job.locked_by = p_worker_id
    and job.locked_until > v_now;

  if found then
    return true;
  end if;
  if exists (
    select 1 from public.outbox_jobs as job
    where job.id = p_job_id and job.status = 'completed'
  ) then
    return true;
  end if;
  raise exception using errcode = 'P0001', message = 'OUTBOX_LEASE_LOST';
end;
$$;

create function public.fail_outbox_job(
  p_job_id uuid,
  p_worker_id text,
  p_error_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := transaction_timestamp();
  v_job public.outbox_jobs%rowtype;
  v_retry_delay_seconds integer;
begin
  if p_job_id is null
    or p_worker_id is null
    or p_worker_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    or p_error_code is null
    or p_error_code !~ '^[A-Z][A-Z0-9_]{1,99}$'
  then
    raise exception using errcode = 'P0001', message = 'OUTBOX_FAILURE_INVALID';
  end if;

  select job.* into v_job
  from public.outbox_jobs as job
  where job.id = p_job_id
    and job.status = 'processing'
    and job.locked_by = p_worker_id
    and job.locked_until > v_now
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'OUTBOX_LEASE_LOST';
  end if;

  v_retry_delay_seconds := least(
    3600,
    30 * power(
      2,
      least(greatest(v_job.attempt_count - 1, 0), 7)
    )::integer
  );
  update public.outbox_jobs as job
  set status = 'failed',
      locked_by = null,
      locked_until = null,
      last_error_code = p_error_code,
      available_at = case
        when v_job.attempt_count < v_job.max_attempts
          then v_now + make_interval(secs => v_retry_delay_seconds)
        else v_now
      end
  where job.id = v_job.id
  returning job.* into v_job;

  return jsonb_build_object(
    'attempt_count', v_job.attempt_count,
    'available_at', v_job.available_at,
    'will_retry', v_job.attempt_count < v_job.max_attempts
  );
end;
$$;

revoke all on function public.claim_outbox_jobs(text, text[], integer, integer)
  from public, anon, authenticated;
revoke all on function public.renew_outbox_job_lease(uuid, text, integer)
  from public, anon, authenticated;
revoke all on function public.complete_outbox_job(uuid, text)
  from public, anon, authenticated;
revoke all on function public.fail_outbox_job(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.claim_outbox_jobs(text, text[], integer, integer)
  to service_role;
grant execute on function public.renew_outbox_job_lease(uuid, text, integer)
  to service_role;
grant execute on function public.complete_outbox_job(uuid, text)
  to service_role;
grant execute on function public.fail_outbox_job(uuid, text, text)
  to service_role;

commit;
