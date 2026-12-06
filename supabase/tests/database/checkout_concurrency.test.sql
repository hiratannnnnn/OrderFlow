\set ON_ERROR_STOP on

-- Test-only sessions reconnect through the local Supabase port from config.toml.
-- No hosted database credentials or external provider calls are used here.
create extension if not exists dblink with schema extensions;

create schema checkout_concurrency_test;
revoke all on schema checkout_concurrency_test from public;

create table checkout_concurrency_test.runs (
  id uuid primary key,
  tenant_id uuid not null,
  store_id uuid not null,
  store_slug text not null,
  product_id uuid not null,
  requested_delivery_at timestamptz not null,
  quote_same_payload uuid not null,
  quote_different_payload uuid not null,
  quote_shared uuid not null,
  quote_retry uuid not null,
  quote_rollback uuid not null,
  retry_order_id uuid,
  retry_payment_id uuid
);

create table checkout_concurrency_test.worker_results (
  run_id uuid not null references checkout_concurrency_test.runs(id) on delete cascade,
  scenario text not null,
  worker text not null,
  context jsonb,
  error_state text,
  error_message text,
  primary key (run_id, scenario, worker)
);

create function checkout_concurrency_test.setup_run()
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_run_id constant uuid := gen_random_uuid();
  v_compact constant text := replace(v_run_id::text, '-', '');
  v_tenant_id constant uuid := gen_random_uuid();
  v_store_id constant uuid := gen_random_uuid();
  v_product_id constant uuid := gen_random_uuid();
  v_tax_rule_id constant uuid := gen_random_uuid();
  v_requested_delivery_at constant timestamptz := clock_timestamp() + interval '2 hours';
  v_quote_same_payload constant uuid := gen_random_uuid();
  v_quote_different_payload constant uuid := gen_random_uuid();
  v_quote_shared constant uuid := gen_random_uuid();
  v_quote_retry constant uuid := gen_random_uuid();
  v_quote_rollback constant uuid := gen_random_uuid();
  v_store_slug constant text := 'checkout-concurrency-' || left(v_compact, 20);
begin
  insert into checkout_concurrency_test.runs (
    id, tenant_id, store_id, store_slug, product_id, requested_delivery_at,
    quote_same_payload, quote_different_payload, quote_shared, quote_retry,
    quote_rollback
  ) values (
    v_run_id, v_tenant_id, v_store_id, v_store_slug, v_product_id,
    v_requested_delivery_at, v_quote_same_payload, v_quote_different_payload,
    v_quote_shared, v_quote_retry, v_quote_rollback
  );

  insert into public.tenants (id, name)
  values (v_tenant_id, 'Checkout concurrency tenant');

  insert into public.stores (id, tenant_id, slug, name, time_zone)
  values (
    v_store_id, v_tenant_id, v_store_slug,
    'Checkout concurrency store', 'Asia/Tokyo'
  );

  insert into public.products (
    id, tenant_id, store_id, name, availability_status, publication_status,
    display_order
  ) values (
    v_product_id, v_tenant_id, v_store_id, 'Concurrency cream puff',
    'available', 'published', 0
  );

  insert into public.tax_rules (
    id, tenant_id, store_id, code, rate_basis_points, pricing_mode,
    effective_from, effective_until
  ) values (
    v_tax_rule_id, v_tenant_id, v_store_id, 'concurrency_food', 800,
    'tax_inclusive', clock_timestamp() - interval '1 day',
    clock_timestamp() + interval '1 day'
  );

  insert into public.product_prices (
    tenant_id, store_id, product_id, tax_rule_id, amount, currency,
    effective_from, effective_until
  ) values (
    v_tenant_id, v_store_id, v_product_id, v_tax_rule_id, 500, 'JPY',
    clock_timestamp() - interval '1 day', clock_timestamp() + interval '1 day'
  );

  insert into public.order_acceptance_rules (
    tenant_id, store_id, lead_time_min_minutes, lead_time_max_minutes,
    max_total_quantity, effective_from, effective_until
  ) values (
    v_tenant_id, v_store_id, 60, 240, 5,
    clock_timestamp() - interval '1 day', clock_timestamp() + interval '1 day'
  );

  insert into public.delivery_quotes (
    id, tenant_id, store_id, provider, provider_quote_id,
    address_fingerprint, amount, currency, quoted_at, expires_at,
    requested_delivery_at
  )
  select
    quote.id, v_tenant_id, v_store_id, 'fake_delivery',
    'checkout-concurrency-' || v_compact || '-' || quote.slot,
    repeat('a', 43), 1000, 'JPY', clock_timestamp() - interval '1 minute',
    clock_timestamp() + interval '10 minutes', v_requested_delivery_at
  from (
    values
      (v_quote_same_payload, 'same-payload'),
      (v_quote_different_payload, 'different-payload'),
      (v_quote_shared, 'shared-quote'),
      (v_quote_retry, 'retry'),
      (v_quote_rollback, 'rollback')
  ) as quote(id, slot);

  return v_run_id;
end;
$$;

create function checkout_concurrency_test.run_checkout(
  p_run_id uuid,
  p_scenario text,
  p_worker text,
  p_idempotency_key text,
  p_request_hash text,
  p_quote_slot text,
  p_public_reference text,
  p_payment_provider text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_run checkout_concurrency_test.runs%rowtype;
  v_quote_id uuid;
  v_context jsonb;
  v_error_state text;
  v_error_message text;
begin
  select run.* into strict v_run
  from checkout_concurrency_test.runs as run
  where run.id = p_run_id;

  v_quote_id := case p_quote_slot
    when 'same_payload' then v_run.quote_same_payload
    when 'different_payload' then v_run.quote_different_payload
    when 'shared' then v_run.quote_shared
    when 'retry' then v_run.quote_retry
    when 'rollback' then v_run.quote_rollback
    else null
  end;

  if v_quote_id is null then
    raise exception 'unknown quote slot: %', p_quote_slot;
  end if;

  begin
    v_context := public.begin_checkout(
      v_run.store_slug,
      p_idempotency_key,
      p_request_hash,
      v_quote_id,
      p_public_reference,
      'Concurrency customer',
      'checkout-concurrency@example.invalid',
      '+819000000000',
      '{"line1":"Concurrency test"}',
      repeat('a', 43),
      v_run.requested_delivery_at,
      jsonb_build_array(
        jsonb_build_object('product_id', v_run.product_id, 'quantity', 1)
      ),
      p_payment_provider,
      left(replace(p_run_id::text, '-', ''), 32)
        || left(md5(p_scenario || ':' || p_worker), 11),
      v_run.requested_delivery_at + interval '1 day'
    );
  exception
    when others then
      get stacked diagnostics
        v_error_state = returned_sqlstate,
        v_error_message = message_text;
  end;

  insert into checkout_concurrency_test.worker_results (
    run_id, scenario, worker, context, error_state, error_message
  ) values (
    p_run_id, p_scenario, p_worker, v_context, v_error_state, v_error_message
  );
end;
$$;

create function checkout_concurrency_test.run_pair(
  p_run_id uuid,
  p_scenario text,
  p_barrier_table text,
  p_key_a text,
  p_hash_a text,
  p_quote_slot_a text,
  p_reference_a text,
  p_provider_a text,
  p_key_b text,
  p_hash_b text,
  p_quote_slot_b text,
  p_reference_b text,
  p_provider_b text
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_suffix constant text := left(replace(p_run_id::text, '-', ''), 12)
    || '_' || replace(p_scenario, '-', '_');
  v_holder constant text := 'cc_holder_' || v_suffix;
  v_worker_a constant text := 'cc_a_' || v_suffix;
  v_worker_b constant text := 'cc_b_' || v_suffix;
  v_app_a constant text := 'orderflow_' || v_worker_a;
  v_app_b constant text := 'orderflow_' || v_worker_b;
  v_connection_base constant text :=
    'host=host.docker.internal port=54322 dbname=postgres user=postgres password=postgres application_name=';
  v_deadline constant timestamptz := clock_timestamp() + interval '5 seconds';
  v_barrier_observed boolean := false;
begin
  if p_barrier_table not in ('idempotency_records', 'delivery_quotes') then
    raise exception 'unsupported barrier table: %', p_barrier_table;
  end if;

  perform extensions.dblink_connect(v_holder, v_connection_base || 'orderflow_' || v_holder);
  perform extensions.dblink_connect(v_worker_a, v_connection_base || v_app_a);
  perform extensions.dblink_connect(v_worker_b, v_connection_base || v_app_b);

  perform extensions.dblink_exec(
    v_holder,
    format(
      'begin; lock table public.%I in access exclusive mode',
      p_barrier_table
    )
  );

  perform extensions.dblink_send_query(
    v_worker_a,
    format(
      'select checkout_concurrency_test.run_checkout(%L::uuid,%L,%L,%L,%L,%L,%L,%L)::text',
      p_run_id, p_scenario, 'a', p_key_a, p_hash_a, p_quote_slot_a,
      p_reference_a, p_provider_a
    )
  );
  perform extensions.dblink_send_query(
    v_worker_b,
    format(
      'select checkout_concurrency_test.run_checkout(%L::uuid,%L,%L,%L,%L,%L,%L,%L)::text',
      p_run_id, p_scenario, 'b', p_key_b, p_hash_b, p_quote_slot_b,
      p_reference_b, p_provider_b
    )
  );

  loop
    -- The lock is the barrier. This short poll only observes that both workers
    -- reached it; the deadline turns a broken harness into a deterministic failure.
    select count(*) = 2 into v_barrier_observed
    from pg_catalog.pg_stat_activity
    where application_name in (v_app_a, v_app_b)
      and wait_event_type = 'Lock';

    exit when v_barrier_observed or clock_timestamp() >= v_deadline;
    perform pg_catalog.pg_sleep(0.01);
  end loop;

  perform extensions.dblink_exec(v_holder, 'commit');
  perform result.value
  from extensions.dblink_get_result(v_worker_a) as result(value text);
  perform result.value
  from extensions.dblink_get_result(v_worker_b) as result(value text);

  perform extensions.dblink_disconnect(v_worker_a);
  perform extensions.dblink_disconnect(v_worker_b);
  perform extensions.dblink_disconnect(v_holder);

  return v_barrier_observed;
exception
  when others then
    begin
      perform extensions.dblink_exec(v_holder, 'rollback');
    exception when others then
      null;
    end;
    if v_worker_a = any(coalesce(extensions.dblink_get_connections(), array[]::text[])) then
      perform extensions.dblink_disconnect(v_worker_a);
    end if;
    if v_worker_b = any(coalesce(extensions.dblink_get_connections(), array[]::text[])) then
      perform extensions.dblink_disconnect(v_worker_b);
    end if;
    if v_holder = any(coalesce(extensions.dblink_get_connections(), array[]::text[])) then
      perform extensions.dblink_disconnect(v_holder);
    end if;
    raise;
end;
$$;

create function checkout_concurrency_test.prepare_failed_retry(p_run_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_run checkout_concurrency_test.runs%rowtype;
  v_context jsonb;
begin
  select run.* into strict v_run
  from checkout_concurrency_test.runs as run
  where run.id = p_run_id;

  v_context := public.begin_checkout(
    v_run.store_slug,
    'concurrency-retry-key',
    repeat('r', 43),
    v_run.quote_retry,
    'conc_' || left(replace(p_run_id::text, '-', ''), 20) || '_retry',
    'Concurrency customer',
    'checkout-concurrency@example.invalid',
    '+819000000000',
    '{"line1":"Concurrency test"}',
    repeat('a', 43),
    v_run.requested_delivery_at,
    jsonb_build_array(
      jsonb_build_object('product_id', v_run.product_id, 'quantity', 1)
    ),
    'fake_payment',
    repeat('r', 43),
    v_run.requested_delivery_at + interval '1 day'
  );

  perform public.fail_checkout(
    v_run.store_id,
    'concurrency-retry-key',
    repeat('r', 43),
    (v_context ->> 'payment_id')::uuid,
    'PAYMENT_PROVIDER_UNAVAILABLE'
  );

  update checkout_concurrency_test.runs
  set retry_order_id = (v_context ->> 'order_id')::uuid,
      retry_payment_id = (v_context ->> 'payment_id')::uuid
  where id = p_run_id;
end;
$$;

create function checkout_concurrency_test.cleanup_run(p_run_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_run checkout_concurrency_test.runs%rowtype;
begin
  select run.* into strict v_run
  from checkout_concurrency_test.runs as run
  where run.id = p_run_id;

  delete from public.idempotency_records
  where scope = 'checkout:' || v_run.store_id::text;
  delete from public.order_access_tokens where tenant_id = v_run.tenant_id;
  delete from public.payments where tenant_id = v_run.tenant_id;
  delete from public.order_items where tenant_id = v_run.tenant_id;
  delete from public.orders where tenant_id = v_run.tenant_id;
  delete from public.delivery_quotes where tenant_id = v_run.tenant_id;
  delete from public.product_prices where tenant_id = v_run.tenant_id;
  delete from public.order_acceptance_rules where tenant_id = v_run.tenant_id;
  delete from public.tax_rules where tenant_id = v_run.tenant_id;
  delete from public.products where tenant_id = v_run.tenant_id;
  delete from public.stores where tenant_id = v_run.tenant_id;
  delete from public.tenants where id = v_run.tenant_id;
  delete from checkout_concurrency_test.runs where id = p_run_id;
end;
$$;

select checkout_concurrency_test.setup_run() as run_id \gset
select plan(33);

select ok(
  checkout_concurrency_test.run_pair(
    :'run_id', 'same_payload', 'idempotency_records',
    'concurrency-same-key', repeat('a', 43), 'same_payload',
    'conc_' || left(replace(:'run_id', '-', ''), 20) || '_same_a', 'fake_payment',
    'concurrency-same-key', repeat('a', 43), 'same_payload',
    'conc_' || left(replace(:'run_id', '-', ''), 20) || '_same_b', 'fake_payment'
  ),
  'same-key same-payload workers reach the database lock barrier'
);
select is(
  (select count(*) from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'same_payload' and context is not null),
  1::bigint,
  'same-key same-payload concurrency grants one execute decision'
);
select is(
  (select count(*) from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'same_payload'
     and error_message = 'CHECKOUT_IN_PROGRESS'),
  1::bigint,
  'same-key same-payload concurrency rejects the second provider attempt'
);
select is(
  (select count(*) from public.orders
   where store_id = (select store_id from checkout_concurrency_test.runs where id = :'run_id')
     and public_reference like 'conc_%_same_%'),
  1::bigint,
  'same-key same-payload concurrency creates one order'
);
select is(
  (select count(*) from public.payments as payment
   join public.orders as orders on orders.id = payment.order_id
   where orders.store_id = (select store_id from checkout_concurrency_test.runs where id = :'run_id')
     and orders.public_reference like 'conc_%_same_%'),
  1::bigint,
  'same-key same-payload concurrency creates one pending payment'
);
select is(
  (select count(*) from public.idempotency_records
   where scope = 'checkout:' || (select store_id::text from checkout_concurrency_test.runs where id = :'run_id')
     and idempotency_key = 'concurrency-same-key'),
  1::bigint,
  'same-key same-payload concurrency leaves one idempotency record'
);

select ok(
  checkout_concurrency_test.run_pair(
    :'run_id', 'different_payload', 'idempotency_records',
    'concurrency-different-key', repeat('b', 43), 'different_payload',
    'conc_' || left(replace(:'run_id', '-', ''), 20) || '_diff_a', 'fake_payment',
    'concurrency-different-key', repeat('c', 43), 'different_payload',
    'conc_' || left(replace(:'run_id', '-', ''), 20) || '_diff_b', 'fake_payment'
  ),
  'same-key different-payload workers reach the database lock barrier'
);
select is(
  (select count(*) from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'different_payload' and context is not null),
  1::bigint,
  'same-key different-payload concurrency preserves one winner'
);
select is(
  (select count(*) from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'different_payload'
     and error_message = 'IDEMPOTENCY_KEY_REUSED'),
  1::bigint,
  'same-key different-payload concurrency returns the stable conflict code'
);
select is(
  (select count(*) from public.orders
   where store_id = (select store_id from checkout_concurrency_test.runs where id = :'run_id')
     and public_reference like 'conc_%_diff_%'),
  1::bigint,
  'same-key different-payload concurrency creates one order'
);
select ok(
  (select request_hash from public.idempotency_records
   where scope = 'checkout:' || (select store_id::text from checkout_concurrency_test.runs where id = :'run_id')
     and idempotency_key = 'concurrency-different-key')
    = any(array[repeat('b', 43), repeat('c', 43)]),
  'same-key different-payload concurrency keeps the winning request hash'
);

select ok(
  checkout_concurrency_test.run_pair(
    :'run_id', 'shared_quote', 'delivery_quotes',
    'concurrency-shared-a', repeat('d', 43), 'shared',
    'conc_' || left(replace(:'run_id', '-', ''), 20) || '_quote_a', 'fake_payment',
    'concurrency-shared-b', repeat('e', 43), 'shared',
    'conc_' || left(replace(:'run_id', '-', ''), 20) || '_quote_b', 'fake_payment'
  ),
  'different-key shared-quote workers reach the quote lock barrier'
);
select is(
  (select count(*) from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'shared_quote' and context is not null),
  1::bigint,
  'a shared delivery quote produces one successful Checkout'
);
select is(
  (select count(*) from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'shared_quote'
     and error_message = 'DELIVERY_QUOTE_ALREADY_USED'),
  1::bigint,
  'a shared delivery quote rejects the second consumer'
);
select is(
  (select count(*) from public.orders
   where delivery_quote_id = (select quote_shared from checkout_concurrency_test.runs where id = :'run_id')),
  1::bigint,
  'a shared delivery quote is attached to one order'
);
select is(
  (select count(*) from public.idempotency_records
   where scope = 'checkout:' || (select store_id::text from checkout_concurrency_test.runs where id = :'run_id')
     and idempotency_key in ('concurrency-shared-a', 'concurrency-shared-b')),
  1::bigint,
  'the losing quote consumer rolls back its idempotency claim'
);
select isnt(
  (select used_at from public.delivery_quotes
   where id = (select quote_shared from checkout_concurrency_test.runs where id = :'run_id')),
  null::timestamptz,
  'the shared quote is consumed exactly once'
);

select checkout_concurrency_test.prepare_failed_retry(:'run_id');
select is(
  (select status from public.idempotency_records
   where scope = 'checkout:' || (select store_id::text from checkout_concurrency_test.runs where id = :'run_id')
     and idempotency_key = 'concurrency-retry-key'),
  'failed',
  'provider creation failure prepares a retryable Checkout'
);
select ok(
  checkout_concurrency_test.run_pair(
    :'run_id', 'provider_retry', 'idempotency_records',
    'concurrency-retry-key', repeat('r', 43), 'retry',
    'conc_' || left(replace(:'run_id', '-', ''), 20) || '_unused_a', 'fake_payment',
    'concurrency-retry-key', repeat('r', 43), 'retry',
    'conc_' || left(replace(:'run_id', '-', ''), 20) || '_unused_b', 'fake_payment'
  ),
  'concurrent provider retries reach the idempotency lock barrier'
);
select is(
  (select count(*) from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'provider_retry' and context is not null),
  1::bigint,
  'concurrent provider retries grant one execute decision'
);
select is(
  (select count(*) from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'provider_retry'
     and error_message = 'CHECKOUT_IN_PROGRESS'),
  1::bigint,
  'concurrent provider retries reject the second provider attempt'
);
select is(
  (select count(*) from public.orders
   where id = (select retry_order_id from checkout_concurrency_test.runs where id = :'run_id')),
  1::bigint,
  'provider retries reuse the original order'
);
select is(
  (select count(*) from public.payments
   where id = (select retry_payment_id from checkout_concurrency_test.runs where id = :'run_id')),
  1::bigint,
  'provider retries reuse the original payment'
);
select is(
  (select context ->> 'order_id'
   from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'provider_retry' and context is not null),
  (select retry_order_id::text from checkout_concurrency_test.runs where id = :'run_id'),
  'the winning provider retry returns the original order identity'
);

select
  (select count(*) from public.orders
   where tenant_id = (select tenant_id from checkout_concurrency_test.runs where id = :'run_id')) as orders,
  (select count(*) from public.order_items
   where tenant_id = (select tenant_id from checkout_concurrency_test.runs where id = :'run_id')) as items,
  (select count(*) from public.payments
   where tenant_id = (select tenant_id from checkout_concurrency_test.runs where id = :'run_id')) as payments
\gset rollback_before_

select ok(
  checkout_concurrency_test.run_pair(
    :'run_id', 'rollback', 'idempotency_records',
    'concurrency-rollback-key', repeat('f', 43), 'rollback',
    'conc_' || left(replace(:'run_id', '-', ''), 20) || '_rollback_a', 'INVALID!',
    'concurrency-rollback-key', repeat('f', 43), 'rollback',
    'conc_' || left(replace(:'run_id', '-', ''), 20) || '_rollback_b', 'INVALID!'
  ),
  'failing Checkout workers reach the database lock barrier'
);
select is(
  (select count(*) from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'rollback'
     and error_state = '23514'),
  2::bigint,
  'both failing Checkouts observe the payment constraint failure'
);
select is(
  (select count(*) from public.idempotency_records
   where scope = 'checkout:' || (select store_id::text from checkout_concurrency_test.runs where id = :'run_id')
     and idempotency_key = 'concurrency-rollback-key'),
  0::bigint,
  'a late Checkout failure rolls back every idempotency claim'
);
select is(
  (select count(*) from public.orders
   where tenant_id = (select tenant_id from checkout_concurrency_test.runs where id = :'run_id')),
  :'rollback_before_orders'::bigint,
  'a late Checkout failure rolls back inserted orders'
);
select is(
  (select count(*) from public.order_items
   where tenant_id = (select tenant_id from checkout_concurrency_test.runs where id = :'run_id')),
  :'rollback_before_items'::bigint,
  'a late Checkout failure leaves no item snapshots'
);
select is(
  (select count(*) from public.payments
   where tenant_id = (select tenant_id from checkout_concurrency_test.runs where id = :'run_id')),
  :'rollback_before_payments'::bigint,
  'a late Checkout failure leaves no pending payment'
);
select is(
  (select used_at from public.delivery_quotes
   where id = (select quote_rollback from checkout_concurrency_test.runs where id = :'run_id')),
  null::timestamptz,
  'a late Checkout failure leaves the quote reusable'
);

select checkout_concurrency_test.run_checkout(
  :'run_id', 'rollback_retry', 'c', 'concurrency-rollback-key', repeat('f', 43),
  'rollback', 'conc_' || left(replace(:'run_id', '-', ''), 20) || '_rollback_retry',
  'fake_payment'
);
select is(
  (select context ->> 'decision' from checkout_concurrency_test.worker_results
   where run_id = :'run_id' and scenario = 'rollback_retry' and worker = 'c'),
  'execute',
  'a fully rolled-back Checkout can be retried safely'
);
select is(
  (select count(*) from public.orders
   where delivery_quote_id = (select quote_rollback from checkout_concurrency_test.runs where id = :'run_id')),
  1::bigint,
  'the safe retry creates one order from the reusable quote'
);

select * from finish();
select checkout_concurrency_test.cleanup_run(:'run_id');
drop schema checkout_concurrency_test cascade;
drop extension dblink;
