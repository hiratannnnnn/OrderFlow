begin;

select plan(50);

select has_function(
  'public', 'begin_checkout',
  array[
    'text', 'text', 'text', 'uuid', 'text', 'text', 'text', 'text', 'jsonb',
    'text', 'timestamp with time zone', 'jsonb', 'text', 'text',
    'timestamp with time zone'
  ],
  'checkout claim function exists'
);
select has_function(
  'public', 'complete_checkout',
  array['uuid', 'text', 'text', 'uuid', 'text', 'text'],
  'checkout completion function exists'
);
select has_function(
  'public', 'fail_checkout',
  array['uuid', 'text', 'text', 'uuid', 'text'],
  'checkout failure function exists'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.begin_checkout(text,text,text,uuid,text,text,text,text,jsonb,text,timestamp with time zone,jsonb,text,text,timestamp with time zone)',
    'EXECUTE'
  ),
  'anonymous clients cannot begin checkout directly'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.begin_checkout(text,text,text,uuid,text,text,text,text,jsonb,text,timestamp with time zone,jsonb,text,text,timestamp with time zone)',
    'EXECUTE'
  ),
  'authenticated clients cannot begin checkout directly'
);
select ok(
  not has_function_privilege(
    'service_role',
    'app_private.begin_checkout_core(text,text,text,uuid,text,text,text,text,jsonb,text,timestamp with time zone,jsonb,text,text,timestamp with time zone)',
    'EXECUTE'
  ),
  'the service role cannot bypass checkout item validation'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.begin_checkout(text,text,text,uuid,text,text,text,text,jsonb,text,timestamp with time zone,jsonb,text,text,timestamp with time zone)',
    'EXECUTE'
  ),
  'the server service role can begin checkout'
);
select ok(
  not has_table_privilege('service_role', 'public.idempotency_records', 'INSERT'),
  'the service role cannot bypass checkout idempotency RPCs'
);
select has_function(
  'public', 'complete_fake_payment', array['text', 'text', 'text', 'text'],
  'local Fake payment completion function exists'
);
select ok(
  not has_function_privilege(
    'anon', 'public.complete_fake_payment(text,text,text,text)', 'EXECUTE'
  ),
  'anonymous clients cannot complete Fake payments directly'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.complete_fake_payment(text,text,text,text)', 'EXECUTE'
  ),
  'authenticated clients cannot complete Fake payments directly'
);
select ok(
  has_function_privilege(
    'service_role', 'public.complete_fake_payment(text,text,text,text)', 'EXECUTE'
  ),
  'the server service role can complete Fake payments'
);

insert into public.tenants (id, name)
values ('51000000-0000-0000-0000-000000000001', 'Checkout tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  '52000000-0000-0000-0000-000000000001',
  '51000000-0000-0000-0000-000000000001',
  'checkout-store', 'Checkout store', 'Asia/Tokyo'
);

insert into public.products (
  id, tenant_id, store_id, name, availability_status, publication_status,
  display_order
)
values (
  '53000000-0000-0000-0000-000000000001',
  '51000000-0000-0000-0000-000000000001',
  '52000000-0000-0000-0000-000000000001',
  'Checkout cream puff', 'available', 'published', 0
);

insert into public.tax_rules (
  id, tenant_id, store_id, code, rate_basis_points, pricing_mode,
  effective_from, effective_until
)
values (
  '54000000-0000-0000-0000-000000000001',
  '51000000-0000-0000-0000-000000000001',
  '52000000-0000-0000-0000-000000000001',
  'checkout_food', 800, 'tax_inclusive',
  now() - interval '1 day', now() + interval '1 day'
);

insert into public.product_prices (
  tenant_id, store_id, product_id, tax_rule_id, amount, currency,
  effective_from, effective_until
)
values (
  '51000000-0000-0000-0000-000000000001',
  '52000000-0000-0000-0000-000000000001',
  '53000000-0000-0000-0000-000000000001',
  '54000000-0000-0000-0000-000000000001',
  500, 'JPY', now() - interval '1 day', now() + interval '1 day'
);

insert into public.order_acceptance_rules (
  id, tenant_id, store_id, lead_time_min_minutes, lead_time_max_minutes,
  max_total_quantity, effective_from, effective_until
)
values (
  '55000000-0000-0000-0000-000000000001',
  '51000000-0000-0000-0000-000000000001',
  '52000000-0000-0000-0000-000000000001',
  60, 240, 5, now() - interval '1 day', now() + interval '1 day'
);

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id, address_fingerprint,
  amount, currency, quoted_at, expires_at, requested_delivery_at
)
select
  quote.id,
  '51000000-0000-0000-0000-000000000001'::uuid,
  '52000000-0000-0000-0000-000000000001'::uuid,
  'fake_delivery', quote.provider_quote_id, repeat('a', 43), 1000, 'JPY',
  now() - interval '1 minute', now() + interval '10 minutes',
  now() + interval '2 hours'
from (
  values
    ('56000000-0000-0000-0000-000000000001'::uuid, 'checkout-success'),
    ('56000000-0000-0000-0000-000000000002'::uuid, 'checkout-retry'),
    ('56000000-0000-0000-0000-000000000003'::uuid, 'checkout-rollback')
) as quote(id, provider_quote_id);

create temporary table first_checkout on commit drop as
select public.begin_checkout(
  'checkout-store', 'checkout-key-0001', repeat('r', 43),
  '56000000-0000-0000-0000-000000000001',
  'ord_checkout_success_0001', 'Customer', 'customer@example.invalid',
  '+819012345678', '{"line1":"Checkout test"}', repeat('a', 43),
  now() + interval '2 hours',
  '[{"product_id":"53000000-0000-0000-0000-000000000001","quantity":1}]',
  'fake_payment', repeat('t', 43), now() + interval '1 day'
) as context;

select is(
  (select context ->> 'decision' from first_checkout), 'execute',
  'the first request claims execution'
);
select is(
  (select count(*) from public.orders where public_reference = 'ord_checkout_success_0001'),
  1::bigint,
  'the first request creates exactly one order'
);
select results_eq(
  $$select status, provider, amount, currency
    from public.payments
    where id = ((select context ->> 'payment_id' from first_checkout)::uuid)$$,
  $$values ('pending'::text, 'fake_payment'::text, 1500, 'JPY'::text)$$,
  'the payment uses the trusted database total'
);
select is(
  (select token_hash from public.order_access_tokens
   where order_id = ((select context ->> 'order_id' from first_checkout)::uuid)),
  repeat('t', 43),
  'only the initial access-token hash is persisted'
);
select is(
  (select status from public.idempotency_records
   where idempotency_key = 'checkout-key-0001'),
  'processing',
  'the claimed checkout remains processing until provider completion'
);
select throws_ok(
  $$select public.begin_checkout(
    'checkout-store', 'checkout-key-0001', repeat('r', 43),
    '56000000-0000-0000-0000-000000000001',
    'ord_should_not_exist_001', 'Customer', 'customer@example.invalid',
    '+819012345678', '{"line1":"Checkout test"}', repeat('a', 43),
    now() + interval '2 hours',
    '[{"product_id":"53000000-0000-0000-0000-000000000001","quantity":1}]',
    'fake_payment', repeat('u', 43), now() + interval '1 day'
  )$$,
  'P0001', 'CHECKOUT_IN_PROGRESS',
  'an active duplicate request does not call the provider twice'
);
select throws_ok(
  $$select public.begin_checkout(
    'checkout-store', 'checkout-key-0001', repeat('x', 43),
    '56000000-0000-0000-0000-000000000001',
    'ord_should_not_exist_002', 'Customer', 'customer@example.invalid',
    '+819012345678', '{"line1":"Checkout test"}', repeat('a', 43),
    now() + interval '2 hours',
    '[{"product_id":"53000000-0000-0000-0000-000000000001","quantity":1}]',
    'fake_payment', repeat('v', 43), now() + interval '1 day'
  )$$,
  'P0001', 'IDEMPOTENCY_KEY_REUSED',
  'an idempotency key cannot be reused with a different body hash'
);

select public.complete_checkout(
  '52000000-0000-0000-0000-000000000001',
  'checkout-key-0001', repeat('r', 43),
  ((select context ->> 'payment_id' from first_checkout)::uuid),
  'cs_fake_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'http://localhost:3000/orders/ord_checkout_success_0001/fake-payment'
);

select is(
  (select provider_checkout_id from public.payments
   where id = ((select context ->> 'payment_id' from first_checkout)::uuid)),
  'cs_fake_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  'completion attaches the provider checkout ID'
);
select results_eq(
  $$select status, response_status
    from public.idempotency_records where idempotency_key = 'checkout-key-0001'$$,
  $$values ('completed'::text, 201)$$,
  'completion stores a replayable successful response'
);

select throws_ok(
  $$select public.begin_checkout(
    'checkout-store', 'checkout-key-0001', repeat('r', 43),
    '56000000-0000-0000-0000-000000000001',
    'ord_should_not_be_used_options', 'Customer', 'customer@example.invalid',
    '+819012345678', '{"line1":"Checkout test"}', repeat('a', 43),
    now() + interval '2 hours',
    '[{"product_id":"53000000-0000-0000-0000-000000000001","quantity":1,"options":[{"name":"cream","value":"vanilla"}]}]',
    'fake_payment', repeat('z', 43), now() + interval '1 day'
  )$$,
  'P0001', 'ORDER_ITEM_OPTIONS_UNSUPPORTED',
  'an option-bearing replay is rejected before the idempotency replay branch'
);
select is(
  (select token_hash from public.order_access_tokens
   where order_id = ((select context ->> 'order_id' from first_checkout)::uuid)
     and purpose = 'checkout_session'
     and revoked_at is null),
  repeat('t', 43),
  'a rejected option-bearing replay does not rotate the checkout token'
);

insert into public.order_access_tokens (
  tenant_id, store_id, order_id, token_hash, purpose, expires_at
)
select
  orders.tenant_id, orders.store_id, orders.id, repeat('m', 43),
  'email_link', now() + interval '1 day'
from public.orders
where orders.id = ((select context ->> 'order_id' from first_checkout)::uuid);

create temporary table replayed_checkout on commit drop as
select public.begin_checkout(
  'checkout-store', 'checkout-key-0001', repeat('r', 43),
  '56000000-0000-0000-0000-000000000001',
  'ord_should_not_be_used_003', 'Customer', 'customer@example.invalid',
  '+819012345678', '{"line1":"Checkout test"}', repeat('a', 43),
  now() + interval '2 hours',
  '[{"product_id":"53000000-0000-0000-0000-000000000001","quantity":1}]',
  'fake_payment', repeat('w', 43), now() + interval '1 day'
) as context;

select is(
  (select context ->> 'decision' from replayed_checkout), 'replay',
  'a completed request replays without provider execution'
);
select is(
  (select context ->> 'order_id' from replayed_checkout),
  (select context ->> 'order_id' from first_checkout),
  'replay returns the original order'
);
select is(
  (select count(*) from public.orders where store_id = '52000000-0000-0000-0000-000000000001'),
  1::bigint,
  'replay does not create a second order'
);
select is(
  (select count(*) from public.order_access_tokens
   where order_id = ((select context ->> 'order_id' from first_checkout)::uuid)
     and revoked_at is null),
  2::bigint,
  'replay leaves one active token for each purpose'
);
select is(
  (select token_hash from public.order_access_tokens
   where order_id = ((select context ->> 'order_id' from first_checkout)::uuid)
     and purpose = 'checkout_session'
     and revoked_at is null),
  repeat('w', 43),
  'replay rotates to the newly issued token hash'
);
select is(
  (select token_hash from public.order_access_tokens
   where order_id = ((select context ->> 'order_id' from first_checkout)::uuid)
     and purpose = 'email_link'
     and revoked_at is null),
  repeat('m', 43),
  'checkout replay preserves the active email-link token'
);
select public.fail_checkout(
  '52000000-0000-0000-0000-000000000001', 'checkout-key-0001',
  repeat('r', 43), ((select context ->> 'payment_id' from first_checkout)::uuid),
  'LATE_ACK_FAILURE'
);
select is(
  (select status from public.idempotency_records
   where idempotency_key = 'checkout-key-0001'),
  'completed',
  'a late failure acknowledgement cannot downgrade completed checkout'
);

create temporary table fake_payment_result on commit drop as
select public.complete_fake_payment(
  'ord_checkout_success_0001', repeat('w', 43),
  'cs_fake_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  'fake-payment-request-0001'
) as payload;
select is(
  (select payload ->> 'payment_status' from fake_payment_result),
  'paid',
  'Fake completion returns the paid state'
);
select is(
  (select payload ->> 'order_status' from fake_payment_result),
  'confirmed',
  'Fake completion confirms the order in the same transaction'
);
select is(
  (select status from public.payments
   where id = ((select context ->> 'payment_id' from first_checkout)::uuid)),
  'paid',
  'Fake completion persists the paid state'
);
select is(
  (select order_status from public.orders
   where id = ((select context ->> 'order_id' from first_checkout)::uuid)),
  'confirmed',
  'Fake completion persists the confirmed order state'
);
select is(
  (select count(*) from public.outbox_jobs
   where job_type = 'send_order_confirmation'
     and payload ->> 'orderId' = (select context ->> 'order_id' from first_checkout)),
  1::bigint,
  'Fake completion enqueues one order confirmation'
);
select is(
  public.complete_fake_payment(
    'ord_checkout_success_0001', repeat('w', 43),
    'cs_fake_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'fake-payment-request-0002'
  ) ->> 'payment_status',
  'paid',
  'repeating successful Fake completion is idempotent'
);
select is(
  (select count(*) from public.outbox_jobs
   where job_type = 'send_order_confirmation'
     and payload ->> 'orderId' = (select context ->> 'order_id' from first_checkout)),
  1::bigint,
  'idempotent Fake completion does not enqueue duplicate confirmation'
);
select throws_ok(
  $$select public.complete_fake_payment(
    'ord_checkout_success_0001', repeat('x', 43),
    'cs_fake_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'fake-payment-request-0003'
  )$$,
  'P0001', 'ORDER_ACCESS_DENIED',
  'a wrong order token cannot complete a Fake payment'
);
select throws_ok(
  $$select public.complete_fake_payment(
    'ord_checkout_success_0001', repeat('w', 43),
    'cs_fake_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    'fake-payment-request-0004'
  )$$,
  'P0001', 'ORDER_ACCESS_DENIED',
  'a different Fake session cannot complete the order'
);
select is(
  (select count(*) from public.audit_logs
   where resource_id = (select context ->> 'payment_id' from first_checkout)
     and action = 'payment.status_changed'),
  1::bigint,
  'Fake payment produces the normal payment audit record'
);
select is(
  (select count(*) from public.audit_logs
   where resource_id = (select context ->> 'order_id' from first_checkout)
     and action = 'order.status_changed'),
  1::bigint,
  'Fake completion produces the normal order audit record'
);

create temporary table retry_checkout on commit drop as
select public.begin_checkout(
  'checkout-store', 'checkout-key-0002', repeat('s', 43),
  '56000000-0000-0000-0000-000000000002',
  'ord_checkout_retry_00002', 'Customer', 'customer@example.invalid',
  '+819012345678', '{"line1":"Checkout test"}', repeat('a', 43),
  now() + interval '2 hours',
  '[{"product_id":"53000000-0000-0000-0000-000000000001","quantity":1}]',
  'fake_payment', repeat('y', 43), now() + interval '1 day'
) as context;
select is(
  (select context ->> 'decision' from retry_checkout), 'execute',
  'a second checkout initially claims execution'
);
select public.fail_checkout(
  '52000000-0000-0000-0000-000000000001', 'checkout-key-0002',
  repeat('s', 43), ((select context ->> 'payment_id' from retry_checkout)::uuid),
  'PAYMENT_PROVIDER_UNAVAILABLE'
);
select is(
  (select status from public.idempotency_records
   where idempotency_key = 'checkout-key-0002'),
  'failed',
  'provider creation failure releases the checkout for retry'
);
select is(
  (select status from public.payments
   where id = ((select context ->> 'payment_id' from retry_checkout)::uuid)),
  'pending',
  'provider creation failure leaves the payment pending'
);

create temporary table resumed_checkout on commit drop as
select public.begin_checkout(
  'checkout-store', 'checkout-key-0002', repeat('s', 43),
  '56000000-0000-0000-0000-000000000002',
  'ord_should_not_be_used_004', 'Customer', 'customer@example.invalid',
  '+819012345678', '{"line1":"Checkout test"}', repeat('a', 43),
  now() + interval '2 hours',
  '[{"product_id":"53000000-0000-0000-0000-000000000001","quantity":1}]',
  'fake_payment', repeat('z', 43), now() + interval '1 day'
) as context;
select is(
  (select context ->> 'decision' from resumed_checkout), 'execute',
  'a failed provider attempt may execute again'
);
select is(
  (select context ->> 'order_id' from resumed_checkout),
  (select context ->> 'order_id' from retry_checkout),
  'retry resumes the same order instead of consuming a new quote'
);
select is(
  (select context ->> 'payment_id' from resumed_checkout),
  (select context ->> 'payment_id' from retry_checkout),
  'retry reuses the same payment for deterministic provider idempotency'
);

select throws_ok(
  $$select public.begin_checkout(
    'checkout-store', 'checkout-key-rollback', repeat('q', 43),
    '56000000-0000-0000-0000-000000000003',
    'ord_checkout_rollback_01', 'Customer', 'customer@example.invalid',
    '+819012345678', '{"line1":"Checkout test"}', repeat('a', 43),
    now() + interval '2 hours',
    '[{"product_id":"59999999-0000-0000-0000-000000000001","quantity":1}]',
    'fake_payment', repeat('k', 43), now() + interval '1 day'
  )$$,
  'P0001', 'PRODUCT_UNAVAILABLE',
  'an order validation failure aborts checkout creation'
);
select is(
  (select count(*) from public.idempotency_records
   where idempotency_key = 'checkout-key-rollback'),
  0::bigint,
  'a failed order leaves no partial idempotency record'
);
select is(
  (select used_at from public.delivery_quotes
   where id = '56000000-0000-0000-0000-000000000003'),
  null::timestamptz,
  'a failed order leaves its delivery quote reusable'
);

select * from finish();
rollback;
