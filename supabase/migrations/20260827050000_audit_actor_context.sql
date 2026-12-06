begin;

alter table public.audit_logs
  drop constraint audit_logs_actor_user_id_fkey;

comment on column public.audit_logs.actor_user_id is
  'Verified user UUID retained as historical audit identity even if the Auth user is later deleted.';

revoke insert, update, delete, truncate, references, trigger
  on public.audit_logs from service_role;

alter table public.audit_logs add column system_actor text;

alter table public.audit_logs disable trigger audit_logs_reject_update;
update public.audit_logs
set system_actor = 'system:legacy_database'
where actor_user_id is null;
alter table public.audit_logs enable trigger audit_logs_reject_update;

alter table public.audit_logs
  add column actor_kind text generated always as (
    case
      when actor_user_id is not null then 'user'
      else split_part(system_actor, ':', 1)
    end
  ) stored,
  add constraint audit_logs_actor_identity_check check (
    (actor_user_id is not null and system_actor is null)
    or (actor_user_id is null and system_actor is not null)
  ),
  add constraint audit_logs_system_actor_check check (
    system_actor is null
    or system_actor ~ '^(webhook|cron|system):[a-z][a-z0-9_]{1,49}$'
  );

comment on column public.audit_logs.actor_kind is
  'Generated actor class: user, webhook, cron, or system.';
comment on column public.audit_logs.system_actor is
  'Required namespaced subsystem identity when actor_user_id is null.';

create function app_private.audit_metadata_is_allowlisted(
  p_action text,
  p_metadata jsonb
)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  if jsonb_typeof(p_metadata) <> 'object' or pg_column_size(p_metadata) > 1024 then
    return false;
  end if;

  if p_action in (
    'order.preparation_changed',
    'order.status_changed',
    'payment.status_changed',
    'delivery.status_changed'
  ) then
    return (select count(*) from jsonb_object_keys(p_metadata)) = 2
      and p_metadata ? 'from'
      and p_metadata ? 'to'
      and jsonb_typeof(p_metadata -> 'from') = 'string'
      and jsonb_typeof(p_metadata -> 'to') = 'string';
  end if;

  return p_metadata = '{}'::jsonb;
end;
$$;
revoke all on function app_private.audit_metadata_is_allowlisted(text, jsonb)
  from public;

alter table public.audit_logs
  add constraint audit_logs_metadata_allowlist_check
  check (app_private.audit_metadata_is_allowlisted(action, metadata));

create function app_private.set_audit_context(
  p_store_id uuid,
  p_actor_user_id uuid,
  p_system_actor text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_store_id is null then
    raise exception using errcode = 'P0001', message = 'AUDIT_CONTEXT_INVALID';
  end if;

  if p_actor_user_id is not null and p_system_actor is null then
    if not exists (
      select 1
      from public.admin_memberships as membership
      where membership.store_id = p_store_id
        and membership.user_id = p_actor_user_id
        and membership.is_active
    ) then
      raise exception using errcode = 'P0001', message = 'ADMIN_ACTOR_FORBIDDEN';
    end if;
  elsif p_actor_user_id is null
    and p_system_actor ~ '^(webhook|cron|system):[a-z][a-z0-9_]{1,49}$'
  then
    null;
  else
    raise exception using errcode = 'P0001', message = 'AUDIT_CONTEXT_INVALID';
  end if;

  perform set_config('app.audit_store_id', p_store_id::text, true);
  perform set_config(
    'app.audit_actor_user_id', coalesce(p_actor_user_id::text, ''), true
  );
  perform set_config('app.audit_system_actor', coalesce(p_system_actor, ''), true);
end;
$$;
revoke all on function app_private.set_audit_context(uuid, uuid, text)
  from public;

create function app_private.restore_audit_context(
  p_store_id text,
  p_actor_user_id text,
  p_system_actor text
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform set_config('app.audit_store_id', coalesce(p_store_id, ''), true);
  perform set_config(
    'app.audit_actor_user_id', coalesce(p_actor_user_id, ''), true
  );
  perform set_config('app.audit_system_actor', coalesce(p_system_actor, ''), true);
end;
$$;
revoke all on function app_private.restore_audit_context(text, text, text)
  from public;

create function app_private.current_audit_actor(p_store_id uuid)
returns table(actor_user_id uuid, system_actor text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_store_id text := current_setting('app.audit_store_id', true);
  v_actor_user_id text := current_setting('app.audit_actor_user_id', true);
  v_system_actor text := current_setting('app.audit_system_actor', true);
begin
  if v_store_id is null or v_store_id = '' or v_store_id::uuid <> p_store_id then
    raise exception using errcode = 'P0001', message = 'AUDIT_CONTEXT_REQUIRED';
  end if;

  if v_actor_user_id is not null and v_actor_user_id <> ''
    and coalesce(v_system_actor, '') = ''
  then
    if not exists (
      select 1
      from public.admin_memberships as membership
      where membership.store_id = p_store_id
        and membership.user_id = v_actor_user_id::uuid
        and membership.is_active
    ) then
      raise exception using errcode = 'P0001', message = 'ADMIN_ACTOR_FORBIDDEN';
    end if;
    return query select v_actor_user_id::uuid, null::text;
    return;
  end if;

  if coalesce(v_actor_user_id, '') = ''
    and v_system_actor ~ '^(webhook|cron|system):[a-z][a-z0-9_]{1,49}$'
  then
    return query select null::uuid, v_system_actor;
    return;
  end if;

  raise exception using errcode = 'P0001', message = 'AUDIT_CONTEXT_REQUIRED';
end;
$$;
revoke all on function app_private.current_audit_actor(uuid) from public;

create or replace function app_private.audit_state_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_id text := app_private.current_state_request_id();
  v_actor_user_id uuid;
  v_system_actor text;
begin
  select actor.actor_user_id, actor.system_actor
  into v_actor_user_id, v_system_actor
  from app_private.current_audit_actor(new.store_id) as actor;

  if tg_table_name = 'orders' then
    if old.preparation_status is distinct from new.preparation_status then
      insert into public.audit_logs (
        tenant_id, store_id, actor_user_id, system_actor, action,
        resource_type, resource_id, request_id, metadata
      ) values (
        new.tenant_id, new.store_id, v_actor_user_id, v_system_actor,
        'order.preparation_changed', 'order', new.id::text, v_request_id,
        jsonb_build_object('from', old.preparation_status, 'to', new.preparation_status)
      );
    end if;

    if old.order_status is distinct from new.order_status then
      insert into public.audit_logs (
        tenant_id, store_id, actor_user_id, system_actor, action,
        resource_type, resource_id, request_id, metadata
      ) values (
        new.tenant_id, new.store_id, v_actor_user_id, v_system_actor,
        'order.status_changed', 'order', new.id::text, v_request_id,
        jsonb_build_object('from', old.order_status, 'to', new.order_status)
      );

      if new.order_status = 'confirmed' then
        insert into public.outbox_jobs (tenant_id, store_id, job_type, payload)
        values (
          new.tenant_id, new.store_id, 'send_order_confirmation',
          jsonb_build_object('orderId', new.id)
        );
      end if;
    end if;
    return new;
  end if;

  if tg_table_name = 'payments' and old.status is distinct from new.status then
    insert into public.audit_logs (
      tenant_id, store_id, actor_user_id, system_actor, action,
      resource_type, resource_id, request_id, metadata
    ) values (
      new.tenant_id, new.store_id, v_actor_user_id, v_system_actor,
      'payment.status_changed', 'payment', new.id::text, v_request_id,
      jsonb_build_object('from', old.status, 'to', new.status)
    );
    return new;
  end if;

  if tg_table_name = 'deliveries' and old.status is distinct from new.status then
    insert into public.audit_logs (
      tenant_id, store_id, actor_user_id, system_actor, action,
      resource_type, resource_id, request_id, metadata
    ) values (
      new.tenant_id, new.store_id, v_actor_user_id, v_system_actor,
      'delivery.status_changed', 'delivery', new.id::text, v_request_id,
      jsonb_build_object('from', old.status, 'to', new.status)
    );
  end if;

  return new;
end;
$$;

create trigger deliveries_audit_state_change
after update of status on public.deliveries
for each row execute function app_private.audit_state_change();

drop function public.transition_order_preparation(uuid, uuid, text, text);
create function public.transition_order_preparation(
  p_store_id uuid,
  p_order_id uuid,
  p_target_status text,
  p_request_id text,
  p_actor_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_status text;
  v_order_status text;
  v_payment_is_paid boolean;
  v_previous_request_id text := current_setting('app.state_request_id', true);
  v_previous_audit_store text := current_setting('app.audit_store_id', true);
  v_previous_actor_user text := current_setting('app.audit_actor_user_id', true);
  v_previous_system_actor text := current_setting('app.audit_system_actor', true);
begin
  perform app_private.assert_state_request_id(p_request_id);
  perform app_private.set_audit_context(p_store_id, p_actor_user_id, null);

  select orders.preparation_status, orders.order_status, exists (
    select 1 from public.payments as payment
    where payment.tenant_id = orders.tenant_id
      and payment.store_id = orders.store_id
      and payment.order_id = orders.id
      and payment.status = 'paid'
  )
  into v_current_status, v_order_status, v_payment_is_paid
  from public.orders
  where orders.id = p_order_id and orders.store_id = p_store_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  if v_current_status = p_target_status then
    perform app_private.restore_audit_context(
      v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
    );
    return v_current_status;
  end if;
  if v_order_status <> 'confirmed' or not v_payment_is_paid then
    raise exception using
      errcode = 'P0001', message = 'ORDER_PREPARATION_PREREQUISITE_NOT_MET';
  end if;

  perform set_config('app.state_request_id', p_request_id, true);
  update public.orders set preparation_status = p_target_status
  where orders.id = p_order_id and orders.store_id = p_store_id
  returning preparation_status into v_current_status;
  perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);
  perform app_private.restore_audit_context(
    v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
  );
  return v_current_status;
end;
$$;

drop function public.record_payment_outcome(uuid, uuid, text, text, text);
create function public.record_payment_outcome(
  p_store_id uuid,
  p_payment_id uuid,
  p_outcome text,
  p_provider_event_id text,
  p_request_id text,
  p_system_actor text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_status text;
  v_previous_request_id text := current_setting('app.state_request_id', true);
  v_previous_audit_store text := current_setting('app.audit_store_id', true);
  v_previous_actor_user text := current_setting('app.audit_actor_user_id', true);
  v_previous_system_actor text := current_setting('app.audit_system_actor', true);
begin
  perform app_private.assert_state_request_id(p_request_id);
  perform app_private.set_audit_context(p_store_id, null, p_system_actor);
  if p_outcome is null or p_outcome not in ('paid', 'failed') then
    raise exception using errcode = 'P0001', message = 'INVALID_PAYMENT_OUTCOME';
  end if;
  if p_provider_event_id is null or char_length(p_provider_event_id) not between 1 and 255 then
    raise exception using errcode = 'P0001', message = 'PROVIDER_EVENT_ID_INVALID';
  end if;

  select payments.status into v_current_status
  from public.payments
  where payments.id = p_payment_id and payments.store_id = p_store_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'PAYMENT_NOT_FOUND';
  end if;

  perform set_config('app.state_request_id', p_request_id, true);
  if v_current_status = p_outcome then
    update public.payments set last_provider_event_id = p_provider_event_id
    where payments.id = p_payment_id and payments.store_id = p_store_id;
  else
    update public.payments
    set status = p_outcome, last_provider_event_id = p_provider_event_id
    where payments.id = p_payment_id and payments.store_id = p_store_id
    returning status into v_current_status;
  end if;
  perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);
  perform app_private.restore_audit_context(
    v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
  );
  return v_current_status;
end;
$$;

drop function public.confirm_order(uuid, uuid, text);
create function public.confirm_order(
  p_store_id uuid,
  p_order_id uuid,
  p_request_id text,
  p_system_actor text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_status text;
  v_previous_request_id text := current_setting('app.state_request_id', true);
  v_previous_audit_store text := current_setting('app.audit_store_id', true);
  v_previous_actor_user text := current_setting('app.audit_actor_user_id', true);
  v_previous_system_actor text := current_setting('app.audit_system_actor', true);
begin
  perform app_private.assert_state_request_id(p_request_id);
  perform app_private.set_audit_context(p_store_id, null, p_system_actor);
  select orders.order_status into v_current_status
  from public.orders
  where orders.id = p_order_id and orders.store_id = p_store_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  if v_current_status in ('confirmed', 'completed') then
    perform app_private.restore_audit_context(
      v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
    );
    return v_current_status;
  end if;
  if v_current_status <> 'pending_payment' then
    raise exception using errcode = 'P0001', message = 'INVALID_ORDER_TRANSITION';
  end if;

  perform set_config('app.state_request_id', p_request_id, true);
  update public.orders set order_status = 'confirmed'
  where orders.id = p_order_id and orders.store_id = p_store_id
  returning order_status into v_current_status;
  perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);
  perform app_private.restore_audit_context(
    v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
  );
  return v_current_status;
end;
$$;

drop function public.complete_order(uuid, uuid, text);
create function public.complete_order(
  p_store_id uuid,
  p_order_id uuid,
  p_request_id text,
  p_system_actor text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_status text;
  v_previous_request_id text := current_setting('app.state_request_id', true);
  v_previous_audit_store text := current_setting('app.audit_store_id', true);
  v_previous_actor_user text := current_setting('app.audit_actor_user_id', true);
  v_previous_system_actor text := current_setting('app.audit_system_actor', true);
begin
  perform app_private.assert_state_request_id(p_request_id);
  perform app_private.set_audit_context(p_store_id, null, p_system_actor);
  select orders.order_status into v_current_status
  from public.orders
  where orders.id = p_order_id and orders.store_id = p_store_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  if v_current_status = 'completed' then
    perform app_private.restore_audit_context(
      v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
    );
    return v_current_status;
  end if;
  if v_current_status <> 'confirmed' then
    raise exception using errcode = 'P0001', message = 'INVALID_ORDER_TRANSITION';
  end if;

  perform set_config('app.state_request_id', p_request_id, true);
  update public.orders set order_status = 'completed'
  where orders.id = p_order_id and orders.store_id = p_store_id
  returning order_status into v_current_status;
  perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);
  perform app_private.restore_audit_context(
    v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
  );
  return v_current_status;
end;
$$;

comment on function public.transition_order_preparation(uuid, uuid, text, text, uuid) is
  'Advances preparation for a confirmed paid order after rechecking the human actor membership.';
comment on function public.record_payment_outcome(uuid, uuid, text, text, text, text) is
  'Records a verified payment outcome with an explicit non-human audit actor.';
comment on function public.confirm_order(uuid, uuid, text, text) is
  'Confirms a paid order with an explicit non-human audit actor.';
comment on function public.complete_order(uuid, uuid, text, text) is
  'Completes an eligible order with an explicit non-human audit actor.';

revoke all on function public.transition_order_preparation(uuid, uuid, text, text, uuid)
  from public, anon, authenticated;
revoke all on function public.record_payment_outcome(uuid, uuid, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.confirm_order(uuid, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.complete_order(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.transition_order_preparation(uuid, uuid, text, text, uuid)
  to service_role;
grant execute on function public.record_payment_outcome(uuid, uuid, text, text, text, text)
  to service_role;
grant execute on function public.confirm_order(uuid, uuid, text, text)
  to service_role;
grant execute on function public.complete_order(uuid, uuid, text, text)
  to service_role;

create or replace function public.complete_fake_payment(
  p_public_reference text,
  p_token_hash text,
  p_provider_checkout_id text,
  p_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_store_id uuid;
  v_payment_id uuid;
  v_payment_status text;
  v_order_status text;
begin
  perform app_private.assert_state_request_id(p_request_id);
  if p_provider_checkout_id is null or p_provider_checkout_id !~ '^cs_fake_[0-9a-f]{32}$' then
    raise exception using errcode = 'P0001', message = 'ORDER_ACCESS_DENIED';
  end if;

  select orders.id, orders.store_id, payment.id, payment.status, orders.order_status
  into v_order_id, v_store_id, v_payment_id, v_payment_status, v_order_status
  from public.orders as orders
  join public.order_access_tokens as token
    on token.tenant_id = orders.tenant_id and token.store_id = orders.store_id
    and token.order_id = orders.id
  join public.payments as payment
    on payment.tenant_id = orders.tenant_id and payment.store_id = orders.store_id
    and payment.order_id = orders.id
  where orders.public_reference = p_public_reference
    and token.token_hash = p_token_hash
    and token.revoked_at is null and token.expires_at > statement_timestamp()
    and payment.provider = 'fake_payment'
    and payment.provider_checkout_id = p_provider_checkout_id
  order by payment.created_at desc, payment.id desc
  limit 1 for update of orders, payment;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_ACCESS_DENIED';
  end if;
  if v_payment_status = 'paid' and v_order_status in ('confirmed', 'completed') then
    return jsonb_build_object(
      'public_reference', p_public_reference,
      'payment_status', v_payment_status,
      'order_status', v_order_status
    );
  end if;
  if v_payment_status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'INVALID_PAYMENT_TRANSITION';
  end if;

  v_payment_status := public.record_payment_outcome(
    v_store_id, v_payment_id, 'paid', 'fake:' || p_provider_checkout_id,
    p_request_id, 'system:fake_payment'
  );
  v_order_status := public.confirm_order(
    v_store_id, v_order_id, p_request_id, 'system:fake_payment'
  );
  return jsonb_build_object(
    'public_reference', p_public_reference,
    'payment_status', v_payment_status,
    'order_status', v_order_status
  );
end;
$$;

commit;
