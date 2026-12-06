begin;

create table public.delivery_request_operations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  order_id uuid not null,
  provider text not null check (provider ~ '^[a-z][a-z0-9_]{1,49}$'),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  status text not null check (status in ('reserved', 'succeeded', 'rejected', 'ambiguous')),
  provider_quote_id text check (provider_quote_id is null or char_length(provider_quote_id) between 1 and 255),
  provider_delivery_id text check (provider_delivery_id is null or char_length(provider_delivery_id) between 1 and 255),
  failure_code text check (failure_code is null or failure_code ~ '^[A-Z][A-Z0-9_]{1,99}$'),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id, order_id)
    references public.orders(tenant_id, store_id, id) on delete restrict,
  unique (store_id, idempotency_key),
  unique (provider, provider_delivery_id),
  check (
    (status = 'reserved' and resolved_at is null and provider_delivery_id is null)
    or (status = 'succeeded' and resolved_at is not null and provider_quote_id is not null and provider_delivery_id is not null and failure_code is null)
    or (status in ('rejected', 'ambiguous') and resolved_at is not null and provider_delivery_id is null and failure_code is not null)
  )
);

create unique index delivery_request_operations_one_unresolved_per_order_idx
  on public.delivery_request_operations (order_id)
  where status in ('reserved', 'succeeded', 'ambiguous');

create index delivery_request_operations_reconciliation_idx
  on public.delivery_request_operations (status, updated_at)
  where status in ('reserved', 'ambiguous');

comment on table public.delivery_request_operations is
  'Durable pre-provider reservation. Ambiguous results remain blocked until reconciliation so a retry cannot create a second courier request.';
comment on column public.delivery_request_operations.id is
  'Stable provider external_id. It contains no customer information.';

create trigger delivery_request_operations_set_updated_at
before update on public.delivery_request_operations
for each row execute function app_private.set_updated_at();

alter table public.delivery_request_operations enable row level security;
revoke all on public.delivery_request_operations from public, anon, authenticated, service_role;

create function public.reserve_admin_delivery_request(
  p_store_id uuid,
  p_order_id uuid,
  p_provider text,
  p_idempotency_key text,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant_id uuid;
  v_operation public.delivery_request_operations%rowtype;
  v_existing public.delivery_request_operations%rowtype;
  v_previous_audit_store text := current_setting('app.audit_store_id', true);
  v_previous_actor_user text := current_setting('app.audit_actor_user_id', true);
  v_previous_system_actor text := current_setting('app.audit_system_actor', true);
begin
  perform app_private.assert_state_request_id(p_idempotency_key);
  perform app_private.set_audit_context(p_store_id, p_actor_user_id, null);

  if p_provider is null or p_provider !~ '^[a-z][a-z0-9_]{1,49}$' then
    raise exception using errcode = 'P0001', message = 'DELIVERY_PROVIDER_INVALID';
  end if;

  select orders.tenant_id
  into v_tenant_id
  from public.orders
  where orders.id = p_order_id
    and orders.store_id = p_store_id
    and orders.order_status = 'confirmed'
    and orders.preparation_status = 'ready'
    and exists (
      select 1 from public.payments as payment
      where payment.tenant_id = orders.tenant_id
        and payment.store_id = orders.store_id
        and payment.order_id = orders.id
        and payment.status = 'paid'
    )
  for update;

  if not found then
    if exists (
      select 1 from public.orders
      where orders.id = p_order_id and orders.store_id = p_store_id
    ) then
      raise exception using errcode = 'P0001', message = 'ORDER_DELIVERY_PREREQUISITE_NOT_MET';
    end if;
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;

  select operation.* into v_existing
  from public.delivery_request_operations as operation
  where operation.store_id = p_store_id
    and operation.idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_existing.order_id <> p_order_id or v_existing.provider <> p_provider then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_KEY_REUSED';
    end if;
    perform app_private.restore_audit_context(
      v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
    );
    return jsonb_build_object(
      'operation_id', v_existing.id,
      'status', v_existing.status,
      'should_execute', false
    );
  end if;

  if exists (
    select 1 from public.deliveries
    where deliveries.order_id = p_order_id
  ) or exists (
    select 1 from public.delivery_request_operations as operation
    where operation.order_id = p_order_id
      and operation.status in ('reserved', 'succeeded', 'ambiguous')
  ) then
    raise exception using errcode = 'P0001', message = 'DELIVERY_REQUEST_ALREADY_RESERVED';
  end if;

  insert into public.delivery_request_operations (
    tenant_id, store_id, order_id, provider, idempotency_key, status
  ) values (
    v_tenant_id, p_store_id, p_order_id, p_provider, p_idempotency_key, 'reserved'
  ) returning * into v_operation;

  insert into public.audit_logs (
    tenant_id, store_id, actor_user_id, action, resource_type,
    resource_id, request_id, metadata
  ) values (
    v_tenant_id, p_store_id, p_actor_user_id, 'delivery.request_reserved',
    'delivery_request', v_operation.id::text, p_idempotency_key, '{}'::jsonb
  );

  perform app_private.restore_audit_context(
    v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
  );
  return jsonb_build_object(
    'operation_id', v_operation.id,
    'status', v_operation.status,
    'should_execute', true
  );
end;
$$;

create function public.succeed_admin_delivery_request(
  p_store_id uuid,
  p_operation_id uuid,
  p_provider_quote_id text,
  p_provider_delivery_id text,
  p_delivery_fee integer,
  p_currency text,
  p_estimated_pickup_at timestamptz,
  p_estimated_dropoff_at timestamptz,
  p_request_id text,
  p_actor_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_operation public.delivery_request_operations%rowtype;
  v_order_currency text;
  v_previous_audit_store text := current_setting('app.audit_store_id', true);
  v_previous_actor_user text := current_setting('app.audit_actor_user_id', true);
  v_previous_system_actor text := current_setting('app.audit_system_actor', true);
begin
  perform app_private.assert_state_request_id(p_request_id);
  perform app_private.set_audit_context(p_store_id, p_actor_user_id, null);

  select operation.*
  into v_operation
  from public.delivery_request_operations as operation
  where operation.id = p_operation_id and operation.store_id = p_store_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'DELIVERY_REQUEST_NOT_FOUND';
  end if;
  select orders.currency into v_order_currency
  from public.orders
  where orders.id = v_operation.order_id
    and orders.store_id = v_operation.store_id;
  if v_operation.status = 'succeeded' then
    if v_operation.provider_quote_id is distinct from p_provider_quote_id
      or v_operation.provider_delivery_id is distinct from p_provider_delivery_id
    then
      raise exception using errcode = 'P0001', message = 'DELIVERY_REQUEST_RESULT_MISMATCH';
    end if;
    perform app_private.restore_audit_context(
      v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
    );
    return v_operation.status;
  end if;
  if v_operation.status <> 'reserved' then
    raise exception using errcode = 'P0001', message = 'DELIVERY_REQUEST_NOT_RESOLVABLE';
  end if;
  if p_provider_quote_id is null or char_length(p_provider_quote_id) not between 1 and 255
    or p_provider_delivery_id is null or char_length(p_provider_delivery_id) not between 1 and 255
    or p_delivery_fee is null or p_delivery_fee < 0
    or p_currency is distinct from v_order_currency
    or (p_estimated_pickup_at is not null and p_estimated_dropoff_at is not null
      and p_estimated_dropoff_at < p_estimated_pickup_at)
  then
    raise exception using errcode = 'P0001', message = 'DELIVERY_REQUEST_RESULT_INVALID';
  end if;

  insert into public.deliveries (
    tenant_id, store_id, order_id, provider, provider_quote_id,
    provider_delivery_id, status, delivery_fee, currency,
    estimated_pickup_at, estimated_dropoff_at, last_synced_at
  ) values (
    v_operation.tenant_id, v_operation.store_id, v_operation.order_id,
    v_operation.provider, p_provider_quote_id, p_provider_delivery_id,
    'delivery_requested', p_delivery_fee, p_currency,
    p_estimated_pickup_at, p_estimated_dropoff_at, statement_timestamp()
  );

  update public.delivery_request_operations
  set status = 'succeeded', provider_quote_id = p_provider_quote_id,
      provider_delivery_id = p_provider_delivery_id, resolved_at = statement_timestamp()
  where id = p_operation_id;

  insert into public.audit_logs (
    tenant_id, store_id, actor_user_id, action, resource_type,
    resource_id, request_id, metadata
  ) values (
    v_operation.tenant_id, p_store_id, p_actor_user_id,
    'delivery.request_succeeded', 'delivery_request', p_operation_id::text,
    p_request_id, '{}'::jsonb
  );

  perform app_private.restore_audit_context(
    v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
  );
  return 'succeeded';
end;
$$;

create function public.fail_admin_delivery_request(
  p_store_id uuid,
  p_operation_id uuid,
  p_outcome text,
  p_failure_code text,
  p_request_id text,
  p_actor_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_operation public.delivery_request_operations%rowtype;
  v_previous_audit_store text := current_setting('app.audit_store_id', true);
  v_previous_actor_user text := current_setting('app.audit_actor_user_id', true);
  v_previous_system_actor text := current_setting('app.audit_system_actor', true);
begin
  perform app_private.assert_state_request_id(p_request_id);
  perform app_private.set_audit_context(p_store_id, p_actor_user_id, null);
  if p_outcome is null or p_outcome not in ('rejected', 'ambiguous')
    or p_failure_code is null or p_failure_code !~ '^[A-Z][A-Z0-9_]{1,99}$'
  then
    raise exception using errcode = 'P0001', message = 'DELIVERY_REQUEST_FAILURE_INVALID';
  end if;

  select operation.* into v_operation
  from public.delivery_request_operations as operation
  where operation.id = p_operation_id and operation.store_id = p_store_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'DELIVERY_REQUEST_NOT_FOUND';
  end if;
  if v_operation.status = p_outcome then
    perform app_private.restore_audit_context(
      v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
    );
    return v_operation.status;
  end if;
  if v_operation.status <> 'reserved' then
    raise exception using errcode = 'P0001', message = 'DELIVERY_REQUEST_NOT_RESOLVABLE';
  end if;

  update public.delivery_request_operations
  set status = p_outcome, failure_code = p_failure_code,
      resolved_at = statement_timestamp()
  where id = p_operation_id;

  insert into public.audit_logs (
    tenant_id, store_id, actor_user_id, action, resource_type,
    resource_id, request_id, metadata
  ) values (
    v_operation.tenant_id, p_store_id, p_actor_user_id,
    'delivery.request_' || p_outcome, 'delivery_request', p_operation_id::text,
    p_request_id, '{}'::jsonb
  );

  perform app_private.restore_audit_context(
    v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
  );
  return p_outcome;
end;
$$;

revoke all on function public.reserve_admin_delivery_request(uuid, uuid, text, text, uuid)
  from public, anon, authenticated;
revoke all on function public.succeed_admin_delivery_request(uuid, uuid, text, text, integer, text, timestamptz, timestamptz, text, uuid)
  from public, anon, authenticated;
revoke all on function public.fail_admin_delivery_request(uuid, uuid, text, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.reserve_admin_delivery_request(uuid, uuid, text, text, uuid)
  to service_role;
grant execute on function public.succeed_admin_delivery_request(uuid, uuid, text, text, integer, text, timestamptz, timestamptz, text, uuid)
  to service_role;
grant execute on function public.fail_admin_delivery_request(uuid, uuid, text, text, text, uuid)
  to service_role;

commit;
