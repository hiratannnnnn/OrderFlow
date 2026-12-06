begin;

create function public.transition_admin_delivery(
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
  v_tenant_id uuid;
  v_order_status text;
  v_preparation_status text;
  v_delivery_fee integer;
  v_currency text;
  v_payment_is_paid boolean;
  v_delivery_id uuid;
  v_current_status text;
  v_previous_request_id text := current_setting('app.state_request_id', true);
  v_previous_audit_store text := current_setting('app.audit_store_id', true);
  v_previous_actor_user text := current_setting('app.audit_actor_user_id', true);
  v_previous_system_actor text := current_setting('app.audit_system_actor', true);
begin
  perform app_private.assert_state_request_id(p_request_id);
  perform app_private.set_audit_context(p_store_id, p_actor_user_id, null);

  if p_target_status is null
    or p_target_status not in ('picked_up', 'delivered')
  then
    raise exception using errcode = 'P0001', message = 'INVALID_DELIVERY_TRANSITION';
  end if;

  select
    orders.tenant_id,
    orders.order_status,
    orders.preparation_status,
    orders.provider_delivery_quote_amount,
    orders.currency,
    exists (
      select 1 from public.payments as payment
      where payment.tenant_id = orders.tenant_id
        and payment.store_id = orders.store_id
        and payment.order_id = orders.id
        and payment.status = 'paid'
    )
  into
    v_tenant_id,
    v_order_status,
    v_preparation_status,
    v_delivery_fee,
    v_currency,
    v_payment_is_paid
  from public.orders
  where orders.id = p_order_id and orders.store_id = p_store_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  if v_order_status not in ('confirmed', 'completed')
    or v_preparation_status <> 'ready'
    or not v_payment_is_paid
  then
    raise exception using
      errcode = 'P0001', message = 'ORDER_DELIVERY_PREREQUISITE_NOT_MET';
  end if;

  select delivery.id, delivery.status
  into v_delivery_id, v_current_status
  from public.deliveries as delivery
  where delivery.tenant_id = v_tenant_id
    and delivery.store_id = p_store_id
    and delivery.order_id = p_order_id
  order by delivery.created_at desc, delivery.id desc
  limit 1
  for update;

  perform set_config('app.state_request_id', p_request_id, true);

  if v_delivery_id is null then
    if p_target_status <> 'picked_up' then
      raise exception using errcode = 'P0001', message = 'INVALID_DELIVERY_TRANSITION';
    end if;
    insert into public.deliveries (
      tenant_id, store_id, order_id, provider, status, delivery_fee, currency
    ) values (
      v_tenant_id, p_store_id, p_order_id, 'manual_admin', 'not_requested',
      v_delivery_fee, v_currency
    )
    returning id, status into v_delivery_id, v_current_status;
  end if;

  if p_target_status = 'picked_up' then
    if v_current_status in ('picked_up', 'delivering') then
      perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);
      perform app_private.restore_audit_context(
        v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
      );
      return v_current_status;
    end if;
    if v_current_status not in (
      'not_requested', 'delivery_requested', 'courier_assigned', 'pickup_in_progress'
    ) then
      raise exception using errcode = 'P0001', message = 'INVALID_DELIVERY_TRANSITION';
    end if;
  elsif v_current_status = 'delivered' then
    perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);
    perform app_private.restore_audit_context(
      v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
    );
    return v_current_status;
  elsif v_current_status not in ('picked_up', 'delivering') then
    raise exception using errcode = 'P0001', message = 'INVALID_DELIVERY_TRANSITION';
  end if;

  update public.deliveries
  set status = p_target_status, last_synced_at = statement_timestamp()
  where id = v_delivery_id
  returning status into v_current_status;

  if p_target_status = 'delivered' and v_order_status = 'confirmed' then
    update public.orders
    set order_status = 'completed'
    where id = p_order_id and store_id = p_store_id;
  end if;

  perform set_config('app.state_request_id', coalesce(v_previous_request_id, ''), true);
  perform app_private.restore_audit_context(
    v_previous_audit_store, v_previous_actor_user, v_previous_system_actor
  );
  return v_current_status;
end;
$$;

comment on function public.transition_admin_delivery(uuid, uuid, text, text, uuid) is
  'Lets an active store member record physical dispatch and delivery completion with prerequisite checks and audit context.';

revoke all on function public.transition_admin_delivery(uuid, uuid, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.transition_admin_delivery(uuid, uuid, text, text, uuid)
  to service_role;

commit;
