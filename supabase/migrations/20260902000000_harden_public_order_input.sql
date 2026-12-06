begin;

alter table public.orders
  add constraint orders_customer_phone_contactable_check check (
    customer_phone ~ '^\+?[0-9 ()-]+$'
    and char_length(regexp_replace(customer_phone, '[^0-9]', '', 'g')) between 8 and 15
  );

create or replace function app_private.assert_public_order_items(p_items jsonb)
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

  if exists (
    select 1
    from jsonb_array_elements(p_items) as item(value)
    group by item.value ->> 'product_id'
    having count(*) > 1
  ) then
    raise exception using errcode = 'P0001', message = 'ORDER_ITEMS_INVALID';
  end if;
end;
$$;

comment on function app_private.assert_public_order_items(jsonb) is
  'Rejects untrusted option data, unknown fields, and duplicate products before checkout side effects.';

commit;
