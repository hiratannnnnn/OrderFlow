begin;

create function public.list_admin_orders(
  p_store_id uuid,
  p_limit integer default 20,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_order_status text default null,
  p_preparation_status text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_orders jsonb;
  v_next_cursor jsonb;
begin
  if p_store_id is null or not app_private.can_access_store(p_store_id) then
    raise exception using errcode = 'P0001', message = 'STORE_ACCESS_DENIED';
  end if;
  if p_limit is null or p_limit not between 1 and 50
    or ((p_before_created_at is null) <> (p_before_id is null))
    or (
      p_order_status is not null
      and p_order_status not in (
        'pending_payment', 'confirmed', 'completed', 'cancelled', 'problem'
      )
    )
    or (
      p_preparation_status is not null
      and p_preparation_status not in ('not_started', 'preparing', 'ready')
    )
  then
    raise exception using
      errcode = 'P0001', message = 'ADMIN_ORDER_QUERY_INVALID';
  end if;

  with candidates as (
    select
      orders.id,
      orders.public_reference,
      orders.customer_name,
      orders.requested_delivery_at,
      orders.total_quantity,
      orders.order_status,
      orders.preparation_status,
      payment.status as payment_status,
      coalesce(delivery.status, 'not_requested') as delivery_status,
      orders.total,
      orders.currency,
      orders.created_at
    from public.orders as orders
    join lateral (
      select candidate.status
      from public.payments as candidate
      where candidate.tenant_id = orders.tenant_id
        and candidate.store_id = orders.store_id
        and candidate.order_id = orders.id
      order by candidate.created_at desc, candidate.id desc
      limit 1
    ) as payment on true
    left join lateral (
      select candidate.status
      from public.deliveries as candidate
      where candidate.tenant_id = orders.tenant_id
        and candidate.store_id = orders.store_id
        and candidate.order_id = orders.id
      order by candidate.created_at desc, candidate.id desc
      limit 1
    ) as delivery on true
    where orders.store_id = p_store_id
      and (p_order_status is null or orders.order_status = p_order_status)
      and (
        p_preparation_status is null
        or orders.preparation_status = p_preparation_status
      )
      and (
        p_before_created_at is null
        or (orders.created_at, orders.id) < (p_before_created_at, p_before_id)
      )
    order by orders.created_at desc, orders.id desc
    limit p_limit + 1
  ),
  numbered as (
    select
      candidates.*,
      row_number() over (
        order by candidates.created_at desc, candidates.id desc
      ) as row_number,
      count(*) over () as candidate_count
    from candidates
  )
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', numbered.id,
          'public_reference', numbered.public_reference,
          'customer_name', numbered.customer_name,
          'requested_delivery_at', numbered.requested_delivery_at,
          'total_quantity', numbered.total_quantity,
          'order_status', numbered.order_status,
          'preparation_status', numbered.preparation_status,
          'payment_status', numbered.payment_status,
          'delivery_status', numbered.delivery_status,
          'total', numbered.total,
          'currency', numbered.currency,
          'created_at', numbered.created_at
        )
        order by numbered.created_at desc, numbered.id desc
      ) filter (where numbered.row_number <= p_limit),
      '[]'::jsonb
    ),
    (
      jsonb_agg(
        jsonb_build_object(
          'created_at', numbered.created_at,
          'id', numbered.id
        )
      ) filter (
        where numbered.candidate_count > p_limit
          and numbered.row_number = p_limit
      )
    ) -> 0
  into v_orders, v_next_cursor
  from numbered;

  return jsonb_build_object(
    'orders', v_orders,
    'next_cursor', v_next_cursor
  );
end;
$$;

create function public.get_admin_order(
  p_store_id uuid,
  p_order_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_payment_status text;
  v_delivery_status text;
  v_estimated_pickup_at timestamptz;
  v_estimated_dropoff_at timestamptz;
  v_failure_code text;
  v_items jsonb;
begin
  if p_store_id is null or not app_private.can_access_store(p_store_id) then
    raise exception using errcode = 'P0001', message = 'STORE_ACCESS_DENIED';
  end if;

  select orders.*
  into v_order
  from public.orders as orders
  where orders.store_id = p_store_id
    and orders.id = p_order_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;

  select payment.status
  into v_payment_status
  from public.payments as payment
  where payment.tenant_id = v_order.tenant_id
    and payment.store_id = v_order.store_id
    and payment.order_id = v_order.id
  order by payment.created_at desc, payment.id desc
  limit 1;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_STATUS_INVALID';
  end if;

  select
    delivery.status,
    delivery.estimated_pickup_at,
    delivery.estimated_dropoff_at,
    delivery.failure_code
  into
    v_delivery_status,
    v_estimated_pickup_at,
    v_estimated_dropoff_at,
    v_failure_code
  from public.deliveries as delivery
  where delivery.tenant_id = v_order.tenant_id
    and delivery.store_id = v_order.store_id
    and delivery.order_id = v_order.id
  order by delivery.created_at desc, delivery.id desc
  limit 1;

  if not found then
    v_delivery_status := 'not_requested';
    v_estimated_pickup_at := null;
    v_estimated_dropoff_at := null;
    v_failure_code := null;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', item.id,
        'name', item.product_name_snapshot,
        'unit_price', item.unit_price_snapshot,
        'tax_rate_basis_points', item.tax_rate_basis_points_snapshot,
        'tax_amount', item.tax_amount_snapshot,
        'quantity', item.quantity,
        'options', item.options_snapshot,
        'line_total', item.line_total
      )
      order by item.created_at, item.id
    ),
    '[]'::jsonb
  )
  into v_items
  from public.order_items as item
  where item.tenant_id = v_order.tenant_id
    and item.store_id = v_order.store_id
    and item.order_id = v_order.id;

  return jsonb_build_object(
    'id', v_order.id,
    'public_reference', v_order.public_reference,
    'customer_name', v_order.customer_name,
    'customer_email', v_order.customer_email,
    'customer_phone', v_order.customer_phone,
    'delivery_address', v_order.delivery_address,
    'requested_delivery_at', v_order.requested_delivery_at,
    'total_quantity', v_order.total_quantity,
    'order_status', v_order.order_status,
    'preparation_status', v_order.preparation_status,
    'payment_status', v_payment_status,
    'delivery', jsonb_build_object(
      'status', v_delivery_status,
      'estimated_pickup_at', v_estimated_pickup_at,
      'estimated_dropoff_at', v_estimated_dropoff_at,
      'failure_code', v_failure_code
    ),
    'subtotal', v_order.subtotal,
    'tax_total', v_order.tax_total,
    'delivery_fee', v_order.customer_delivery_fee,
    'total', v_order.total,
    'currency', v_order.currency,
    'created_at', v_order.created_at,
    'updated_at', v_order.updated_at,
    'items', v_items
  );
end;
$$;

comment on function public.list_admin_orders(
  uuid, integer, timestamptz, uuid, text, text
) is
  'Returns an allowlisted keyset-paginated order summary for an active store member.';
comment on function public.get_admin_order(uuid, uuid) is
  'Returns fulfillment fields for one order after active store membership verification.';

revoke all on function public.list_admin_orders(
  uuid, integer, timestamptz, uuid, text, text
) from public, anon, service_role;
revoke all on function public.get_admin_order(uuid, uuid)
  from public, anon, service_role;
grant execute on function public.list_admin_orders(
  uuid, integer, timestamptz, uuid, text, text
) to authenticated;
grant execute on function public.get_admin_order(uuid, uuid)
  to authenticated;

commit;
