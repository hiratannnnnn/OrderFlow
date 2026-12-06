begin;

create function app_private.assert_public_order_items(p_items jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_item jsonb;
begin
  if p_items is null
    or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) = 0
  then
    raise exception using errcode = 'P0001', message = 'ORDER_ITEMS_INVALID';
  end if;

  for v_item in select item.value from jsonb_array_elements(p_items) as item(value)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception using errcode = 'P0001', message = 'ORDER_ITEMS_INVALID';
    end if;
    if v_item ? 'options' then
      raise exception using
        errcode = 'P0001', message = 'ORDER_ITEM_OPTIONS_UNSUPPORTED';
    end if;
    if not (v_item ? 'product_id')
      or not (v_item ? 'quantity')
      or exists (
        select 1
        from jsonb_object_keys(v_item) as item_key(key)
        where item_key.key not in ('product_id', 'quantity')
      )
    then
      raise exception using errcode = 'P0001', message = 'ORDER_ITEMS_INVALID';
    end if;
  end loop;
end;
$$;

revoke all on function app_private.assert_public_order_items(jsonb)
  from public, anon, authenticated, service_role;

comment on function app_private.assert_public_order_items(jsonb) is
  'Rejects untrusted option data and unknown fields before checkout side effects.';

alter function public.create_order(
  uuid, uuid, text, text, text, text, jsonb, text, timestamptz,
  jsonb, text, text, timestamptz
) set schema app_private;

alter function app_private.create_order(
  uuid, uuid, text, text, text, text, jsonb, text, timestamptz,
  jsonb, text, text, timestamptz
) rename to create_order_core;

revoke all on function app_private.create_order_core(
  uuid, uuid, text, text, text, text, jsonb, text, timestamptz,
  jsonb, text, text, timestamptz
) from public, anon, authenticated, service_role;

comment on function app_private.create_order_core(
  uuid, uuid, text, text, text, text, jsonb, text, timestamptz,
  jsonb, text, text, timestamptz
) is
  'Internal atomic order writer. Callers must pass through a public validation boundary.';

create function public.create_order(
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
begin
  perform app_private.assert_public_order_items(p_items);

  return query
  select created.order_id, created.payment_id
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
end;
$$;

comment on function public.create_order(
  uuid, uuid, text, text, text, text, jsonb, text, timestamptz,
  jsonb, text, text, timestamptz
) is
  'Validates option-free public order items before atomically creating an order.';

revoke all on function public.create_order(
  uuid, uuid, text, text, text, text, jsonb, text, timestamptz,
  jsonb, text, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.create_order(
  uuid, uuid, text, text, text, text, jsonb, text, timestamptz,
  jsonb, text, text, timestamptz
) to service_role;

alter function public.begin_checkout(
  text, text, text, uuid, text, text, text, text, jsonb, text,
  timestamptz, jsonb, text, text, timestamptz
) set schema app_private;

alter function app_private.begin_checkout(
  text, text, text, uuid, text, text, text, text, jsonb, text,
  timestamptz, jsonb, text, text, timestamptz
) rename to begin_checkout_core;

revoke all on function app_private.begin_checkout_core(
  text, text, text, uuid, text, text, text, text, jsonb, text,
  timestamptz, jsonb, text, text, timestamptz
) from public, anon, authenticated, service_role;

comment on function app_private.begin_checkout_core(
  text, text, text, uuid, text, text, text, text, jsonb, text,
  timestamptz, jsonb, text, text, timestamptz
) is
  'Internal idempotent checkout implementation called after item validation.';

create function public.begin_checkout(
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
begin
  perform app_private.assert_public_order_items(p_items);

  return app_private.begin_checkout_core(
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
end;
$$;

comment on function public.begin_checkout(
  text, text, text, uuid, text, text, text, text, jsonb, text,
  timestamptz, jsonb, text, text, timestamptz
) is
  'Validates option-free order items before any idempotency or checkout side effects.';

revoke all on function public.begin_checkout(
  text, text, text, uuid, text, text, text, text, jsonb, text,
  timestamptz, jsonb, text, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.begin_checkout(
  text, text, text, uuid, text, text, text, text, jsonb, text,
  timestamptz, jsonb, text, text, timestamptz
) to service_role;

commit;
