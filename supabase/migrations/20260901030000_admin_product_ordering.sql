begin;

create function public.reorder_admin_products(
  p_store_id uuid,
  p_actor_user_id uuid,
  p_request_id text,
  p_request_hash text,
  p_product_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := statement_timestamp();
  v_scope constant text := 'admin_product_order:' || p_store_id::text;
  v_claimed_count integer;
  v_input_count integer;
  v_unique_count integer;
  v_store_count integer;
  v_matched_count integer;
  v_tenant_id uuid;
  v_record public.idempotency_records%rowtype;
  v_response jsonb;
begin
  v_input_count := cardinality(p_product_ids);
  if p_store_id is null
    or p_actor_user_id is null
    or p_request_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$'
    or p_request_hash !~ '^[A-Za-z0-9_-]{43}$'
    or v_input_count is null
    or v_input_count not between 1 and 1000
    or array_position(p_product_ids, null) is not null
  then
    raise exception using errcode = 'P0001', message = 'ADMIN_PRODUCT_ORDER_INPUT_INVALID';
  end if;

  select count(distinct requested.product_id)::integer
  into v_unique_count
  from unnest(p_product_ids) as requested(product_id);

  if v_unique_count <> v_input_count then
    raise exception using errcode = 'P0001', message = 'ADMIN_PRODUCT_ORDER_INPUT_INVALID';
  end if;

  select store.tenant_id
  into v_tenant_id
  from public.stores as store
  join public.admin_memberships as membership
    on membership.tenant_id = store.tenant_id
    and membership.store_id = store.id
    and membership.user_id = p_actor_user_id
    and membership.is_active
  where store.id = p_store_id;

  if not found then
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

  select count(*)::integer
  into v_store_count
  from public.products as product
  where product.tenant_id = v_tenant_id
    and product.store_id = p_store_id;

  select count(*)::integer
  into v_matched_count
  from public.products as product
  where product.tenant_id = v_tenant_id
    and product.store_id = p_store_id
    and product.id = any(p_product_ids);

  if v_store_count <> v_input_count or v_matched_count <> v_input_count then
    raise exception using errcode = 'P0001', message = 'PRODUCT_ORDER_STALE';
  end if;

  update public.products as product
  set
    display_order = requested.ordinality::integer,
    updated_at = v_now
  from unnest(p_product_ids) with ordinality as requested(product_id, ordinality)
  where product.tenant_id = v_tenant_id
    and product.store_id = p_store_id
    and product.id = requested.product_id;

  select jsonb_build_object(
    'products', coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', product.id,
          'display_order', product.display_order
        ) order by product.display_order, product.id
      ),
      '[]'::jsonb
    )
  )
  into v_response
  from public.products as product
  where product.tenant_id = v_tenant_id
    and product.store_id = p_store_id;

  insert into public.audit_logs (
    tenant_id, store_id, actor_user_id, action, resource_type,
    resource_id, request_id, metadata
  ) values (
    v_tenant_id, p_store_id, p_actor_user_id, 'product.reordered',
    'product_catalog', p_store_id::text, p_request_id,
    '{}'::jsonb
  );

  update public.idempotency_records as record
  set
    status = 'completed',
    response_status = 200,
    response_body = v_response,
    completed_at = v_now,
    locked_until = v_now
  where record.id = v_record.id;

  return v_response;
end;
$$;

comment on function public.reorder_admin_products(uuid, uuid, text, text, uuid[]) is
  'Atomically replaces the complete product display order after active membership and stale-catalog checks.';

revoke all on function public.reorder_admin_products(uuid, uuid, text, text, uuid[])
  from public, anon, authenticated;
grant execute on function public.reorder_admin_products(uuid, uuid, text, text, uuid[])
  to service_role;

commit;
