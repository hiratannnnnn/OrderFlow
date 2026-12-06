begin;

alter table public.products
  add column content_quantity integer not null default 1
  check (content_quantity between 1 and 10000);

alter table public.order_items
  add column content_quantity_snapshot integer not null default 1
  check (content_quantity_snapshot between 1 and 10000);

alter function public.get_public_menu(text) set schema app_private;
alter function app_private.get_public_menu(text) rename to get_public_menu_core;
revoke all on function app_private.get_public_menu_core(text)
  from public, anon, authenticated, service_role;

create function public.get_public_menu(p_store_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
  v_items jsonb;
begin
  v_payload := app_private.get_public_menu_core(p_store_slug);
  select coalesce(
    jsonb_agg(
      item.value || jsonb_build_object(
        'content_quantity', product.content_quantity
      )
      order by item.ordinality
    ),
    '[]'::jsonb
  )
  into v_items
  from jsonb_array_elements(v_payload -> 'items') with ordinality as item(value, ordinality)
  join public.products as product
    on product.id = (item.value ->> 'product_id')::uuid;

  return jsonb_set(v_payload, '{items}', v_items, false);
end;
$$;

comment on function public.get_public_menu(text) is
  'Returns published menu items with the trusted number of individual products in each set.';
revoke all on function public.get_public_menu(text) from public, anon, authenticated;
grant execute on function public.get_public_menu(text) to service_role;

alter function public.list_admin_products(uuid) set schema app_private;
alter function app_private.list_admin_products(uuid)
  rename to list_admin_products_core;
revoke all on function app_private.list_admin_products_core(uuid)
  from public, anon, authenticated, service_role;

create function public.list_admin_products(p_store_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
  v_products jsonb;
begin
  v_payload := app_private.list_admin_products_core(p_store_id);
  select coalesce(
    jsonb_agg(
      item.value || jsonb_build_object(
        'content_quantity', product.content_quantity
      )
      order by item.ordinality
    ),
    '[]'::jsonb
  )
  into v_products
  from jsonb_array_elements(v_payload -> 'products') with ordinality as item(value, ordinality)
  join public.products as product
    on product.id = (item.value ->> 'id')::uuid
    and product.store_id = p_store_id;

  return jsonb_set(v_payload, '{products}', v_products, false);
end;
$$;

comment on function public.list_admin_products(uuid) is
  'Returns all products, trusted content quantities, and current prices for an active store member.';
revoke all on function public.list_admin_products(uuid)
  from public, anon, service_role;
grant execute on function public.list_admin_products(uuid) to authenticated;

alter function public.save_admin_product(
  uuid, uuid, uuid, text, text, text, text, text, text, integer, integer, uuid
) set schema app_private;
alter function app_private.save_admin_product(
  uuid, uuid, uuid, text, text, text, text, text, text, integer, integer, uuid
) rename to save_admin_product_core;
revoke all on function app_private.save_admin_product_core(
  uuid, uuid, uuid, text, text, text, text, text, text, integer, integer, uuid
) from public, anon, authenticated, service_role;

create function public.save_admin_product(
  p_store_id uuid,
  p_product_id uuid,
  p_actor_user_id uuid,
  p_request_id text,
  p_request_hash text,
  p_name text,
  p_description text,
  p_content_quantity integer,
  p_availability_status text,
  p_publication_status text,
  p_display_order integer,
  p_amount integer,
  p_tax_rule_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_response jsonb;
  v_product_id uuid;
begin
  if p_content_quantity is null or p_content_quantity not between 1 and 10000 then
    raise exception using errcode = 'P0001', message = 'ADMIN_PRODUCT_INPUT_INVALID';
  end if;

  v_response := app_private.save_admin_product_core(
    p_store_id,
    p_product_id,
    p_actor_user_id,
    p_request_id,
    p_request_hash,
    p_name,
    p_description,
    p_availability_status,
    p_publication_status,
    p_display_order,
    p_amount,
    p_tax_rule_id
  );
  v_product_id := (v_response ->> 'id')::uuid;

  update public.products as product
  set content_quantity = p_content_quantity
  where product.id = v_product_id
    and product.store_id = p_store_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'PRODUCT_NOT_FOUND';
  end if;

  return jsonb_set(
    v_response,
    '{content_quantity}',
    to_jsonb(p_content_quantity),
    true
  );
end;
$$;

comment on function public.save_admin_product(
  uuid, uuid, uuid, text, text, text, text, integer, text, text,
  integer, integer, uuid
) is
  'Idempotently saves a product, its set content quantity, and its current price.';
revoke all on function public.save_admin_product(
  uuid, uuid, uuid, text, text, text, text, integer, text, text,
  integer, integer, uuid
) from public, anon, authenticated;
grant execute on function public.save_admin_product(
  uuid, uuid, uuid, text, text, text, text, integer, text, text,
  integer, integer, uuid
) to service_role;

create function app_private.finalize_order_content_quantity(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total_quantity bigint;
  v_max_total_quantity integer;
begin
  update public.order_items as item
  set content_quantity_snapshot = product.content_quantity
  from public.products as product
  where item.order_id = p_order_id
    and product.tenant_id = item.tenant_id
    and product.store_id = item.store_id
    and product.id = item.product_id;

  select
    sum(item.quantity::bigint * item.content_quantity_snapshot::bigint),
    (orders.acceptance_rule_snapshot ->> 'maxTotalQuantity')::integer
  into v_total_quantity, v_max_total_quantity
  from public.orders as orders
  join public.order_items as item
    on item.tenant_id = orders.tenant_id
    and item.store_id = orders.store_id
    and item.order_id = orders.id
  where orders.id = p_order_id
  group by orders.acceptance_rule_snapshot;

  if v_total_quantity is null then
    raise exception using errcode = 'P0001', message = 'ORDER_ITEMS_INVALID';
  end if;
  if v_total_quantity > 2147483647 then
    raise exception using errcode = 'P0001', message = 'ORDER_TOTAL_OUT_OF_RANGE';
  end if;
  if v_max_total_quantity is not null
    and v_total_quantity > v_max_total_quantity
  then
    raise exception using
      errcode = 'P0001', message = 'ORDER_QUANTITY_LIMIT_EXCEEDED';
  end if;

  update public.orders as orders
  set
    total_quantity = v_total_quantity::integer,
    calculation_version = 'jpy_tax_inclusive_content_quantity_v1'
  where orders.id = p_order_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
end;
$$;

revoke all on function app_private.finalize_order_content_quantity(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.create_order(
  p_store_id uuid,
  p_delivery_quote_id uuid,
  p_public_reference text,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address jsonb,
  p_delivery_address_fingerprint text,
  p_requested_delivery_at timestamptz,
  p_items jsonb,
  p_payment_provider text,
  p_order_access_token_hash text,
  p_order_access_token_expires_at timestamptz
)
returns table (order_id uuid, payment_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_created record;
begin
  perform app_private.assert_public_order_items(p_items);

  select created.order_id, created.payment_id
  into v_created
  from app_private.create_order_core(
    p_store_id,
    p_delivery_quote_id,
    p_public_reference,
    p_customer_name,
    p_customer_email,
    p_customer_phone,
    p_delivery_address,
    p_delivery_address_fingerprint,
    p_requested_delivery_at,
    p_items,
    p_payment_provider,
    p_order_access_token_hash,
    p_order_access_token_expires_at
  ) as created;

  perform app_private.finalize_order_content_quantity(v_created.order_id);
  return query select v_created.order_id, v_created.payment_id;
end;
$$;

create or replace function public.begin_checkout(
  p_store_slug text,
  p_idempotency_key text,
  p_request_hash text,
  p_delivery_quote_id uuid,
  p_public_reference text,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address jsonb,
  p_delivery_address_fingerprint text,
  p_requested_delivery_at timestamptz,
  p_items jsonb,
  p_payment_provider text,
  p_order_access_token_hash text,
  p_order_access_token_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_response jsonb;
begin
  perform app_private.assert_public_order_items(p_items);
  v_response := app_private.begin_checkout_core(
    p_store_slug,
    p_idempotency_key,
    p_request_hash,
    p_delivery_quote_id,
    p_public_reference,
    p_customer_name,
    p_customer_email,
    p_customer_phone,
    p_delivery_address,
    p_delivery_address_fingerprint,
    p_requested_delivery_at,
    p_items,
    p_payment_provider,
    p_order_access_token_hash,
    p_order_access_token_expires_at
  );

  if v_response ->> 'decision' = 'execute' then
    perform app_private.finalize_order_content_quantity(
      (v_response ->> 'order_id')::uuid
    );
  end if;
  return v_response;
end;
$$;

commit;
