begin;

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
) values (
  'product-images',
  'product-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function public.set_admin_product_image(
  p_store_id uuid,
  p_product_id uuid,
  p_actor_user_id uuid,
  p_request_id text,
  p_image_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant_id uuid;
  v_old_image_path text;
  v_updated_at timestamptz;
begin
  if p_store_id is null
    or p_product_id is null
    or p_actor_user_id is null
    or p_request_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$'
    or (
      p_image_path is not null
      and p_image_path !~ (
        '^' || p_store_id::text || '/' || p_product_id::text ||
        '/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
      )
    )
  then
    raise exception using errcode = 'P0001', message = 'ADMIN_PRODUCT_IMAGE_INPUT_INVALID';
  end if;

  select membership.tenant_id
  into v_tenant_id
  from public.admin_memberships as membership
  where membership.store_id = p_store_id
    and membership.user_id = p_actor_user_id
    and membership.is_active;

  if not found then
    raise exception using errcode = 'P0001', message = 'ADMIN_ACTOR_FORBIDDEN';
  end if;

  select product.image_path
  into v_old_image_path
  from public.products as product
  where product.tenant_id = v_tenant_id
    and product.store_id = p_store_id
    and product.id = p_product_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'PRODUCT_NOT_FOUND';
  end if;

  if v_old_image_path is not distinct from p_image_path then
    select product.updated_at
    into v_updated_at
    from public.products as product
    where product.id = p_product_id;

    return jsonb_build_object(
      'image_path', p_image_path,
      'old_image_path', v_old_image_path,
      'updated_at', v_updated_at
    );
  end if;

  update public.products as product
  set image_path = p_image_path
  where product.tenant_id = v_tenant_id
    and product.store_id = p_store_id
    and product.id = p_product_id
  returning product.updated_at into v_updated_at;

  insert into public.audit_logs (
    tenant_id, store_id, actor_user_id, action, resource_type,
    resource_id, request_id, metadata
  ) values (
    v_tenant_id, p_store_id, p_actor_user_id, 'product.updated', 'product',
    p_product_id::text, p_request_id, '{}'::jsonb
  );

  return jsonb_build_object(
    'image_path', p_image_path,
    'old_image_path', v_old_image_path,
    'updated_at', v_updated_at
  );
end;
$$;

comment on function public.set_admin_product_image(uuid, uuid, uuid, text, text) is
  'Updates a product image reference after active membership verification; the file itself remains in private Storage.';

revoke all on function public.set_admin_product_image(uuid, uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.set_admin_product_image(uuid, uuid, uuid, text, text)
  to service_role;

commit;
