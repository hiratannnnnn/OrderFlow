begin;

create function public.exchange_order_access_token(
  p_public_reference text,
  p_token_hash text
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expires_at timestamptz;
begin
  update public.order_access_tokens as token
  set exchanged_at = statement_timestamp()
  from public.orders as orders
  where orders.tenant_id = token.tenant_id
    and orders.store_id = token.store_id
    and orders.id = token.order_id
    and orders.public_reference = p_public_reference
    and token.token_hash = p_token_hash
    and token.revoked_at is null
    and token.exchanged_at is null
    and token.expires_at > statement_timestamp()
  returning token.expires_at into v_expires_at;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_ACCESS_DENIED';
  end if;

  return v_expires_at;
end;
$$;

comment on function public.exchange_order_access_token(text, text) is
  'Atomically claims a one-time customer access link and returns its cookie expiry.';

revoke all on function public.exchange_order_access_token(text, text)
  from public, anon, authenticated;
grant execute on function public.exchange_order_access_token(text, text)
  to service_role;

commit;
