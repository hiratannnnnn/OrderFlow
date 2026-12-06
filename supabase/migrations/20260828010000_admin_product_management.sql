begin;

create function public.list_admin_products(p_store_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := statement_timestamp();
  v_products jsonb;
  v_tax_rules jsonb;
begin
  if p_store_id is null or not app_private.can_access_store(p_store_id) then
    raise exception using errcode = 'P0001', message = 'STORE_ACCESS_DENIED';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', product.id,
        'name', product.name,
        'description', product.description,
        'image_path', product.image_path,
        'availability_status', product.availability_status,
        'publication_status', product.publication_status,
        'display_order', product.display_order,
        'current_price', case
          when price.id is null then null
          else jsonb_build_object(
            'amount', price.amount,
            'currency', price.currency,
            'tax_rule_id', price.tax_rule_id,
            'tax_rate_basis_points', tax_rule.rate_basis_points,
            'effective_from', price.effective_from
          )
        end,
        'created_at', product.created_at,
        'updated_at', product.updated_at
      )
      order by product.display_order, product.id
    ),
    '[]'::jsonb
  )
  into v_products
  from public.products as product
  left join lateral (
    select candidate.*
    from public.product_prices as candidate
    where candidate.tenant_id = product.tenant_id
      and candidate.store_id = product.store_id
      and candidate.product_id = product.id
      and candidate.effective_from <= v_now
      and (candidate.effective_until is null or candidate.effective_until > v_now)
    order by candidate.effective_from desc, candidate.id desc
    limit 1
  ) as price on true
  left join public.tax_rules as tax_rule
    on tax_rule.tenant_id = price.tenant_id
    and tax_rule.store_id = price.store_id
    and tax_rule.id = price.tax_rule_id
  where product.store_id = p_store_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', tax_rule.id,
        'code', tax_rule.code,
        'rate_basis_points', tax_rule.rate_basis_points
      )
      order by tax_rule.rate_basis_points, tax_rule.code, tax_rule.id
    ),
    '[]'::jsonb
  )
  into v_tax_rules
  from public.tax_rules as tax_rule
  where tax_rule.store_id = p_store_id
    and tax_rule.pricing_mode = 'tax_inclusive'
    and tax_rule.effective_from <= v_now
    and (tax_rule.effective_until is null or tax_rule.effective_until > v_now);

  return jsonb_build_object(
    'products', v_products,
    'tax_rules', v_tax_rules
  );
end;
$$;

create function public.save_admin_product(
  p_store_id uuid,
  p_product_id uuid,
  p_actor_user_id uuid,
  p_request_id text,
  p_request_hash text,
  p_name text,
  p_description text,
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
  v_now constant timestamptz := statement_timestamp();
  v_scope constant text := 'admin_product:' || p_store_id::text;
  v_claimed_count integer;
  v_record public.idempotency_records%rowtype;
  v_tenant_id uuid;
  v_product public.products%rowtype;
  v_price public.product_prices%rowtype;
  v_tax_rate integer;
  v_next_price_at timestamptz;
  v_response jsonb;
  v_action text;
begin
  if p_store_id is null
    or p_actor_user_id is null
    or p_request_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$'
    or p_request_hash !~ '^[A-Za-z0-9_-]{43}$'
    or p_name is null
    or char_length(btrim(p_name)) not between 1 and 200
    or p_description is null
    or char_length(p_description) > 5000
    or p_availability_status not in ('available', 'sold_out', 'suspended')
    or p_publication_status not in ('draft', 'published', 'archived')
    or p_display_order is null
    or p_display_order < 0
    or p_amount is null
    or p_amount < 0
    or p_tax_rule_id is null
  then
    raise exception using errcode = 'P0001', message = 'ADMIN_PRODUCT_INPUT_INVALID';
  end if;

  if not exists (
    select 1
    from public.admin_memberships as membership
    where membership.store_id = p_store_id
      and membership.user_id = p_actor_user_id
      and membership.is_active
  ) then
    raise exception using errcode = 'P0001', message = 'ADMIN_ACTOR_FORBIDDEN';
  end if;

  insert into public.idempotency_records (
    scope, idempotency_key, request_hash, status, locked_until
  ) values (
    v_scope, p_request_id, p_request_hash, 'processing', v_now + interval '2 minutes'
  )
  on conflict (scope, idempotency_key) do nothing;
  get diagnostics v_claimed_count = row_count;

  select record.*
  into v_record
  from public.idempotency_records as record
  where record.scope = v_scope
    and record.idempotency_key = p_request_id
  for update;

  if v_record.request_hash <> p_request_hash then
    raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_KEY_REUSED';
  end if;
  if v_claimed_count = 0 then
    if v_record.status = 'completed' then
      return v_record.response_body;
    end if;
    raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_REQUEST_IN_PROGRESS';
  end if;

  select store.tenant_id
  into v_tenant_id
  from public.stores as store
  where store.id = p_store_id;

  select tax_rule.rate_basis_points
  into v_tax_rate
  from public.tax_rules as tax_rule
  where tax_rule.tenant_id = v_tenant_id
    and tax_rule.store_id = p_store_id
    and tax_rule.id = p_tax_rule_id
    and tax_rule.pricing_mode = 'tax_inclusive'
    and tax_rule.effective_from <= v_now
    and (tax_rule.effective_until is null or tax_rule.effective_until > v_now);

  if not found then
    raise exception using errcode = 'P0001', message = 'TAX_RULE_NOT_AVAILABLE';
  end if;

  if p_product_id is null then
    insert into public.products (
      tenant_id, store_id, name, description, availability_status,
      publication_status, display_order
    ) values (
      v_tenant_id, p_store_id, btrim(p_name), p_description,
      p_availability_status, p_publication_status, p_display_order
    )
    returning * into v_product;
    v_action := 'product.created';
  else
    update public.products as product
    set
      name = btrim(p_name),
      description = p_description,
      availability_status = p_availability_status,
      publication_status = p_publication_status,
      display_order = p_display_order
    where product.tenant_id = v_tenant_id
      and product.store_id = p_store_id
      and product.id = p_product_id
    returning product.* into v_product;

    if not found then
      raise exception using errcode = 'P0001', message = 'PRODUCT_NOT_FOUND';
    end if;
    v_action := 'product.updated';
  end if;

  select candidate.*
  into v_price
  from public.product_prices as candidate
  where candidate.tenant_id = v_tenant_id
    and candidate.store_id = p_store_id
    and candidate.product_id = v_product.id
    and candidate.effective_from <= v_now
    and (candidate.effective_until is null or candidate.effective_until > v_now)
  order by candidate.effective_from desc, candidate.id desc
  limit 1
  for update;

  if not found
    or v_price.amount <> p_amount
    or v_price.currency <> 'JPY'
    or v_price.tax_rule_id <> p_tax_rule_id
  then
    if v_price.id is not null then
      update public.product_prices as price
      set effective_until = v_now
      where price.id = v_price.id;
    end if;

    select min(future_price.effective_from)
    into v_next_price_at
    from public.product_prices as future_price
    where future_price.tenant_id = v_tenant_id
      and future_price.store_id = p_store_id
      and future_price.product_id = v_product.id
      and future_price.effective_from > v_now;

    insert into public.product_prices (
      tenant_id, store_id, product_id, tax_rule_id, amount, currency,
      effective_from, effective_until
    ) values (
      v_tenant_id, p_store_id, v_product.id, p_tax_rule_id, p_amount, 'JPY',
      v_now, v_next_price_at
    )
    returning * into v_price;
  end if;

  insert into public.audit_logs (
    tenant_id, store_id, actor_user_id, action, resource_type,
    resource_id, request_id, metadata
  ) values (
    v_tenant_id, p_store_id, p_actor_user_id, v_action, 'product',
    v_product.id::text, p_request_id, '{}'::jsonb
  );

  v_response := jsonb_build_object(
    'id', v_product.id,
    'name', v_product.name,
    'description', v_product.description,
    'image_path', v_product.image_path,
    'availability_status', v_product.availability_status,
    'publication_status', v_product.publication_status,
    'display_order', v_product.display_order,
    'current_price', jsonb_build_object(
      'amount', v_price.amount,
      'currency', v_price.currency,
      'tax_rule_id', v_price.tax_rule_id,
      'tax_rate_basis_points', v_tax_rate,
      'effective_from', v_price.effective_from
    ),
    'created_at', v_product.created_at,
    'updated_at', v_product.updated_at
  );

  update public.idempotency_records as record
  set
    status = 'completed',
    response_status = case when p_product_id is null then 201 else 200 end,
    response_body = v_response,
    completed_at = v_now,
    locked_until = v_now
  where record.id = v_record.id;

  return v_response;
end;
$$;

comment on function public.list_admin_products(uuid) is
  'Returns all products and current tax-inclusive pricing for an active store member.';
comment on function public.save_admin_product(
  uuid, uuid, uuid, text, text, text, text, text, text, integer, integer, uuid
) is
  'Idempotently creates or updates a product and its current price after active membership verification.';

revoke all on function public.list_admin_products(uuid)
  from public, anon, service_role;
grant execute on function public.list_admin_products(uuid)
  to authenticated;

revoke all on function public.save_admin_product(
  uuid, uuid, uuid, text, text, text, text, text, text, integer, integer, uuid
) from public, anon, authenticated;
grant execute on function public.save_admin_product(
  uuid, uuid, uuid, text, text, text, text, text, text, integer, integer, uuid
) to service_role;

commit;
