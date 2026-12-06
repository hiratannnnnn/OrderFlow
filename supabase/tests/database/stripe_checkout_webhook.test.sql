begin;

select plan(33);

select has_column(
  'public', 'payments', 'last_provider_event_occurred_at',
  'payments track the latest applied provider occurrence time'
);
select has_function(
  'public', 'process_stripe_checkout_event',
  array[
    'text', 'text', 'timestamp with time zone', 'text', 'text', 'text',
    'uuid', 'uuid', 'integer', 'text', 'text', 'text', 'text'
  ],
  'the atomic Stripe Checkout webhook function exists'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.process_stripe_checkout_event(text,text,timestamp with time zone,text,text,text,uuid,uuid,integer,text,text,text,text)',
    'EXECUTE'
  ),
  'anonymous clients cannot process Stripe webhooks'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.process_stripe_checkout_event(text,text,timestamp with time zone,text,text,text,uuid,uuid,integer,text,text,text,text)',
    'EXECUTE'
  ),
  'authenticated clients cannot process Stripe webhooks'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.process_stripe_checkout_event(text,text,timestamp with time zone,text,text,text,uuid,uuid,integer,text,text,text,text)',
    'EXECUTE'
  ),
  'the server service role can process Stripe webhooks'
);

insert into public.tenants (id, name)
values ('81000000-0000-4000-8000-000000000001', 'Stripe webhook tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  '82000000-0000-4000-8000-000000000001',
  '81000000-0000-4000-8000-000000000001',
  'stripe-webhook-store', 'Stripe webhook store', 'Asia/Tokyo'
);

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id, address_fingerprint,
  amount, currency, quoted_at, expires_at, requested_delivery_at
)
select
  fixture.id,
  '81000000-0000-4000-8000-000000000001'::uuid,
  '82000000-0000-4000-8000-000000000001'::uuid,
  'uber_direct', fixture.provider_quote_id, repeat(fixture.fingerprint, 43),
  850, 'JPY', '2026-08-28T00:00:00Z'::timestamptz,
  '2026-08-28T02:00:00Z'::timestamptz,
  '2026-08-28T03:00:00Z'::timestamptz
from (
  values
    ('83000000-0000-4000-8000-000000000001'::uuid, 'stripe-quote-a', 'a'),
    ('83000000-0000-4000-8000-000000000002'::uuid, 'stripe-quote-b', 'b'),
    ('83000000-0000-4000-8000-000000000003'::uuid, 'stripe-quote-c', 'c')
) as fixture(id, provider_quote_id, fingerprint);

insert into public.orders (
  id, tenant_id, store_id, delivery_quote_id, public_reference,
  customer_name, customer_email, customer_phone, delivery_address,
  delivery_address_fingerprint, requested_delivery_at, total_quantity,
  acceptance_rule_snapshot, subtotal, tax_total,
  provider_delivery_quote_amount, customer_delivery_fee,
  delivery_quote_expires_at, total, currency, calculation_version
)
select
  fixture.id,
  '81000000-0000-4000-8000-000000000001'::uuid,
  '82000000-0000-4000-8000-000000000001'::uuid,
  fixture.quote_id, fixture.public_reference,
  'Webhook Customer', 'webhook@example.invalid', '+810000000000',
  '{"line1":"Webhook test"}'::jsonb, repeat(fixture.fingerprint, 43),
  '2026-08-28T03:00:00Z'::timestamptz, 1, '{}'::jsonb,
  2000, 148, 850, 850, '2026-08-28T02:00:00Z'::timestamptz,
  2850, 'JPY', 'jpy_tax_inclusive_v1'
from (
  values
    (
      '84000000-0000-4000-8000-000000000001'::uuid,
      '83000000-0000-4000-8000-000000000001'::uuid,
      'stripe_order_a_001', 'a'
    ),
    (
      '84000000-0000-4000-8000-000000000002'::uuid,
      '83000000-0000-4000-8000-000000000002'::uuid,
      'stripe_order_b_001', 'b'
    ),
    (
      '84000000-0000-4000-8000-000000000003'::uuid,
      '83000000-0000-4000-8000-000000000003'::uuid,
      'stripe_order_c_001', 'c'
    )
) as fixture(id, quote_id, public_reference, fingerprint);

insert into public.payments (
  id, tenant_id, store_id, order_id, provider, provider_checkout_id,
  status, amount, currency
)
values
  (
    '85000000-0000-4000-8000-000000000001',
    '81000000-0000-4000-8000-000000000001',
    '82000000-0000-4000-8000-000000000001',
    '84000000-0000-4000-8000-000000000001',
    'stripe', 'cs_test_webhook_a', 'pending', 2850, 'JPY'
  ),
  (
    '85000000-0000-4000-8000-000000000002',
    '81000000-0000-4000-8000-000000000001',
    '82000000-0000-4000-8000-000000000001',
    '84000000-0000-4000-8000-000000000002',
    'stripe', 'cs_test_webhook_b', 'pending', 2850, 'JPY'
  ),
  (
    '85000000-0000-4000-8000-000000000003',
    '81000000-0000-4000-8000-000000000001',
    '82000000-0000-4000-8000-000000000001',
    '84000000-0000-4000-8000-000000000003',
    'stripe', 'cs_test_webhook_c', 'pending', 2850, 'JPY'
  );

select is(
  public.process_stripe_checkout_event(
    'evt_stripe_paid_a', 'checkout.session.completed',
    '2026-08-28T01:00:00Z', repeat('a', 43),
    'cs_test_webhook_a', 'pi_webhook_a',
    '85000000-0000-4000-8000-000000000001',
    '84000000-0000-4000-8000-000000000001',
    2850, 'JPY', 'paid', 'paid', 'stripe-webhook-request-a'
  ) ->> 'decision',
  'processed',
  'a verified paid Checkout Session is processed'
);
select results_eq(
  $$select status, provider_payment_id, last_provider_event_id,
           last_provider_event_occurred_at
    from public.payments
    where id = '85000000-0000-4000-8000-000000000001'$$,
  $$values (
    'paid'::text, 'pi_webhook_a'::text, 'evt_stripe_paid_a'::text,
    '2026-08-28T01:00:00Z'::timestamptz
  )$$,
  'the trusted payment identity and event ordering marker are stored'
);
select is(
  (select order_status from public.orders
   where id = '84000000-0000-4000-8000-000000000001'),
  'confirmed',
  'a paid Checkout Session confirms its order atomically'
);
select results_eq(
  $$select status, attempt_count, last_error_code is null, processed_at is not null
    from public.webhook_events
    where provider = 'stripe' and provider_event_id = 'evt_stripe_paid_a'$$,
  $$values ('processed'::text, 1, true, true)$$,
  'the webhook inbox stores no raw payload and marks the event processed'
);
select is(
  (select count(*) from public.audit_logs
   where resource_id in (
     '85000000-0000-4000-8000-000000000001',
     '84000000-0000-4000-8000-000000000001'
   ) and action in ('payment.status_changed', 'order.status_changed')),
  2::bigint,
  'payment and order state changes are each audited once'
);
select is(
  (select count(*) from public.audit_logs
   where resource_id in (
     '85000000-0000-4000-8000-000000000001',
     '84000000-0000-4000-8000-000000000001'
   ) and system_actor = 'webhook:stripe' and actor_user_id is null),
  2::bigint,
  'Stripe is recorded as the verified webhook audit actor'
);
select is(
  (select count(*) from public.outbox_jobs
   where payload ->> 'orderId' = '84000000-0000-4000-8000-000000000001'),
  1::bigint,
  'one order confirmation job is enqueued'
);

select is(
  public.process_stripe_checkout_event(
    'evt_stripe_paid_a', 'checkout.session.completed',
    '2026-08-28T01:00:00Z', repeat('a', 43),
    'cs_test_webhook_a', 'pi_webhook_a',
    '85000000-0000-4000-8000-000000000001',
    '84000000-0000-4000-8000-000000000001',
    2850, 'JPY', 'paid', 'paid', 'stripe-webhook-request-a-retry'
  ) ->> 'decision',
  'duplicate',
  'the same Stripe event is idempotent'
);
select is(
  (select count(*) from public.audit_logs
   where resource_id in (
     '85000000-0000-4000-8000-000000000001',
     '84000000-0000-4000-8000-000000000001'
   )),
  2::bigint,
  'a duplicate event creates no duplicate audit records'
);
select is(
  (select count(*) from public.outbox_jobs
   where payload ->> 'orderId' = '84000000-0000-4000-8000-000000000001'),
  1::bigint,
  'a duplicate event creates no duplicate notification job'
);
select is(
  public.process_stripe_checkout_event(
    'evt_stripe_paid_a', 'checkout.session.completed',
    '2026-08-28T01:00:00Z', repeat('x', 43),
    'cs_test_webhook_a', 'pi_webhook_a',
    '85000000-0000-4000-8000-000000000001',
    '84000000-0000-4000-8000-000000000001',
    2850, 'JPY', 'paid', 'paid', 'stripe-webhook-request-a-conflict'
  ) ->> 'error_code',
  'WEBHOOK_EVENT_PAYLOAD_MISMATCH',
  'the same event ID cannot be reused with a different payload'
);
select results_eq(
  $$select status, payload_hash from public.webhook_events
    where provider = 'stripe' and provider_event_id = 'evt_stripe_paid_a'$$,
  $$values ('processed'::text, repeat('a', 43))$$,
  'a payload conflict cannot overwrite the original inbox record'
);

select is(
  public.process_stripe_checkout_event(
    'evt_stripe_mismatch_b', 'checkout.session.completed',
    '2026-08-28T01:00:00Z', repeat('b', 43),
    'cs_test_webhook_b', 'pi_webhook_b',
    '85000000-0000-4000-8000-000000000002',
    '84000000-0000-4000-8000-000000000002',
    9999, 'JPY', 'paid', 'paid', 'stripe-webhook-request-b'
  ) ->> 'error_code',
  'STRIPE_PAYMENT_MISMATCH',
  'an untrusted amount cannot select or update the payment'
);
select results_eq(
  $$select status, attempt_count, last_error_code from public.webhook_events
    where provider = 'stripe' and provider_event_id = 'evt_stripe_mismatch_b'$$,
  $$values ('failed'::text, 1, 'STRIPE_PAYMENT_MISMATCH'::text)$$,
  'a retryable processing failure is retained without the raw payload'
);
select is(
  (select status from public.payments
   where id = '85000000-0000-4000-8000-000000000002'),
  'pending',
  'a mismatched amount leaves the payment unchanged'
);

select is(
  public.process_stripe_checkout_event(
    'evt_stripe_unpaid_c', 'checkout.session.completed',
    '2026-08-28T01:00:00Z', repeat('c', 43),
    'cs_test_webhook_c', 'pi_webhook_c',
    '85000000-0000-4000-8000-000000000003',
    '84000000-0000-4000-8000-000000000003',
    2850, 'JPY', 'unpaid', 'ignored', 'stripe-webhook-request-c-unpaid'
  ) ->> 'decision',
  'ignored',
  'Checkout completion without payment waits for an asynchronous result'
);
select is(
  (select status from public.payments
   where id = '85000000-0000-4000-8000-000000000003'),
  'pending',
  'an unpaid Checkout completion does not mark the payment paid'
);
select is(
  public.process_stripe_checkout_event(
    'evt_stripe_async_paid_c', 'checkout.session.async_payment_succeeded',
    '2026-08-28T01:01:00Z', repeat('d', 43),
    'cs_test_webhook_c', 'pi_webhook_c',
    '85000000-0000-4000-8000-000000000003',
    '84000000-0000-4000-8000-000000000003',
    2850, 'JPY', 'paid', 'paid', 'stripe-webhook-request-c-paid'
  ) ->> 'decision',
  'processed',
  'a later asynchronous success is processed'
);
select results_eq(
  $$select payment.status, orders.order_status
    from public.payments as payment
    join public.orders as orders on orders.id = payment.order_id
    where payment.id = '85000000-0000-4000-8000-000000000003'$$,
  $$values ('paid'::text, 'confirmed'::text)$$,
  'asynchronous success atomically pays and confirms the order'
);

select is(
  public.process_stripe_checkout_event(
    'evt_stripe_stale_failed_a', 'checkout.session.async_payment_failed',
    '2026-08-28T00:59:00Z', repeat('e', 43),
    'cs_test_webhook_a', 'pi_webhook_a',
    '85000000-0000-4000-8000-000000000001',
    '84000000-0000-4000-8000-000000000001',
    2850, 'JPY', 'unpaid', 'failed', 'stripe-webhook-request-a-stale'
  ) ->> 'decision',
  'ignored',
  'an older out-of-order failure is ignored'
);
select is(
  (select status from public.payments
   where id = '85000000-0000-4000-8000-000000000001'),
  'paid',
  'an older failure cannot regress a paid payment'
);
select is(
  public.process_stripe_checkout_event(
    'evt_stripe_late_failed_a', 'checkout.session.async_payment_failed',
    '2026-08-28T01:01:00Z', repeat('f', 43),
    'cs_test_webhook_a', 'pi_webhook_a',
    '85000000-0000-4000-8000-000000000001',
    '84000000-0000-4000-8000-000000000001',
    2850, 'JPY', 'unpaid', 'failed', 'stripe-webhook-request-a-late'
  ) ->> 'decision',
  'ignored',
  'a later contradictory failure is also ignored after payment is paid'
);
select is(
  (select status from public.payments
   where id = '85000000-0000-4000-8000-000000000001'),
  'paid',
  'paid remains terminal for webhook processing'
);

select is(
  public.process_stripe_checkout_event(
    'evt_stripe_mismatch_b', 'checkout.session.completed',
    '2026-08-28T01:00:00Z', repeat('b', 43),
    'cs_test_webhook_b', 'pi_webhook_b',
    '85000000-0000-4000-8000-000000000002',
    '84000000-0000-4000-8000-000000000002',
    9999, 'JPY', 'paid', 'paid', 'stripe-webhook-request-b-retry'
  ) ->> 'error_code',
  'STRIPE_PAYMENT_MISMATCH',
  'a failed event can be retried without creating a duplicate inbox row'
);
select is(
  (select attempt_count from public.webhook_events
   where provider = 'stripe' and provider_event_id = 'evt_stripe_mismatch_b'),
  2,
  'a failed event retry increments its attempt count'
);
select is(
  (select count(*) from public.webhook_events
   where provider = 'stripe' and provider_event_id = 'evt_stripe_mismatch_b'),
  1::bigint,
  'a failed event retry retains one unique inbox row'
);
select is(
  (select count(*) from public.webhook_events where provider = 'stripe'),
  6::bigint,
  'only the six unique verified Stripe event IDs are retained'
);
select is(
  (select count(*) from public.audit_logs
   where system_actor = 'webhook:stripe'),
  4::bigint,
  'only two successful payment/order pairs create Stripe audit records'
);

select * from finish();
rollback;
