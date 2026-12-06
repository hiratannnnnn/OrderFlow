begin;

create or replace function public.get_order_status(
  p_public_reference text,
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_store_slug text;
  v_payment_status text;
  v_delivery_status text;
  v_estimated_pickup_at timestamptz;
  v_estimated_dropoff_at timestamptz;
  v_items jsonb;
begin
  select orders.*
  into v_order
  from public.orders
  join public.order_access_tokens as token
    on token.tenant_id = orders.tenant_id
    and token.store_id = orders.store_id
    and token.order_id = orders.id
  where orders.public_reference = p_public_reference
    and token.token_hash = p_token_hash
    and token.revoked_at is null
    and token.expires_at > statement_timestamp();

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_ACCESS_DENIED';
  end if;

  select store.slug
  into v_store_slug
  from public.stores as store
  where store.tenant_id = v_order.tenant_id
    and store.id = v_order.store_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_STATUS_INVALID';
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

  select delivery.status, delivery.estimated_pickup_at, delivery.estimated_dropoff_at
  into v_delivery_status, v_estimated_pickup_at, v_estimated_dropoff_at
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
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', item.product_name_snapshot,
        'unit_price', item.unit_price_snapshot,
        'quantity', item.quantity,
        'options', item.options_snapshot,
        'line_total', item.line_total
      ) order by item.created_at, item.id
    ),
    '[]'::jsonb
  )
  into v_items
  from public.order_items as item
  where item.tenant_id = v_order.tenant_id
    and item.store_id = v_order.store_id
    and item.order_id = v_order.id;

  return jsonb_build_object(
    'public_reference', v_order.public_reference,
    'store_slug', v_store_slug,
    'order_status', v_order.order_status,
    'preparation_status', v_order.preparation_status,
    'payment_status', v_payment_status,
    'delivery_status', v_delivery_status,
    'estimated_pickup_at', v_estimated_pickup_at,
    'estimated_dropoff_at', v_estimated_dropoff_at,
    'requested_delivery_at', v_order.requested_delivery_at,
    'subtotal', v_order.subtotal,
    'tax_total', v_order.tax_total,
    'delivery_fee', v_order.customer_delivery_fee,
    'total', v_order.total,
    'currency', v_order.currency,
    'created_at', v_order.created_at,
    'items', v_items
  );
end;
$$;

comment on function public.get_order_status(text, text) is
  'Returns a PII-minimized customer order view with its public store slug only for an active access-token hash.';

commit;
