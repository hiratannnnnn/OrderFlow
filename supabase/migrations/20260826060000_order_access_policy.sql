begin;

alter table public.order_access_tokens
  add column purpose text not null default 'checkout_session'
  check (purpose in ('checkout_session', 'email_link'));

comment on column public.order_access_tokens.purpose is
  'Separates checkout browser sessions from links delivered by email.';

drop function public.exchange_order_access_token(text, text);

alter table public.order_access_tokens drop column exchanged_at;

create or replace function app_private.rotate_order_access_token(
  p_store_id uuid,
  p_order_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant_id uuid;
begin
  select orders.tenant_id
  into v_tenant_id
  from public.orders
  where orders.store_id = p_store_id
    and orders.id = p_order_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;

  update public.order_access_tokens as token
  set revoked_at = transaction_timestamp()
  where token.store_id = p_store_id
    and token.order_id = p_order_id
    and token.purpose = 'checkout_session'
    and token.revoked_at is null;

  insert into public.order_access_tokens (
    tenant_id, store_id, order_id, token_hash, purpose, expires_at
  ) values (
    v_tenant_id, p_store_id, p_order_id, p_token_hash,
    'checkout_session', p_expires_at
  );
end;
$$;

create function public.validate_order_email_access_token(
  p_public_reference text,
  p_token_hash text
)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_expires_at timestamptz;
begin
  select token.expires_at
  into v_expires_at
  from public.order_access_tokens as token
  join public.orders as orders
    on orders.tenant_id = token.tenant_id
    and orders.store_id = token.store_id
    and orders.id = token.order_id
  where orders.public_reference = p_public_reference
    and token.token_hash = p_token_hash
    and token.purpose = 'email_link'
    and token.revoked_at is null
    and token.expires_at > statement_timestamp();

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_ACCESS_DENIED';
  end if;

  return v_expires_at;
end;
$$;

comment on function public.validate_order_email_access_token(text, text) is
  'Validates a reusable, read-only email access link without consuming it.';

revoke all on function public.validate_order_email_access_token(text, text)
  from public, anon, authenticated;
grant execute on function public.validate_order_email_access_token(text, text)
  to service_role;

commit;
