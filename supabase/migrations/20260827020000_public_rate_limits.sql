begin;

create table app_private.public_rate_limit_buckets (
  scope text not null check (
    scope in ('delivery_quote', 'checkout', 'order_status', 'order_access')
  ),
  key_hash text not null check (key_hash ~ '^[A-Za-z0-9_-]{43}$'),
  request_count integer not null check (request_count > 0),
  window_started_at timestamptz not null,
  expires_at timestamptz not null,
  primary key (scope, key_hash),
  check (expires_at > window_started_at)
);

create index public_rate_limit_buckets_expiry_idx
  on app_private.public_rate_limit_buckets (expires_at);

revoke all on table app_private.public_rate_limit_buckets
  from public, anon, authenticated;

create function public.consume_public_rate_limit(
  p_scope text,
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now constant timestamptz := transaction_timestamp();
  v_bucket app_private.public_rate_limit_buckets%rowtype;
begin
  if p_scope is null
    or p_scope not in ('delivery_quote', 'checkout', 'order_status', 'order_access')
    or p_key_hash is null
    or p_key_hash !~ '^[A-Za-z0-9_-]{43}$'
    or p_limit is null
    or p_limit not between 1 and 10000
    or p_window_seconds is null
    or p_window_seconds not between 1 and 3600
  then
    raise exception using errcode = 'P0001', message = 'RATE_LIMIT_REQUEST_INVALID';
  end if;

  insert into app_private.public_rate_limit_buckets as bucket (
    scope, key_hash, request_count, window_started_at, expires_at
  )
  values (
    p_scope, p_key_hash, 1, v_now,
    v_now + make_interval(secs => p_window_seconds)
  )
  on conflict (scope, key_hash) do update
  set request_count = case
        when bucket.expires_at <= v_now then 1
        else least(bucket.request_count::bigint + 1, 2147483647)::integer
      end,
      window_started_at = case
        when bucket.expires_at <= v_now then v_now
        else bucket.window_started_at
      end,
      expires_at = case
        when bucket.expires_at <= v_now
          then v_now + make_interval(secs => p_window_seconds)
        else bucket.expires_at
      end
  returning * into v_bucket;

  return jsonb_build_object(
    'allowed', v_bucket.request_count <= p_limit,
    'remaining', greatest(p_limit - v_bucket.request_count, 0),
    'retry_after_seconds', greatest(
      1,
      ceil(extract(epoch from v_bucket.expires_at - v_now))::integer
    )
  );
end;
$$;

comment on function public.consume_public_rate_limit(text, text, integer, integer) is
  'Atomically consumes a fixed-window public API allowance using only an opaque HMAC key.';

revoke all on function public.consume_public_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_public_rate_limit(text, text, integer, integer)
  to service_role;

commit;
