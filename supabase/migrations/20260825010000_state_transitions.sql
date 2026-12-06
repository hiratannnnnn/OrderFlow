begin;

create function app_private.assert_state_request_id(value text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if value is null or char_length(value) not between 8 and 128 then
    raise exception using errcode = 'P0001', message = 'STATE_REQUEST_ID_INVALID';
  end if;
end;
$$;
revoke all on function app_private.assert_state_request_id(text) from public;

create function app_private.current_state_request_id()
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_request_id text := current_setting('app.state_request_id', true);
begin
  if v_request_id is null or char_length(v_request_id) not between 8 and 128 then
    return 'db-state-' || txid_current()::text;
  end if;
  return v_request_id;
end;
$$;
revoke all on function app_private.current_state_request_id() from public;

create function app_private.enforce_order_state_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.preparation_status is distinct from new.preparation_status
    and not (
      (old.preparation_status = 'not_started' and new.preparation_status = 'preparing')
      or (old.preparation_status = 'preparing' and new.preparation_status = 'ready')
    )
  then
    raise exception using errcode = 'P0001', message = 'INVALID_PREPARATION_TRANSITION';
  end if;

  if old.order_status is not distinct from new.order_status then
    return new;
  end if;

  if old.order_status = 'pending_payment' and new.order_status = 'confirmed' then
    if not exists (
      select 1
      from public.payments as payment
      where payment.tenant_id = new.tenant_id
        and payment.store_id = new.store_id
        and payment.order_id = new.id
        and payment.status = 'paid'
    ) then
      raise exception using
        errcode = 'P0001', message = 'ORDER_CONFIRMATION_PREREQUISITE_NOT_MET';
    end if;
    return new;
  end if;

  if old.order_status = 'confirmed' and new.order_status = 'completed' then
    if new.preparation_status <> 'ready'
      or not exists (
        select 1
        from public.payments as payment
        where payment.tenant_id = new.tenant_id
          and payment.store_id = new.store_id
          and payment.order_id = new.id
          and payment.status = 'paid'
      )
      or not exists (
        select 1
        from public.deliveries as delivery
        where delivery.tenant_id = new.tenant_id
          and delivery.store_id = new.store_id
          and delivery.order_id = new.id
          and delivery.status = 'delivered'
      )
    then
      raise exception using
        errcode = 'P0001', message = 'ORDER_COMPLETION_PREREQUISITE_NOT_MET';
    end if;
    return new;
  end if;

  raise exception using errcode = 'P0001', message = 'INVALID_ORDER_TRANSITION';
end;
$$;
revoke all on function app_private.enforce_order_state_transition() from public;

create function app_private.enforce_payment_state_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is not distinct from new.status then
    return new;
  end if;
  if old.status = 'pending' and new.status in ('paid', 'failed') then
    return new;
  end if;

  raise exception using errcode = 'P0001', message = 'INVALID_PAYMENT_TRANSITION';
end;
$$;
revoke all on function app_private.enforce_payment_state_transition() from public;

create function app_private.enforce_delivery_terminal_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'delivered' and new.status is distinct from old.status then
    raise exception using errcode = 'P0001', message = 'INVALID_DELIVERY_TRANSITION';
  end if;
  return new;
end;
$$;
revoke all on function app_private.enforce_delivery_terminal_state() from public;

create function app_private.audit_state_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_id text := app_private.current_state_request_id();
begin
  if tg_table_name = 'orders' then
    if old.preparation_status is distinct from new.preparation_status then
      insert into public.audit_logs (
        tenant_id, store_id, actor_user_id, action, resource_type,
        resource_id, request_id, metadata
      )
      values (
        new.tenant_id, new.store_id, (select auth.uid()),
        'order.preparation_changed', 'order', new.id::text, v_request_id,
        jsonb_build_object('from', old.preparation_status, 'to', new.preparation_status)
      );
    end if;

    if old.order_status is distinct from new.order_status then
      insert into public.audit_logs (
        tenant_id, store_id, actor_user_id, action, resource_type,
        resource_id, request_id, metadata
      )
      values (
        new.tenant_id, new.store_id, (select auth.uid()),
        'order.status_changed', 'order', new.id::text, v_request_id,
        jsonb_build_object('from', old.order_status, 'to', new.order_status)
      );

      if new.order_status = 'confirmed' then
        insert into public.outbox_jobs (tenant_id, store_id, job_type, payload)
        values (
          new.tenant_id,
          new.store_id,
          'send_order_confirmation',
          jsonb_build_object('orderId', new.id)
        );
      end if;
    end if;

    return new;
  end if;

  if tg_table_name = 'payments' and old.status is distinct from new.status then
    insert into public.audit_logs (
      tenant_id, store_id, actor_user_id, action, resource_type,
      resource_id, request_id, metadata
    )
    values (
      new.tenant_id, new.store_id, (select auth.uid()),
      'payment.status_changed', 'payment', new.id::text, v_request_id,
      jsonb_build_object('from', old.status, 'to', new.status)
    );
  end if;

  return new;
end;
$$;
revoke all on function app_private.audit_state_change() from public;

create trigger orders_enforce_state_transition
before update of order_status, preparation_status on public.orders
for each row execute function app_private.enforce_order_state_transition();

create trigger payments_enforce_state_transition
before update of status on public.payments
for each row execute function app_private.enforce_payment_state_transition();

create trigger deliveries_enforce_terminal_state
before update of status on public.deliveries
for each row execute function app_private.enforce_delivery_terminal_state();

create trigger orders_audit_state_change
after update of order_status, preparation_status on public.orders
for each row execute function app_private.audit_state_change();

create trigger payments_audit_state_change
after update of status on public.payments
for each row execute function app_private.audit_state_change();

create function public.transition_order_preparation(
  p_store_id uuid,
  p_order_id uuid,
  p_target_status text,
  p_request_id text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_status text;
  v_previous_request_id text := current_setting('app.state_request_id', true);
begin
  perform app_private.assert_state_request_id(p_request_id);

  select orders.preparation_status
  into v_current_status
  from public.orders
  where orders.id = p_order_id
    and orders.store_id = p_store_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  if v_current_status = p_target_status then
    return v_current_status;
  end if;

  perform set_config('app.state_request_id', p_request_id, true);
  update public.orders
  set preparation_status = p_target_status
  where orders.id = p_order_id
    and orders.store_id = p_store_id
  returning preparation_status into v_current_status;
  perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);

  return v_current_status;
end;
$$;

create function public.record_payment_outcome(
  p_store_id uuid,
  p_payment_id uuid,
  p_outcome text,
  p_provider_event_id text,
  p_request_id text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_status text;
  v_previous_request_id text := current_setting('app.state_request_id', true);
begin
  perform app_private.assert_state_request_id(p_request_id);
  if p_outcome is null or p_outcome not in ('paid', 'failed') then
    raise exception using errcode = 'P0001', message = 'INVALID_PAYMENT_OUTCOME';
  end if;
  if p_provider_event_id is null
    or char_length(p_provider_event_id) not between 1 and 255
  then
    raise exception using errcode = 'P0001', message = 'PROVIDER_EVENT_ID_INVALID';
  end if;

  select payments.status
  into v_current_status
  from public.payments
  where payments.id = p_payment_id
    and payments.store_id = p_store_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'PAYMENT_NOT_FOUND';
  end if;

  perform set_config('app.state_request_id', p_request_id, true);
  if v_current_status = p_outcome then
    update public.payments
    set last_provider_event_id = p_provider_event_id
    where payments.id = p_payment_id
      and payments.store_id = p_store_id;
  else
    update public.payments
    set status = p_outcome,
        last_provider_event_id = p_provider_event_id
    where payments.id = p_payment_id
      and payments.store_id = p_store_id
    returning status into v_current_status;
  end if;
  perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);

  return v_current_status;
end;
$$;

create function public.confirm_order(p_store_id uuid, p_order_id uuid, p_request_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_status text;
  v_previous_request_id text := current_setting('app.state_request_id', true);
begin
  perform app_private.assert_state_request_id(p_request_id);

  select orders.order_status
  into v_current_status
  from public.orders
  where orders.id = p_order_id
    and orders.store_id = p_store_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  if v_current_status in ('confirmed', 'completed') then
    return v_current_status;
  end if;
  if v_current_status <> 'pending_payment' then
    raise exception using errcode = 'P0001', message = 'INVALID_ORDER_TRANSITION';
  end if;

  perform set_config('app.state_request_id', p_request_id, true);
  update public.orders
  set order_status = 'confirmed'
  where orders.id = p_order_id
    and orders.store_id = p_store_id
  returning order_status into v_current_status;
  perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);

  return v_current_status;
end;
$$;

create function public.complete_order(p_store_id uuid, p_order_id uuid, p_request_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_status text;
  v_previous_request_id text := current_setting('app.state_request_id', true);
begin
  perform app_private.assert_state_request_id(p_request_id);

  select orders.order_status
  into v_current_status
  from public.orders
  where orders.id = p_order_id
    and orders.store_id = p_store_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  if v_current_status = 'completed' then
    return v_current_status;
  end if;
  if v_current_status <> 'confirmed' then
    raise exception using errcode = 'P0001', message = 'INVALID_ORDER_TRANSITION';
  end if;

  perform set_config('app.state_request_id', p_request_id, true);
  update public.orders
  set order_status = 'completed'
  where orders.id = p_order_id
    and orders.store_id = p_store_id
  returning order_status into v_current_status;
  perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);

  return v_current_status;
end;
$$;

comment on function public.transition_order_preparation(uuid, uuid, text, text) is
  'Advances preparation by one allowed step with row locking and audit context.';
comment on function public.record_payment_outcome(uuid, uuid, text, text, text) is
  'Records a verified terminal payment outcome idempotently with row locking.';
comment on function public.confirm_order(uuid, uuid, text) is
  'Confirms a paid order and enqueues its confirmation notification atomically.';
comment on function public.complete_order(uuid, uuid, text) is
  'Completes an order only after payment, preparation, and delivery prerequisites hold.';

revoke all on function public.transition_order_preparation(uuid, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.record_payment_outcome(uuid, uuid, text, text, text)
  from public, anon, authenticated;
revoke all on function public.confirm_order(uuid, uuid, text)
  from public, anon, authenticated;
revoke all on function public.complete_order(uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function public.transition_order_preparation(uuid, uuid, text, text)
  to service_role;
grant execute on function public.record_payment_outcome(uuid, uuid, text, text, text)
  to service_role;
grant execute on function public.confirm_order(uuid, uuid, text)
  to service_role;
grant execute on function public.complete_order(uuid, uuid, text)
  to service_role;

commit;
