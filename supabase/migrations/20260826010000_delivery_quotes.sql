begin;

alter table public.stores
  add column delivery_pickup_address jsonb
    check (
      delivery_pickup_address is null
      or jsonb_typeof(delivery_pickup_address) = 'object'
    ),
  add column delivery_pickup_latitude double precision
    check (
      delivery_pickup_latitude is null
      or delivery_pickup_latitude between -90 and 90
    ),
  add column delivery_pickup_longitude double precision
    check (
      delivery_pickup_longitude is null
      or delivery_pickup_longitude between -180 and 180
    ),
  add column delivery_provider_store_id text
    check (
      delivery_provider_store_id is null
      or char_length(delivery_provider_store_id) between 1 and 64
    ),
  add constraint stores_delivery_pickup_coordinates_check check (
    (delivery_pickup_latitude is null) = (delivery_pickup_longitude is null)
  );

comment on column public.stores.delivery_pickup_address is
  'Trusted structured pickup address used only by server-side delivery integrations.';

create function public.get_delivery_quote_context(p_store_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_store public.stores%rowtype;
begin
  select store.*
  into v_store
  from public.stores as store
  where store.slug = p_store_slug;

  if not found then
    raise exception using errcode = 'P0001', message = 'STORE_NOT_FOUND';
  end if;

  if v_store.delivery_pickup_address is null then
    raise exception using errcode = 'P0001', message = 'STORE_DELIVERY_NOT_CONFIGURED';
  end if;

  return jsonb_build_object(
    'store_id', v_store.id,
    'pickup_address', v_store.delivery_pickup_address,
    'pickup_latitude', v_store.delivery_pickup_latitude,
    'pickup_longitude', v_store.delivery_pickup_longitude,
    'provider_store_id', v_store.delivery_provider_store_id
  );
end;
$$;

create function public.save_delivery_quote(
  p_store_id uuid,
  p_provider text,
  p_provider_quote_id text,
  p_address_fingerprint text,
  p_amount integer,
  p_currency text,
  p_quoted_at timestamptz,
  p_expires_at timestamptz,
  p_requested_delivery_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant_id uuid;
  v_quote_id uuid;
begin
  select store.tenant_id
  into v_tenant_id
  from public.stores as store
  where store.id = p_store_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'STORE_NOT_FOUND';
  end if;

  insert into public.delivery_quotes (
    tenant_id,
    store_id,
    provider,
    provider_quote_id,
    address_fingerprint,
    amount,
    currency,
    quoted_at,
    expires_at,
    requested_delivery_at
  ) values (
    v_tenant_id,
    p_store_id,
    p_provider,
    p_provider_quote_id,
    p_address_fingerprint,
    p_amount,
    upper(p_currency),
    p_quoted_at,
    p_expires_at,
    p_requested_delivery_at
  )
  returning id into v_quote_id;

  return v_quote_id;
exception
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'DELIVERY_QUOTE_ALREADY_SAVED';
end;
$$;

comment on function public.get_delivery_quote_context(text) is
  'Returns trusted pickup configuration for one public store slug to the server only.';
comment on function public.save_delivery_quote(uuid, text, text, text, integer, text, timestamptz, timestamptz, timestamptz) is
  'Persists a server-obtained delivery quote within an explicit store boundary.';

revoke all on function public.get_delivery_quote_context(text)
  from public, anon, authenticated;
revoke all on function public.save_delivery_quote(uuid, text, text, text, integer, text, timestamptz, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.get_delivery_quote_context(text) to service_role;
grant execute on function public.save_delivery_quote(uuid, text, text, text, integer, text, timestamptz, timestamptz, timestamptz)
  to service_role;

revoke insert, update, delete on public.delivery_quotes from service_role;

commit;
