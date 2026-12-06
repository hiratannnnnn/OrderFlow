begin;

create or replace function public.get_public_menu(p_store_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := statement_timestamp();
  v_payload jsonb;
  v_items jsonb;
  v_acceptance_rules jsonb;
  v_store_id uuid;
begin
  v_payload := app_private.get_public_menu_core(p_store_slug);
  v_store_id := (v_payload ->> 'store_id')::uuid;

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
  from jsonb_array_elements(v_payload -> 'items')
    with ordinality as item(value, ordinality)
  join public.products as product
    on product.id = (item.value ->> 'product_id')::uuid;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'lead_time_min_minutes', rule.lead_time_min_minutes,
        'lead_time_max_minutes', rule.lead_time_max_minutes,
        'max_total_quantity', rule.max_total_quantity
      )
      order by rule.lead_time_min_minutes, rule.id
    ),
    '[]'::jsonb
  )
  into v_acceptance_rules
  from public.order_acceptance_rules as rule
  where rule.store_id = v_store_id
    and rule.effective_from <= v_now
    and (rule.effective_until is null or rule.effective_until > v_now);

  return jsonb_set(
    jsonb_set(v_payload, '{items}', v_items, false),
    '{acceptance_rules}', v_acceptance_rules, true
  );
end;
$$;

comment on function public.get_public_menu(text) is
  'Returns published menu items and current non-sensitive order acceptance limits for early customer guidance.';
revoke all on function public.get_public_menu(text)
  from public, anon, authenticated;
grant execute on function public.get_public_menu(text) to service_role;

commit;
