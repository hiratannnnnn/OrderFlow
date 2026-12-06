begin;

create function public.get_public_menu(p_store_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := statement_timestamp();
  v_store_id uuid;
  v_store_name text;
  v_items jsonb;
begin
  select store.id, store.name
  into v_store_id, v_store_name
  from public.stores as store
  where store.slug = p_store_slug;

  if not found then
    raise exception using errcode = 'P0001', message = 'STORE_NOT_FOUND';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', product.id,
        'product_name', product.name,
        'description', product.description,
        'image_path', product.image_path,
        'display_order', product.display_order,
        'unit_price', price.amount,
        'currency', price.currency,
        'tax_rate_basis_points', tax_rule.rate_basis_points
      )
      order by product.display_order, product.id
    ),
    '[]'::jsonb
  )
  into v_items
  from public.products as product
  join public.product_prices as price
    on price.tenant_id = product.tenant_id
    and price.store_id = product.store_id
    and price.product_id = product.id
    and price.effective_from <= v_now
    and (price.effective_until is null or price.effective_until > v_now)
  join public.tax_rules as tax_rule
    on tax_rule.tenant_id = price.tenant_id
    and tax_rule.store_id = price.store_id
    and tax_rule.id = price.tax_rule_id
    and tax_rule.effective_from <= v_now
    and (tax_rule.effective_until is null or tax_rule.effective_until > v_now)
    and tax_rule.pricing_mode = 'tax_inclusive'
  where product.store_id = v_store_id
    and product.publication_status = 'published'
    and product.availability_status = 'available';

  return jsonb_build_object(
    'store_id', v_store_id,
    'store_slug', p_store_slug,
    'store_name', v_store_name,
    'items', v_items
  );
end;
$$;

comment on function public.get_public_menu(text) is
  'Returns the currently published, available, and priced menu for one public store slug.';

revoke all on function public.get_public_menu(text) from public, anon, authenticated;
grant execute on function public.get_public_menu(text) to service_role;

commit;
