begin;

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
declare
  v_now constant timestamptz := transaction_timestamp();
  v_tenant_id uuid;
  v_quote public.delivery_quotes%rowtype;
  v_item jsonb;
  v_product_id uuid;
  v_product_name text;
  v_quantity integer;
  v_options jsonb;
  v_unit_price integer;
  v_item_currency text;
  v_tax_rate_basis_points integer;
  v_line_total bigint;
  v_tax_amount bigint;
  v_tax_denominator bigint;
  v_total_quantity bigint := 0;
  v_subtotal bigint := 0;
  v_tax_total bigint := 0;
  v_order_total bigint;
  v_order_currency text;
  v_priced_items jsonb := '[]'::jsonb;
  v_acceptance_rule public.order_acceptance_rules%rowtype;
  v_lead_time_minutes numeric;
  v_acceptance_rule_snapshot jsonb;
  v_order_id uuid;
  v_payment_id uuid;
begin
  select store.tenant_id
  into v_tenant_id
  from public.stores as store
  where store.id = p_store_id
  for share;

  if not found then
    raise exception using errcode = 'P0001', message = 'STORE_NOT_FOUND';
  end if;

  select quote.*
  into v_quote
  from public.delivery_quotes as quote
  where quote.id = p_delivery_quote_id
  for update;

  if not found
    or v_quote.tenant_id <> v_tenant_id
    or v_quote.store_id <> p_store_id
  then
    raise exception using errcode = 'P0001', message = 'DELIVERY_QUOTE_MISMATCH';
  end if;
  if v_quote.used_at is not null then
    raise exception using errcode = 'P0001', message = 'DELIVERY_QUOTE_ALREADY_USED';
  end if;
  if v_quote.expires_at <= v_now then
    raise exception using errcode = 'P0001', message = 'DELIVERY_QUOTE_EXPIRED';
  end if;
  if v_quote.address_fingerprint is distinct from p_delivery_address_fingerprint
    or v_quote.requested_delivery_at is distinct from p_requested_delivery_at
  then
    raise exception using errcode = 'P0001', message = 'DELIVERY_QUOTE_MISMATCH';
  end if;

  if p_items is null
    or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) = 0
  then
    raise exception using errcode = 'P0001', message = 'ORDER_ITEMS_INVALID';
  end if;

  for v_item in select item.value from jsonb_array_elements(p_items) as item(value)
  loop
    if jsonb_typeof(v_item) <> 'object'
      or not (v_item ? 'product_id')
      or not (v_item ? 'quantity')
    then
      raise exception using errcode = 'P0001', message = 'ORDER_ITEMS_INVALID';
    end if;

    begin
      v_product_id := (v_item ->> 'product_id')::uuid;
      v_quantity := (v_item ->> 'quantity')::integer;
    exception
      when invalid_text_representation or numeric_value_out_of_range then
        raise exception using errcode = 'P0001', message = 'ORDER_ITEMS_INVALID';
    end;

    if v_quantity is null or v_quantity <= 0 then
      raise exception using errcode = 'P0001', message = 'ORDER_ITEMS_INVALID';
    end if;

    v_options := coalesce(v_item -> 'options', '[]'::jsonb);
    if jsonb_typeof(v_options) not in ('array', 'object') then
      raise exception using errcode = 'P0001', message = 'ORDER_ITEMS_INVALID';
    end if;

    select product.name
    into v_product_name
    from public.products as product
    where product.tenant_id = v_tenant_id
      and product.store_id = p_store_id
      and product.id = v_product_id
      and product.availability_status = 'available'
      and product.publication_status = 'published'
    for share;

    if not found then
      raise exception using errcode = 'P0001', message = 'PRODUCT_UNAVAILABLE';
    end if;

    select price.amount, price.currency, tax_rule.rate_basis_points
    into v_unit_price, v_item_currency, v_tax_rate_basis_points
    from public.product_prices as price
    join public.tax_rules as tax_rule
      on tax_rule.tenant_id = price.tenant_id
      and tax_rule.store_id = price.store_id
      and tax_rule.id = price.tax_rule_id
    where price.tenant_id = v_tenant_id
      and price.store_id = p_store_id
      and price.product_id = v_product_id
      and price.effective_from <= v_now
      and (price.effective_until is null or price.effective_until > v_now)
      and tax_rule.effective_from <= v_now
      and (tax_rule.effective_until is null or tax_rule.effective_until > v_now)
      and tax_rule.pricing_mode = 'tax_inclusive'
    for share of price, tax_rule;

    if not found then
      raise exception using errcode = 'P0001', message = 'PRODUCT_PRICE_UNAVAILABLE';
    end if;
    if v_item_currency <> v_quote.currency then
      raise exception using errcode = 'P0001', message = 'ORDER_CURRENCY_MISMATCH';
    end if;

    v_line_total := v_unit_price::bigint * v_quantity::bigint;
    v_tax_denominator := 10000::bigint + v_tax_rate_basis_points::bigint;
    v_tax_amount := (
      v_line_total * v_tax_rate_basis_points::bigint + v_tax_denominator / 2
    ) / v_tax_denominator;
    v_total_quantity := v_total_quantity + v_quantity::bigint;
    v_subtotal := v_subtotal + v_line_total;
    v_tax_total := v_tax_total + v_tax_amount;

    if v_line_total > 2147483647
      or v_tax_amount > 2147483647
      or v_total_quantity > 2147483647
      or v_subtotal > 2147483647
      or v_tax_total > 2147483647
    then
      raise exception using errcode = 'P0001', message = 'ORDER_TOTAL_OUT_OF_RANGE';
    end if;

    v_priced_items := v_priced_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'product_name', v_product_name,
        'unit_price', v_unit_price,
        'tax_rate_basis_points', v_tax_rate_basis_points,
        'tax_amount', v_tax_amount,
        'quantity', v_quantity,
        'options', v_options,
        'line_total', v_line_total
      )
    );
  end loop;

  v_lead_time_minutes := extract(epoch from (p_requested_delivery_at - v_now)) / 60;
  select acceptance_rule.*
  into v_acceptance_rule
  from public.order_acceptance_rules as acceptance_rule
  where acceptance_rule.tenant_id = v_tenant_id
    and acceptance_rule.store_id = p_store_id
    and acceptance_rule.effective_from <= v_now
    and (acceptance_rule.effective_until is null or acceptance_rule.effective_until > v_now)
    and v_lead_time_minutes >= acceptance_rule.lead_time_min_minutes
    and (
      acceptance_rule.lead_time_max_minutes is null
      or v_lead_time_minutes < acceptance_rule.lead_time_max_minutes
    )
  order by acceptance_rule.lead_time_min_minutes desc
  limit 1
  for share;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_LEAD_TIME_NOT_ACCEPTED';
  end if;
  if v_acceptance_rule.max_total_quantity is not null
    and v_total_quantity > v_acceptance_rule.max_total_quantity
  then
    raise exception using errcode = 'P0001', message = 'ORDER_QUANTITY_LIMIT_EXCEEDED';
  end if;

  v_order_total := v_subtotal + v_quote.amount::bigint;
  if v_order_total > 2147483647 then
    raise exception using errcode = 'P0001', message = 'ORDER_TOTAL_OUT_OF_RANGE';
  end if;
  v_order_currency := v_quote.currency;
  v_acceptance_rule_snapshot := jsonb_build_object(
    'id', v_acceptance_rule.id,
    'leadTimeMinMinutes', v_acceptance_rule.lead_time_min_minutes,
    'leadTimeMaxMinutes', v_acceptance_rule.lead_time_max_minutes,
    'maxTotalQuantity', v_acceptance_rule.max_total_quantity
  );

  insert into public.orders (
    tenant_id, store_id, delivery_quote_id, public_reference,
    customer_name, customer_email, customer_phone, delivery_address,
    delivery_address_fingerprint, requested_delivery_at, total_quantity,
    acceptance_rule_snapshot, order_status, preparation_status, subtotal,
    tax_total, provider_delivery_quote_amount, customer_delivery_fee,
    delivery_quote_expires_at, total, currency, calculation_version
  )
  values (
    v_tenant_id, p_store_id, p_delivery_quote_id, p_public_reference,
    p_customer_name, p_customer_email, p_customer_phone, p_delivery_address,
    p_delivery_address_fingerprint, p_requested_delivery_at, v_total_quantity::integer,
    v_acceptance_rule_snapshot, 'pending_payment', 'not_started', v_subtotal::integer,
    v_tax_total::integer, v_quote.amount, v_quote.amount,
    v_quote.expires_at, v_order_total::integer, v_order_currency, 'jpy_tax_inclusive_v1'
  )
  returning id into v_order_id;

  for v_item in select item.value from jsonb_array_elements(v_priced_items) as item(value)
  loop
    insert into public.order_items (
      tenant_id, store_id, order_id, product_id, product_name_snapshot,
      unit_price_snapshot, tax_rate_basis_points_snapshot, tax_amount_snapshot,
      quantity, options_snapshot, line_total
    )
    values (
      v_tenant_id,
      p_store_id,
      v_order_id,
      (v_item ->> 'product_id')::uuid,
      v_item ->> 'product_name',
      (v_item ->> 'unit_price')::integer,
      (v_item ->> 'tax_rate_basis_points')::integer,
      (v_item ->> 'tax_amount')::integer,
      (v_item ->> 'quantity')::integer,
      v_item -> 'options',
      (v_item ->> 'line_total')::integer
    );
  end loop;

  insert into public.payments (
    tenant_id, store_id, order_id, provider, status, amount, currency
  )
  values (
    v_tenant_id, p_store_id, v_order_id, p_payment_provider,
    'pending', v_order_total::integer, v_order_currency
  )
  returning id into v_payment_id;

  update public.delivery_quotes as quote
  set used_at = v_now
  where quote.id = p_delivery_quote_id
    and quote.used_at is null;

  if not found then
    raise exception using errcode = 'P0001', message = 'DELIVERY_QUOTE_ALREADY_USED';
  end if;

  insert into public.order_access_tokens (
    tenant_id, store_id, order_id, token_hash, expires_at
  )
  values (
    v_tenant_id, p_store_id, v_order_id,
    p_order_access_token_hash, p_order_access_token_expires_at
  );

  return query select v_order_id, v_payment_id;
end;
$$;

comment on function public.create_order(
  uuid, uuid, text, text, text, text, jsonb, text, timestamptz,
  jsonb, text, text, timestamptz
) is
  'Creates an order, item snapshots, pending payment, and access token atomically while consuming one trusted delivery quote.';

revoke all on function public.create_order(
  uuid, uuid, text, text, text, text, jsonb, text, timestamptz,
  jsonb, text, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.create_order(
  uuid, uuid, text, text, text, text, jsonb, text, timestamptz,
  jsonb, text, text, timestamptz
) to service_role;

commit;
