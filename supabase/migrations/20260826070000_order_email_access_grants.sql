begin;

create function app_private.attach_order_confirmation_access_grant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_access_grant_id text;
begin
  if new.job_type <> 'send_order_confirmation' then
    return new;
  end if;

  if not (new.payload ? 'orderId') then
    raise exception using errcode = 'P0001', message = 'OUTBOX_PAYLOAD_INVALID';
  end if;

  v_access_grant_id := new.payload ->> 'accessGrantId';
  if v_access_grant_id is null then
    new.payload := new.payload || jsonb_build_object(
      'accessGrantId', gen_random_uuid()
    );
  elsif v_access_grant_id !~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then
    raise exception using errcode = 'P0001', message = 'OUTBOX_PAYLOAD_INVALID';
  end if;

  return new;
end;
$$;

revoke all on function app_private.attach_order_confirmation_access_grant()
  from public;

update public.outbox_jobs
set payload = payload || jsonb_build_object('accessGrantId', gen_random_uuid())
where job_type = 'send_order_confirmation'
  and not (payload ? 'accessGrantId');

create unique index outbox_order_confirmation_access_grant_idx
  on public.outbox_jobs ((payload ->> 'accessGrantId'))
  where job_type = 'send_order_confirmation';

create trigger outbox_attach_order_confirmation_access_grant
before insert on public.outbox_jobs
for each row execute function app_private.attach_order_confirmation_access_grant();

create function public.issue_order_email_access_grant(
  p_order_id uuid,
  p_access_grant_id uuid,
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := transaction_timestamp();
  v_order public.orders%rowtype;
  v_token public.order_access_tokens%rowtype;
  v_expires_at timestamptz;
begin
  if p_access_grant_id is null
    or p_token_hash is null
    or char_length(p_token_hash) <> 43
  then
    raise exception using errcode = 'P0001', message = 'ACCESS_GRANT_INVALID';
  end if;

  if not exists (
    select 1
    from public.outbox_jobs as job
    where job.job_type = 'send_order_confirmation'
      and job.payload ->> 'orderId' = p_order_id::text
      and job.payload ->> 'accessGrantId' = p_access_grant_id::text
  ) then
    raise exception using errcode = 'P0001', message = 'ACCESS_GRANT_INVALID';
  end if;

  select orders.*
  into v_order
  from public.orders
  where orders.id = p_order_id
    and orders.order_status in ('confirmed', 'completed')
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;

  select token.*
  into v_token
  from public.order_access_tokens as token
  where token.id = p_access_grant_id;

  if found then
    if v_token.order_id <> v_order.id
      or v_token.purpose <> 'email_link'
      or v_token.token_hash <> p_token_hash
    then
      raise exception using errcode = 'P0001', message = 'ACCESS_GRANT_CONFLICT';
    end if;
    if v_token.revoked_at is not null then
      raise exception using errcode = 'P0001', message = 'ACCESS_GRANT_REVOKED';
    end if;
    v_expires_at := v_token.expires_at;
  else
    v_expires_at := greatest(
      v_now + interval '7 days',
      v_order.requested_delivery_at + interval '7 days'
    );
    insert into public.order_access_tokens (
      id, tenant_id, store_id, order_id, token_hash, purpose, expires_at
    ) values (
      p_access_grant_id, v_order.tenant_id, v_order.store_id, v_order.id,
      p_token_hash, 'email_link', v_expires_at
    );
  end if;

  return jsonb_build_object(
    'access_grant_id', p_access_grant_id,
    'customer_email', v_order.customer_email,
    'expires_at', v_expires_at,
    'public_reference', v_order.public_reference
  );
end;
$$;

comment on function public.issue_order_email_access_grant(uuid, uuid, text) is
  'Idempotently stores an email access token hash and returns in-memory delivery context.';

revoke all on function public.issue_order_email_access_grant(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.issue_order_email_access_grant(uuid, uuid, text)
  to service_role;

create function public.activate_order_email_access_grant(
  p_access_grant_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token public.order_access_tokens%rowtype;
begin
  select token.*
  into v_token
  from public.order_access_tokens as token
  where token.id = p_access_grant_id
    and token.purpose = 'email_link'
    and token.revoked_at is null
    and token.expires_at > statement_timestamp()
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ACCESS_GRANT_INVALID';
  end if;

  update public.order_access_tokens as token
  set revoked_at = transaction_timestamp()
  where token.tenant_id = v_token.tenant_id
    and token.store_id = v_token.store_id
    and token.order_id = v_token.order_id
    and token.purpose = 'email_link'
    and token.id <> v_token.id
    and token.revoked_at is null;

  return true;
end;
$$;

comment on function public.activate_order_email_access_grant(uuid) is
  'After successful email delivery, revokes older email links without touching checkout sessions.';

revoke all on function public.activate_order_email_access_grant(uuid)
  from public, anon, authenticated;
grant execute on function public.activate_order_email_access_grant(uuid)
  to service_role;

commit;
