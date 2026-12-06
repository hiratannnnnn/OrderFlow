begin;

select plan(33);

select has_function(
  'public', 'get_order_status', array['text', 'text'],
  'customer order status function exists'
);
select ok(
  not has_function_privilege('anon', 'public.get_order_status(text,text)', 'EXECUTE'),
  'anonymous clients cannot bypass the server token check'
);
select ok(
  not has_function_privilege('authenticated', 'public.get_order_status(text,text)', 'EXECUTE'),
  'authenticated clients cannot bypass the server token check'
);
select ok(
  has_function_privilege('service_role', 'public.get_order_status(text,text)', 'EXECUTE'),
  'the server service role can read customer order status'
);
select ok(
  not has_table_privilege('service_role', 'public.order_access_tokens', 'SELECT'),
  'the service role cannot read token hashes outside the RPC'
);
select has_function(
  'public', 'validate_order_email_access_token', array['text', 'text'],
  'reusable email access validation function exists'
);
select ok(
  not has_function_privilege(
    'anon', 'public.validate_order_email_access_token(text,text)', 'EXECUTE'
  ),
  'anonymous clients cannot validate email access tokens directly'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.validate_order_email_access_token(text,text)', 'EXECUTE'
  ),
  'authenticated clients cannot validate email access tokens directly'
);
select ok(
  has_function_privilege(
    'service_role', 'public.validate_order_email_access_token(text,text)', 'EXECUTE'
  ),
  'the server service role can validate email access tokens'
);

insert into public.tenants (id, name)
values ('61000000-0000-0000-0000-000000000001', 'Status tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  '62000000-0000-0000-0000-000000000001',
  '61000000-0000-0000-0000-000000000001',
  'status-store', 'Status store', 'Asia/Tokyo'
);

insert into public.products (
  id, tenant_id, store_id, name, availability_status, publication_status,
  display_order
)
values (
  '63000000-0000-0000-0000-000000000001',
  '61000000-0000-0000-0000-000000000001',
  '62000000-0000-0000-0000-000000000001',
  'Status cream puff', 'available', 'published', 0
);

insert into public.tax_rules (
  id, tenant_id, store_id, code, rate_basis_points, pricing_mode,
  effective_from, effective_until
)
values (
  '64000000-0000-0000-0000-000000000001',
  '61000000-0000-0000-0000-000000000001',
  '62000000-0000-0000-0000-000000000001',
  'status_food', 800, 'tax_inclusive',
  now() - interval '1 day', now() + interval '1 day'
);

insert into public.product_prices (
  tenant_id, store_id, product_id, tax_rule_id, amount, currency,
  effective_from, effective_until
)
values (
  '61000000-0000-0000-0000-000000000001',
  '62000000-0000-0000-0000-000000000001',
  '63000000-0000-0000-0000-000000000001',
  '64000000-0000-0000-0000-000000000001',
  500, 'JPY', now() - interval '1 day', now() + interval '1 day'
);

insert into public.order_acceptance_rules (
  id, tenant_id, store_id, lead_time_min_minutes, lead_time_max_minutes,
  max_total_quantity, effective_from, effective_until
)
values (
  '65000000-0000-0000-0000-000000000001',
  '61000000-0000-0000-0000-000000000001',
  '62000000-0000-0000-0000-000000000001',
  60, 240, 5, now() - interval '1 day', now() + interval '1 day'
);

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id, address_fingerprint,
  amount, currency, quoted_at, expires_at, requested_delivery_at
)
values (
  '66000000-0000-0000-0000-000000000001',
  '61000000-0000-0000-0000-000000000001',
  '62000000-0000-0000-0000-000000000001',
  'fake_delivery', 'status-quote', repeat('a', 43), 1000, 'JPY',
  now() - interval '1 minute', now() + interval '10 minutes',
  now() + interval '2 hours'
);

create temporary table status_order on commit drop as
select * from public.create_order(
  '62000000-0000-0000-0000-000000000001',
  '66000000-0000-0000-0000-000000000001',
  'ord_status_public_00001',
  'Secret Customer', 'secret@example.invalid', '+819012345678',
  '{"city":"藤井寺市","countryCode":"JP","postalCode":"5830000","state":"大阪府","streetAddress":["まぼろし町2-2"]}', repeat('a', 43),
  now() + interval '2 hours',
  '[{"product_id":"63000000-0000-0000-0000-000000000001","quantity":2}]',
  'fake_payment', repeat('t', 43), now() + interval '1 day'
);

create temporary table initial_status on commit drop as
select public.get_order_status(
  'ord_status_public_00001', repeat('t', 43)
) as payload;

select is(
  (select payload ->> 'public_reference' from initial_status),
  'ord_status_public_00001',
  'a valid token returns its public order reference'
);
select is(
  (select payload ->> 'store_slug' from initial_status),
  'status-store',
  'the customer receives the public store slug for return navigation'
);
select is(
  (select payload ->> 'order_status' from initial_status),
  'pending_payment',
  'the customer sees the current order state'
);
select is(
  (select payload ->> 'payment_status' from initial_status),
  'pending',
  'the customer sees the current payment state'
);
select is(
  (select payload ->> 'delivery_status' from initial_status),
  'not_requested',
  'an order without a delivery is explicitly not requested'
);
select results_eq(
  $$select item ->> 'name', (item ->> 'quantity')::integer,
           (item ->> 'unit_price')::integer, item -> 'options'
    from initial_status, jsonb_array_elements(payload -> 'items') as item$$,
  $$values (
    'Status cream puff'::text, 2, 500,
    '[]'::jsonb
  )$$,
  'the response contains immutable customer-safe item snapshots'
);
select results_eq(
  $$select (payload ->> 'subtotal')::integer,
           (payload ->> 'delivery_fee')::integer,
           (payload ->> 'total')::integer,
           payload ->> 'currency'
    from initial_status$$,
  $$values (1000, 1000, 2000, 'JPY'::text)$$,
  'the response contains trusted order totals'
);
select ok(
  (select not payload ?| array[
    'customer_name', 'customer_email', 'customer_phone', 'delivery_address'
  ] from initial_status),
  'the customer response excludes contact and address PII'
);
select ok(
  (select not payload ?| array[
    'id', 'store_id', 'tenant_id', 'provider_checkout_id',
    'provider_payment_id', 'provider_delivery_id'
  ] from initial_status),
  'the customer response excludes internal and provider identifiers'
);

select throws_ok(
  $$select public.get_order_status(
    'ord_status_public_00001', repeat('x', 43)
  )$$,
  'P0001', 'ORDER_ACCESS_DENIED',
  'a wrong token reveals no order status'
);
select throws_ok(
  $$select public.get_order_status(
    'ord_status_missing_00001', repeat('t', 43)
  )$$,
  'P0001', 'ORDER_ACCESS_DENIED',
  'a missing reference is indistinguishable from a wrong token'
);

insert into public.order_access_tokens (
  tenant_id, store_id, order_id, token_hash, purpose, created_at, expires_at
)
values (
  '61000000-0000-0000-0000-000000000001',
  '62000000-0000-0000-0000-000000000001',
  (select order_id from status_order), repeat('e', 43), 'email_link',
  now() - interval '2 days', now() - interval '1 day'
);
select throws_ok(
  $$select public.get_order_status(
    'ord_status_public_00001', repeat('e', 43)
  )$$,
  'P0001', 'ORDER_ACCESS_DENIED',
  'an expired token reveals no order status'
);
select throws_ok(
  $$select public.validate_order_email_access_token(
    'ord_status_public_00001', repeat('e', 43)
  )$$,
  'P0001', 'ORDER_ACCESS_DENIED',
  'an expired email link cannot establish access'
);

insert into public.order_access_tokens (
  tenant_id, store_id, order_id, token_hash, purpose, expires_at
)
values (
  '61000000-0000-0000-0000-000000000001',
  '62000000-0000-0000-0000-000000000001',
  (select order_id from status_order), repeat('l', 43), 'email_link',
  now() + interval '1 day'
);
select ok(
  public.validate_order_email_access_token(
    'ord_status_public_00001', repeat('l', 43)
  ) > now(),
  'a valid email-link token establishes access'
);
select ok(
  public.validate_order_email_access_token(
    'ord_status_public_00001', repeat('l', 43)
  ) > now(),
  'a link scanner does not consume the reusable email token'
);
select throws_ok(
  $$select public.validate_order_email_access_token(
    'ord_status_public_00001', repeat('t', 43)
  )$$,
  'P0001', 'ORDER_ACCESS_DENIED',
  'a checkout-session token cannot be used as an email link'
);
select is(
  public.get_order_status('ord_status_public_00001', repeat('l', 43))
    ->> 'public_reference',
  'ord_status_public_00001',
  'the validated email token works in the scoped cookie'
);
update public.order_access_tokens
set revoked_at = now()
where token_hash = repeat('l', 43);
select throws_ok(
  $$select public.validate_order_email_access_token(
    'ord_status_public_00001', repeat('l', 43)
  )$$,
  'P0001', 'ORDER_ACCESS_DENIED',
  'a revoked email link cannot establish access'
);
select throws_ok(
  $$select public.validate_order_email_access_token(
    'ord_status_missing_00001', repeat('t', 43)
  )$$,
  'P0001', 'ORDER_ACCESS_DENIED',
  'validation does not reveal whether an order reference exists'
);

do $$
begin
  perform app_private.set_audit_context(
    '62000000-0000-0000-0000-000000000001',
    null,
    'system:test_fixture'
  );
  perform set_config('app.state_request_id', 'status-fixture-payment-001', true);
  update public.payments
  set status = 'paid'
  where id = (select payment_id from status_order);
  perform app_private.restore_audit_context(null, null, null);
  perform set_config('app.state_request_id', '', true);
end;
$$;
select is(
  public.get_order_status('ord_status_public_00001', repeat('t', 43))
    ->> 'payment_status',
  'paid',
  'the status view reflects a server-confirmed payment update'
);

insert into public.deliveries (
  tenant_id, store_id, order_id, provider, provider_delivery_id, status,
  delivery_fee, currency, estimated_pickup_at, estimated_dropoff_at
)
values (
  '61000000-0000-0000-0000-000000000001',
  '62000000-0000-0000-0000-000000000001',
  (select order_id from status_order), 'uber_direct', 'del_status_1',
  'courier_assigned', 1100, 'JPY',
  '2026-08-26T03:30:00Z', '2026-08-26T04:00:00Z'
);
select is(
  public.get_order_status('ord_status_public_00001', repeat('t', 43))
    ->> 'delivery_status',
  'courier_assigned',
  'the latest delivery state is visible'
);
select is(
  public.get_order_status('ord_status_public_00001', repeat('t', 43))
    ->> 'estimated_pickup_at',
  '2026-08-26T03:30:00+00:00',
  'the provider pickup estimate is visible without its external ID'
);
select is(
  public.get_order_status('ord_status_public_00001', repeat('t', 43))
    ->> 'estimated_dropoff_at',
  '2026-08-26T04:00:00+00:00',
  'the provider dropoff estimate is visible without its external ID'
);

update public.order_access_tokens
set revoked_at = now()
where token_hash = repeat('t', 43);
select throws_ok(
  $$select public.get_order_status(
    'ord_status_public_00001', repeat('t', 43)
  )$$,
  'P0001', 'ORDER_ACCESS_DENIED',
  'a revoked token reveals no order status'
);

select * from finish();
rollback;
