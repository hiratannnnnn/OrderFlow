begin;

create or replace function app_private.enforce_order_state_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.preparation_status is distinct from new.preparation_status then
    if not (
      (old.preparation_status = 'not_started' and new.preparation_status = 'preparing')
      or (old.preparation_status = 'preparing' and new.preparation_status = 'ready')
    ) then
      raise exception using
        errcode = 'P0001', message = 'INVALID_PREPARATION_TRANSITION';
    end if;

    if old.order_status <> 'confirmed'
      or new.order_status <> 'confirmed'
      or not exists (
        select 1
        from public.payments as payment
        where payment.tenant_id = new.tenant_id
          and payment.store_id = new.store_id
          and payment.order_id = new.id
          and payment.status = 'paid'
      )
    then
      raise exception using
        errcode = 'P0001', message = 'ORDER_PREPARATION_PREREQUISITE_NOT_MET';
    end if;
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

create or replace function public.transition_order_preparation(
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
  v_order_status text;
  v_payment_is_paid boolean;
  v_previous_request_id text := current_setting('app.state_request_id', true);
begin
  perform app_private.assert_state_request_id(p_request_id);

  select
    orders.preparation_status,
    orders.order_status,
    exists (
      select 1
      from public.payments as payment
      where payment.tenant_id = orders.tenant_id
        and payment.store_id = orders.store_id
        and payment.order_id = orders.id
        and payment.status = 'paid'
    )
  into v_current_status, v_order_status, v_payment_is_paid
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
  if v_order_status <> 'confirmed' or not v_payment_is_paid then
    raise exception using
      errcode = 'P0001', message = 'ORDER_PREPARATION_PREREQUISITE_NOT_MET';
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

comment on function public.transition_order_preparation(uuid, uuid, text, text) is
  'Advances preparation for a confirmed paid order with row locking and audit context.';

revoke all on function public.transition_order_preparation(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.transition_order_preparation(uuid, uuid, text, text)
  to service_role;

commit;
