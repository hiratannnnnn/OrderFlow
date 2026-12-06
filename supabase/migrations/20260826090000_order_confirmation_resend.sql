begin;

create unique index outbox_order_confirmation_resend_request_idx
  on public.outbox_jobs (
    store_id,
    (payload ->> 'resendRequestId')
  )
  where job_type = 'send_order_confirmation'
    and payload ? 'resendRequestId';

create unique index outbox_one_active_order_confirmation_idx
  on public.outbox_jobs ((payload ->> 'orderId'))
  where job_type = 'send_order_confirmation'
    and status in ('pending', 'processing', 'failed')
    and attempt_count < max_attempts;

create function public.enqueue_order_confirmation_resend(
  p_store_id uuid,
  p_order_id uuid,
  p_actor_user_id uuid,
  p_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.outbox_jobs%rowtype;
  v_order public.orders%rowtype;
begin
  if p_store_id is null or p_order_id is null or p_actor_user_id is null then
    raise exception using errcode = 'P0001', message = 'RESEND_REQUEST_INVALID';
  end if;
  perform app_private.assert_state_request_id(p_request_id);

  if not exists (
    select 1
    from public.admin_memberships as membership
    where membership.store_id = p_store_id
      and membership.user_id = p_actor_user_id
      and membership.is_active
  ) then
    raise exception using errcode = 'P0001', message = 'RESEND_ACTOR_NOT_AUTHORIZED';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_store_id::text || ':' || p_request_id, 0)
  );

  select job.* into v_job
  from public.outbox_jobs as job
  where job.store_id = p_store_id
    and job.job_type = 'send_order_confirmation'
    and job.payload ->> 'resendRequestId' = p_request_id;

  if found then
    if v_job.payload ->> 'orderId' <> p_order_id::text then
      raise exception using errcode = 'P0001', message = 'RESEND_REQUEST_REUSED';
    end if;
    return jsonb_build_object(
      'access_grant_id', v_job.payload ->> 'accessGrantId',
      'created', false,
      'job_id', v_job.id
    );
  end if;

  select orders.* into v_order
  from public.orders
  where orders.store_id = p_store_id
    and orders.id = p_order_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  if v_order.order_status not in ('confirmed', 'completed') then
    raise exception using
      errcode = 'P0001', message = 'ORDER_CONFIRMATION_RESEND_NOT_ALLOWED';
  end if;

  if exists (
    select 1
    from public.outbox_jobs as job
    where job.job_type = 'send_order_confirmation'
      and job.payload ->> 'orderId' = p_order_id::text
      and job.status in ('pending', 'processing', 'failed')
      and job.attempt_count < job.max_attempts
  ) then
    raise exception using
      errcode = 'P0001', message = 'ORDER_CONFIRMATION_RESEND_IN_PROGRESS';
  end if;

  insert into public.outbox_jobs (
    tenant_id, store_id, job_type, payload
  ) values (
    v_order.tenant_id,
    v_order.store_id,
    'send_order_confirmation',
    jsonb_build_object(
      'orderId', v_order.id,
      'resendRequestId', p_request_id
    )
  ) returning * into v_job;

  insert into public.audit_logs (
    tenant_id, store_id, actor_user_id, action, resource_type,
    resource_id, request_id, metadata
  ) values (
    v_order.tenant_id,
    v_order.store_id,
    p_actor_user_id,
    'order.confirmation_resend_requested',
    'order',
    v_order.id::text,
    p_request_id,
    '{}'::jsonb
  );

  return jsonb_build_object(
    'access_grant_id', v_job.payload ->> 'accessGrantId',
    'created', true,
    'job_id', v_job.id
  );
end;
$$;

comment on function public.enqueue_order_confirmation_resend(uuid, uuid, uuid, text) is
  'Idempotently enqueues one audited confirmation resend for an authorized store actor.';

revoke all on function public.enqueue_order_confirmation_resend(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.enqueue_order_confirmation_resend(uuid, uuid, uuid, text)
  to service_role;

commit;
