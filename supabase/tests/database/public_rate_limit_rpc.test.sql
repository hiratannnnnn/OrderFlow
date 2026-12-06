begin;

select plan(16);

select has_table(
  'app_private', 'public_rate_limit_buckets',
  'private public rate-limit bucket table exists'
);
select has_function(
  'public', 'consume_public_rate_limit',
  array['text', 'text', 'integer', 'integer'],
  'public rate-limit consume function exists'
);
select ok(
  not has_function_privilege(
    'anon', 'public.consume_public_rate_limit(text,text,integer,integer)', 'EXECUTE'
  ),
  'anonymous clients cannot consume rate limits directly'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.consume_public_rate_limit(text,text,integer,integer)', 'EXECUTE'
  ),
  'authenticated clients cannot consume rate limits directly'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.consume_public_rate_limit(text,text,integer,integer)', 'EXECUTE'
  ),
  'the service role can consume rate limits'
);
select ok(
  not has_table_privilege(
    'service_role', 'app_private.public_rate_limit_buckets', 'SELECT'
  ),
  'the service role cannot read rate-limit keys directly'
);

select is(
  public.consume_public_rate_limit(
    'checkout', repeat('a', 43), 2, 60
  )->>'allowed',
  'true',
  'the first request is allowed'
);
select is(
  public.consume_public_rate_limit(
    'checkout', repeat('a', 43), 2, 60
  )->>'remaining',
  '0',
  'the second request consumes the remaining allowance'
);
select is(
  public.consume_public_rate_limit(
    'checkout', repeat('a', 43), 2, 60
  )->>'allowed',
  'false',
  'a request over the limit is rejected'
);
select ok(
  (public.consume_public_rate_limit(
    'checkout', repeat('a', 43), 2, 60
  )->>'retry_after_seconds')::integer between 1 and 60,
  'a rejected request has a bounded retry delay'
);
select is(
  public.consume_public_rate_limit(
    'order_status', repeat('a', 43), 1, 60
  )->>'allowed',
  'true',
  'scopes have independent buckets'
);
select is(
  public.consume_public_rate_limit(
    'checkout', repeat('b', 43), 1, 60
  )->>'allowed',
  'true',
  'opaque keys have independent buckets'
);
select is(
  public.consume_public_rate_limit(
    'admin_auth', repeat('c', 43), 5, 60
  )->>'remaining',
  '4',
  'admin authentication has a dedicated bucket scope'
);

update app_private.public_rate_limit_buckets
set window_started_at = now() - interval '2 minutes',
    expires_at = now() - interval '1 minute'
where scope = 'checkout' and key_hash = repeat('a', 43);
select is(
  public.consume_public_rate_limit(
    'checkout', repeat('a', 43), 2, 60
  )->>'remaining',
  '1',
  'an expired bucket resets atomically'
);
select throws_ok(
  $$select public.consume_public_rate_limit('unknown', repeat('a', 43), 2, 60)$$,
  'P0001', 'RATE_LIMIT_REQUEST_INVALID',
  'unknown scopes are rejected'
);
select throws_ok(
  $$select public.consume_public_rate_limit('checkout', 'raw-ip', 2, 60)$$,
  'P0001', 'RATE_LIMIT_REQUEST_INVALID',
  'non-opaque keys are rejected'
);

select * from finish();
rollback;
