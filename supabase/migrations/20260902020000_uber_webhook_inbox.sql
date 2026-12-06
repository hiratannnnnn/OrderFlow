begin;

create table public.uber_delivery_webhook_events (
  webhook_event_id uuid primary key references public.webhook_events(id) on delete restrict,
  external_id uuid not null,
  provider_delivery_id text not null check (char_length(provider_delivery_id) between 1 and 255),
  provider_status text not null check (provider_status in ('SCHEDULED', 'EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP', 'EN_ROUTE_TO_DROPOFF', 'ARRIVED_AT_DROPOFF', 'COMPLETED', 'FAILED')),
  is_returning boolean not null,
  created_at timestamptz not null default now()
);

alter table public.uber_delivery_webhook_events enable row level security;
revoke all on public.uber_delivery_webhook_events from public, anon, authenticated, service_role;

create function public.receive_uber_delivery_event(
  p_event_id text,
  p_event_type text,
  p_occurred_at timestamptz,
  p_payload_hash text,
  p_external_id uuid,
  p_provider_delivery_id text,
  p_provider_status text,
  p_is_returning boolean,
  p_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_existing public.webhook_events%rowtype;
  v_detail public.uber_delivery_webhook_events%rowtype;
  v_is_retry boolean := false;
begin
  perform app_private.assert_state_request_id(p_request_id);
  if p_event_id is null or p_event_id !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    or p_event_type is distinct from 'dapi.status_changed'
    or p_occurred_at is null
    or p_payload_hash is null or p_payload_hash !~ '^[A-Za-z0-9_-]{43}$'
    or p_external_id is null
    or p_provider_delivery_id is null or char_length(p_provider_delivery_id) not between 1 and 255
    or p_provider_status is null or p_provider_status not in ('SCHEDULED', 'EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP', 'EN_ROUTE_TO_DROPOFF', 'ARRIVED_AT_DROPOFF', 'COMPLETED', 'FAILED')
    or p_is_returning is null
  then
    raise exception using errcode = 'P0001', message = 'UBER_WEBHOOK_INPUT_INVALID';
  end if;

  insert into public.webhook_events (
    provider, provider_event_id, event_type, provider_occurred_at,
    payload_hash, status, attempt_count
  ) values (
    'uber_direct', p_event_id, p_event_type, p_occurred_at,
    p_payload_hash, 'received', 1
  )
  on conflict (provider, provider_event_id) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select event.* into v_existing
    from public.webhook_events as event
    where event.provider = 'uber_direct' and event.provider_event_id = p_event_id
    for update;
    select detail.* into v_detail
    from public.uber_delivery_webhook_events as detail
    where detail.webhook_event_id = v_existing.id;

    if v_existing.payload_hash is distinct from p_payload_hash
      or v_existing.event_type is distinct from p_event_type
      or v_existing.provider_occurred_at is distinct from p_occurred_at
      or v_detail.external_id is distinct from p_external_id
      or v_detail.provider_delivery_id is distinct from p_provider_delivery_id
      or v_detail.provider_status is distinct from p_provider_status
      or v_detail.is_returning is distinct from p_is_returning
    then
      return jsonb_build_object('decision', 'failed', 'error_code', 'WEBHOOK_EVENT_PAYLOAD_MISMATCH');
    end if;

    update public.webhook_events
    set attempt_count = attempt_count + 1
    where id = v_existing.id;

    if v_existing.status <> 'failed'
      or v_existing.last_error_code is distinct from 'UBER_DELIVERY_MISMATCH'
    then
      return jsonb_build_object('decision', 'duplicate');
    end if;

    v_event_id := v_existing.id;
    v_is_retry := true;
  end if;

  if not v_is_retry then
    insert into public.uber_delivery_webhook_events (
      webhook_event_id, external_id, provider_delivery_id, provider_status, is_returning
    ) values (
      v_event_id, p_external_id, p_provider_delivery_id, p_provider_status, p_is_returning
    );
  end if;

  if not exists (
    select 1
    from public.delivery_request_operations as operation
    join public.deliveries as delivery
      on delivery.order_id = operation.order_id
      and delivery.store_id = operation.store_id
      and delivery.provider = operation.provider
      and delivery.provider_delivery_id = operation.provider_delivery_id
    where operation.id = p_external_id
      and operation.provider = 'uber_direct'
      and operation.status = 'succeeded'
      and operation.provider_delivery_id = p_provider_delivery_id
  ) then
    update public.webhook_events
    set status = 'failed', last_error_code = 'UBER_DELIVERY_MISMATCH'
    where id = v_event_id;
    return jsonb_build_object('decision', 'failed', 'error_code', 'UBER_DELIVERY_MISMATCH');
  end if;

  update public.webhook_events
  set status = 'received', last_error_code = null
  where id = v_event_id;

  return jsonb_build_object('decision', 'received');
end;
$$;

revoke all on function public.receive_uber_delivery_event(text, text, timestamptz, text, uuid, text, text, boolean, text)
  from public, anon, authenticated;
grant execute on function public.receive_uber_delivery_event(text, text, timestamptz, text, uuid, text, text, boolean, text)
  to service_role;

commit;
