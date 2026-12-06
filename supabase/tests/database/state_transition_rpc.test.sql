begin;

select plan(72);

select has_function(
  'public', 'transition_order_preparation', array['uuid', 'uuid', 'text', 'text', 'uuid'],
  'preparation transition function exists'
);
select has_function(
  'public', 'record_payment_outcome', array['uuid', 'uuid', 'text', 'text', 'text', 'text'],
  'payment outcome function exists'
);
select has_function(
  'public', 'confirm_order', array['uuid', 'uuid', 'text', 'text'],
  'order confirmation function exists'
);
select has_function(
  'public', 'complete_order', array['uuid', 'uuid', 'text', 'text'],
  'order completion function exists'
);
select has_function(
  'public', 'issue_order_email_access_grant', array['uuid', 'uuid', 'text'],
  'order email access grant issue function exists'
);
select has_function(
  'public', 'activate_order_email_access_grant', array['uuid'],
  'order email access grant activation function exists'
);
select is(
  (
    select count(*)
    from pg_proc as procedure
    join pg_namespace as namespace on namespace.oid = procedure.pronamespace
    where namespace.nspname = 'public'
      and procedure.proname in (
        'issue_order_email_access_grant',
        'activate_order_email_access_grant'
      )
      and (
        has_function_privilege('anon', procedure.oid, 'EXECUTE')
        or has_function_privilege('authenticated', procedure.oid, 'EXECUTE')
      )
  ),
  0::bigint,
  'browser roles cannot issue or activate email access grants'
);

select has_trigger(
  'public', 'orders', 'orders_enforce_state_transition',
  'orders enforce allowed state transitions'
);
select has_trigger(
  'public', 'payments', 'payments_enforce_state_transition',
  'payments enforce allowed state transitions'
);
select has_trigger(
  'public', 'deliveries', 'deliveries_enforce_terminal_state',
  'delivered is an immutable terminal delivery state'
);
select has_trigger(
  'public', 'orders', 'orders_audit_state_change',
  'order state changes are audited'
);
select has_trigger(
  'public', 'payments', 'payments_audit_state_change',
  'payment state changes are audited'
);

select is(
  (
    select count(*)
    from pg_proc as procedure
    join pg_namespace as namespace on namespace.oid = procedure.pronamespace
    where namespace.nspname = 'public'
      and procedure.proname in (
        'transition_order_preparation', 'record_payment_outcome',
        'confirm_order', 'complete_order'
      )
      and has_function_privilege('anon', procedure.oid, 'EXECUTE')
  ),
  0::bigint,
  'anonymous clients cannot execute state transitions'
);
select is(
  (
    select count(*)
    from pg_proc as procedure
    join pg_namespace as namespace on namespace.oid = procedure.pronamespace
    where namespace.nspname = 'public'
      and procedure.proname in (
        'transition_order_preparation', 'record_payment_outcome',
        'confirm_order', 'complete_order'
      )
      and has_function_privilege('authenticated', procedure.oid, 'EXECUTE')
  ),
  0::bigint,
  'authenticated clients cannot execute state transitions'
);
select is(
  (
    select count(*)
    from pg_proc as procedure
    join pg_namespace as namespace on namespace.oid = procedure.pronamespace
    where namespace.nspname = 'public'
      and procedure.proname in (
        'transition_order_preparation', 'record_payment_outcome',
        'confirm_order', 'complete_order'
      )
      and has_function_privilege('service_role', procedure.oid, 'EXECUTE')
  ),
  4::bigint,
  'the server service role can execute every state transition function'
);
select ok(
  not has_table_privilege('service_role', 'public.orders', 'UPDATE'),
  'the service role cannot bypass order state functions with direct updates'
);
select ok(
  not has_table_privilege('service_role', 'public.payments', 'UPDATE'),
  'the service role cannot bypass payment state functions with direct updates'
);

insert into public.tenants (id, name)
values ('21000000-0000-0000-0000-000000000001', 'State RPC tenant');

insert into public.stores (id, tenant_id, slug, name, time_zone)
values (
  '22000000-0000-0000-0000-000000000001',
  '21000000-0000-0000-0000-000000000001',
  'state-rpc-store', 'State RPC store', 'Asia/Tokyo'
);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  (
    '21100000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'state-active@example.invalid', '',
    now(), now(), now()
  ),
  (
    '21100000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'state-other@example.invalid', '',
    now(), now(), now()
  ),
  (
    '21100000-0000-4000-8000-000000000003',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'state-inactive@example.invalid', '',
    now(), now(), now()
  );
insert into public.admin_memberships (
  tenant_id, store_id, user_id, role, is_active
) values
  (
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '21100000-0000-4000-8000-000000000001', 'staff', true
  ),
  (
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '21100000-0000-4000-8000-000000000003', 'staff', false
  );

insert into public.delivery_quotes (
  id, tenant_id, store_id, provider, provider_quote_id, address_fingerprint,
  amount, currency, quoted_at, expires_at, requested_delivery_at
)
select
  quote.id,
  '21000000-0000-0000-0000-000000000001'::uuid,
  '22000000-0000-0000-0000-000000000001'::uuid,
  'uber_direct', quote.provider_quote_id, repeat(quote.fingerprint_character, 43),
  1000, 'JPY', now() - interval '1 minute', now() + interval '10 minutes',
  now() + interval '2 hours'
from (
  values
    ('23000000-0000-0000-0000-000000000001'::uuid, 'state-quote-a', 'a'),
    ('23000000-0000-0000-0000-000000000002'::uuid, 'state-quote-b', 'b'),
    ('23000000-0000-0000-0000-000000000003'::uuid, 'state-quote-c', 'c')
) as quote(id, provider_quote_id, fingerprint_character);

insert into public.orders (
  id, tenant_id, store_id, delivery_quote_id, public_reference,
  customer_name, customer_email, customer_phone, delivery_address,
  delivery_address_fingerprint, requested_delivery_at, total_quantity,
  acceptance_rule_snapshot, order_status, preparation_status, subtotal,
  tax_total, provider_delivery_quote_amount, customer_delivery_fee,
  delivery_quote_expires_at, total, currency, calculation_version
)
select
  order_fixture.id,
  '21000000-0000-0000-0000-000000000001'::uuid,
  '22000000-0000-0000-0000-000000000001'::uuid,
  order_fixture.quote_id,
  order_fixture.public_reference,
  'State Customer', 'state@example.invalid', '+810000000002',
  '{"line1":"State test"}'::jsonb,
  repeat(order_fixture.fingerprint_character, 43),
  now() + interval '2 hours', 1, '{}'::jsonb,
  order_fixture.order_status, 'not_started', 500, 37, 1000, 1000,
  now() + interval '10 minutes', 1500, 'JPY', 'jpy_tax_inclusive_v1'
from (
  values
    (
      '24000000-0000-0000-0000-000000000001'::uuid,
      '23000000-0000-0000-0000-000000000001'::uuid,
      'state_order_a_0001', 'a', 'pending_payment'
    ),
    (
      '24000000-0000-0000-0000-000000000002'::uuid,
      '23000000-0000-0000-0000-000000000002'::uuid,
      'state_order_b_0001', 'b', 'pending_payment'
    ),
    (
      '24000000-0000-0000-0000-000000000003'::uuid,
      '23000000-0000-0000-0000-000000000003'::uuid,
      'state_order_c_0001', 'c', 'confirmed'
    ),
    (
      '24000000-0000-0000-0000-000000000004'::uuid,
      '23000000-0000-0000-0000-000000000003'::uuid,
      'state_order_d_0001', 'c', 'cancelled'
    ),
    (
      '24000000-0000-0000-0000-000000000005'::uuid,
      '23000000-0000-0000-0000-000000000003'::uuid,
      'state_order_e_0001', 'c', 'problem'
    ),
    (
      '24000000-0000-0000-0000-000000000006'::uuid,
      '23000000-0000-0000-0000-000000000003'::uuid,
      'state_order_f_0001', 'c', 'completed'
    )
) as order_fixture(id, quote_id, public_reference, fingerprint_character, order_status);

insert into public.payments (
  id, tenant_id, store_id, order_id, provider, status, amount, currency
)
values
  (
    '25000000-0000-0000-0000-000000000001',
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001',
    'stripe', 'pending', 1500, 'JPY'
  ),
  (
    '25000000-0000-0000-0000-000000000002',
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000002',
    'stripe', 'pending', 1500, 'JPY'
  ),
  (
    '25000000-0000-0000-0000-000000000003',
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000003',
    'stripe', 'pending', 1500, 'JPY'
  ),
  (
    '25000000-0000-0000-0000-000000000004',
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000004',
    'stripe', 'paid', 1500, 'JPY'
  ),
  (
    '25000000-0000-0000-0000-000000000005',
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000005',
    'stripe', 'paid', 1500, 'JPY'
  ),
  (
    '25000000-0000-0000-0000-000000000006',
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000006',
    'stripe', 'paid', 1500, 'JPY'
  );

insert into public.deliveries (
  id, tenant_id, store_id, order_id, provider, status, delivery_fee, currency
)
values
  (
    '26000000-0000-0000-0000-000000000001',
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001',
    'uber_direct', 'delivering', 1000, 'JPY'
  ),
  (
    '26000000-0000-0000-0000-000000000003',
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000003',
    'uber_direct', 'delivering', 1000, 'JPY'
  );

select throws_ok(
  $$select public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'preparing', 'state-request-prep-unpaid',
    '21100000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'ORDER_PREPARATION_PREREQUISITE_NOT_MET',
  'a pending unpaid order cannot start preparation'
);
select throws_ok(
  $$update public.orders
    set preparation_status = 'preparing'
    where id = '24000000-0000-0000-0000-000000000003'$$,
  'P0001', 'ORDER_PREPARATION_PREREQUISITE_NOT_MET',
  'a direct update cannot prepare a confirmed order with pending payment'
);
do $$
begin
  perform app_private.set_audit_context(
    '22000000-0000-0000-0000-000000000001', null, 'system:test_fixture'
  );
  perform set_config('app.state_request_id', 'state-request-fixture-payment', true);
  update public.payments
  set status = 'failed'
  where id = '25000000-0000-0000-0000-000000000003';
  perform app_private.restore_audit_context(null, null, null);
  perform set_config('app.state_request_id', '', true);
end;
$$;
select throws_ok(
  $$select public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000003', 'preparing', 'state-request-prep-failed',
    '21100000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'ORDER_PREPARATION_PREREQUISITE_NOT_MET',
  'a confirmed order with failed payment cannot start preparation'
);
select throws_ok(
  $$select public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000004', 'preparing', 'state-request-prep-cancelled',
    '21100000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'ORDER_PREPARATION_PREREQUISITE_NOT_MET',
  'a cancelled paid order cannot start preparation'
);
select throws_ok(
  $$select public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000005', 'preparing', 'state-request-prep-problem',
    '21100000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'ORDER_PREPARATION_PREREQUISITE_NOT_MET',
  'a problem paid order cannot start preparation'
);
select throws_ok(
  $$select public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000006', 'preparing', 'state-request-prep-completed',
    '21100000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'ORDER_PREPARATION_PREREQUISITE_NOT_MET',
  'a completed paid order cannot start preparation'
);
select throws_ok(
  $$update public.orders
    set preparation_status = 'ready'
    where id = '24000000-0000-0000-0000-000000000002'$$,
  'P0001', 'INVALID_PREPARATION_TRANSITION',
  'a direct preparation skip is rejected by the database trigger'
);

select is(
  public.record_payment_outcome(
    '22000000-0000-0000-0000-000000000001',
    '25000000-0000-0000-0000-000000000001',
    'paid', 'evt_state_paid_001', 'state-request-payment-001',
    'webhook:payment_provider'
  ),
  'paid',
  'a verified payment outcome is recorded'
);
select is(
  (select last_provider_event_id from public.payments where id = '25000000-0000-0000-0000-000000000001'),
  'evt_state_paid_001',
  'the provider event identity is stored with the outcome'
);
select is(
  (
    select request_id
    from public.audit_logs
    where resource_id = '25000000-0000-0000-0000-000000000001'
      and action = 'payment.status_changed'
  ),
  'state-request-payment-001',
  'the payment transition is audited'
);
select results_eq(
  $$select actor_kind, actor_user_id, system_actor
    from public.audit_logs
    where resource_id = '25000000-0000-0000-0000-000000000001'
      and action = 'payment.status_changed'$$,
  $$values ('webhook'::text, null::uuid, 'webhook:payment_provider'::text)$$,
  'the payment transition records its webhook actor explicitly'
);
select is(
  public.record_payment_outcome(
    '22000000-0000-0000-0000-000000000001',
    '25000000-0000-0000-0000-000000000001',
    'paid', 'evt_state_paid_001', 'state-request-payment-002',
    'webhook:payment_provider'
  ),
  'paid',
  'a duplicate provider outcome is idempotent'
);
select is(
  (
    select count(*)
    from public.audit_logs
    where resource_id = '25000000-0000-0000-0000-000000000001'
      and action = 'payment.status_changed'
  ),
  1::bigint,
  'a duplicate payment outcome creates no duplicate audit log'
);
select throws_ok(
  $$update public.payments
    set status = 'failed'
    where id = '25000000-0000-0000-0000-000000000001'$$,
  'P0001', 'INVALID_PAYMENT_TRANSITION',
  'a completed payment attempt cannot be rewritten directly'
);
select throws_ok(
  $$update public.orders
    set order_status = 'confirmed', preparation_status = 'preparing'
    where id = '24000000-0000-0000-0000-000000000001'$$,
  'P0001', 'ORDER_PREPARATION_PREREQUISITE_NOT_MET',
  'confirmation and preparation cannot be combined into one direct update'
);
select throws_ok(
  $$select public.record_payment_outcome(
    '22000000-0000-0000-0000-000000000001',
    '25000000-0000-0000-0000-000000000002',
    'refunded', 'evt_state_refund_001', 'state-request-payment-003',
    'webhook:payment_provider'
  )$$,
  'P0001', 'INVALID_PAYMENT_OUTCOME',
  'unimplemented refund outcomes are rejected explicitly'
);

select is(
  public.confirm_order(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'state-request-confirm-001',
    'webhook:payment_provider'
  ),
  'confirmed',
  'a paid order is confirmed'
);
select is(
  (select order_status from public.orders where id = '24000000-0000-0000-0000-000000000001'),
  'confirmed',
  'the confirmed order state is persisted'
);
select results_eq(
  $$select job_type, payload ->> 'orderId'
    from public.outbox_jobs
    where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001'$$,
  $$values (
    'send_order_confirmation'::text,
    '24000000-0000-0000-0000-000000000001'::text
  )$$,
  'confirmation enqueues one PII-free notification job'
);
select matches(
  (select payload ->> 'accessGrantId'
   from public.outbox_jobs
   where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001'),
  '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
  'the confirmation job carries a non-secret access grant ID'
);
select is(
  (select payload - array['orderId', 'accessGrantId']
   from public.outbox_jobs
   where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001'),
  '{}'::jsonb,
  'the confirmation job contains no PII or plaintext token'
);

insert into public.order_access_tokens (
  id, tenant_id, store_id, order_id, token_hash, purpose, expires_at
)
values
  (
    '27000000-0000-0000-0000-000000000001',
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001',
    repeat('o', 43), 'email_link', now() + interval '1 day'
  ),
  (
    '27000000-0000-0000-0000-000000000002',
    '21000000-0000-0000-0000-000000000001',
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001',
    repeat('c', 43), 'checkout_session', now() + interval '1 day'
  );

create temporary table issued_email_grant on commit drop as
select public.issue_order_email_access_grant(
  '24000000-0000-0000-0000-000000000001',
  (select (payload ->> 'accessGrantId')::uuid
   from public.outbox_jobs
   where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001'),
  repeat('g', 43)
) as context;

select results_eq(
  $$select context ->> 'public_reference', context ->> 'customer_email'
    from issued_email_grant$$,
  $$values ('state_order_a_0001'::text, 'state@example.invalid'::text)$$,
  'grant issue returns only the delivery context needed by the worker'
);
select results_eq(
  $$select purpose, token_hash, revoked_at is null
    from public.order_access_tokens
    where id = (
      select (payload ->> 'accessGrantId')::uuid
      from public.outbox_jobs
      where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001'
    )$$,
  $$values ('email_link'::text, repeat('g', 43), true)$$,
  'grant issue stores only the email token hash as an active email link'
);
select ok(
  (select token.expires_at >= orders.requested_delivery_at + interval '7 days'
   from public.order_access_tokens as token
   join public.orders as orders on orders.id = token.order_id
   where token.id = (
     select (payload ->> 'accessGrantId')::uuid
     from public.outbox_jobs
     where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001'
   )),
  'the email grant remains valid through seven days after delivery'
);
select is(
  (select count(*)
   from public.order_access_tokens
   where id = (
     select (payload ->> 'accessGrantId')::uuid
     from public.outbox_jobs
     where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001'
   )),
  1::bigint,
  'repeating grant issue does not create another token'
) from (
  select public.issue_order_email_access_grant(
    '24000000-0000-0000-0000-000000000001',
    (select (payload ->> 'accessGrantId')::uuid
     from public.outbox_jobs
     where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001'),
    repeat('g', 43)
  )
) as retry;
select throws_ok(
  format(
    'select public.issue_order_email_access_grant(%L, %L, %L)',
    '24000000-0000-0000-0000-000000000001',
    (select payload ->> 'accessGrantId'
     from public.outbox_jobs
     where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001'),
    repeat('x', 43)
  ),
  'P0001', 'ACCESS_GRANT_CONFLICT',
  'a grant ID cannot be replayed with a different token hash'
);
select throws_ok(
  $$select public.issue_order_email_access_grant(
    '24000000-0000-0000-0000-000000000001',
    '28000000-0000-0000-0000-000000000001', repeat('u', 43)
  )$$,
  'P0001', 'ACCESS_GRANT_INVALID',
  'an access grant must belong to the matching confirmation job'
);
select ok(
  public.activate_order_email_access_grant(
    (select (payload ->> 'accessGrantId')::uuid
     from public.outbox_jobs
     where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001')
  ),
  'the delivered email grant is activated'
);
select ok(
  (select revoked_at is not null from public.order_access_tokens
   where id = '27000000-0000-0000-0000-000000000001'),
  'activation revokes an older email link'
);
select ok(
  (select revoked_at is null from public.order_access_tokens
   where id = '27000000-0000-0000-0000-000000000002'),
  'activation preserves the checkout session token'
);
select is(
  public.confirm_order(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'state-request-confirm-002',
    'webhook:payment_provider'
  ),
  'confirmed',
  'replaying confirmation is idempotent'
);
select is(
  (
    select count(*)
    from public.outbox_jobs
    where payload ->> 'orderId' = '24000000-0000-0000-0000-000000000001'
      and job_type = 'send_order_confirmation'
  ),
  1::bigint,
  'replaying confirmation creates no duplicate outbox job'
);
select throws_ok(
  $$select public.confirm_order(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000002', 'state-request-confirm-003',
    'webhook:payment_provider'
  )$$,
  'P0001', 'ORDER_CONFIRMATION_PREREQUISITE_NOT_MET',
  'an unpaid order cannot be confirmed'
);
select throws_ok(
  $$select public.complete_order(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'state-request-complete-001',
    'webhook:delivery_provider'
  )$$,
  'P0001', 'ORDER_COMPLETION_PREREQUISITE_NOT_MET',
  'an order cannot complete before preparation and delivery finish'
);

select throws_ok(
  $$select public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'preparing',
    'state-request-prep-other-user',
    '21100000-0000-4000-8000-000000000002'
  )$$,
  'P0001', 'ADMIN_ACTOR_FORBIDDEN',
  'a user without a store membership cannot operate preparation'
);
select throws_ok(
  $$select public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'preparing',
    'state-request-prep-inactive-user',
    '21100000-0000-4000-8000-000000000003'
  )$$,
  'P0001', 'ADMIN_ACTOR_FORBIDDEN',
  'an inactive store membership cannot operate preparation'
);

select is(
  public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'preparing', 'state-request-prep-001',
    '21100000-0000-4000-8000-000000000001'
  ),
  'preparing',
  'a confirmed paid order starts preparation'
);
select is(
  (select preparation_status from public.orders where id = '24000000-0000-0000-0000-000000000001'),
  'preparing',
  'the preparation state is persisted'
);
select is(
  (
    select request_id
    from public.audit_logs
    where resource_id = '24000000-0000-0000-0000-000000000001'
      and action = 'order.preparation_changed'
  ),
  'state-request-prep-001',
  'the preparation transition records its request ID'
);
select results_eq(
  $$select actor_kind, actor_user_id, system_actor
    from public.audit_logs
    where resource_id = '24000000-0000-0000-0000-000000000001'
      and action = 'order.preparation_changed'
      and metadata ->> 'to' = 'preparing'$$,
  $$values (
    'user'::text,
    '21100000-0000-4000-8000-000000000001'::uuid,
    null::text
  )$$,
  'the preparation transition records the active human actor'
);
select is(
  public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'preparing', 'state-request-prep-002',
    '21100000-0000-4000-8000-000000000001'
  ),
  'preparing',
  'replaying the same preparation target is idempotent'
);
select is(
  (
    select count(*)
    from public.audit_logs
    where resource_id = '24000000-0000-0000-0000-000000000001'
      and action = 'order.preparation_changed'
  ),
  1::bigint,
  'an idempotent preparation replay creates no duplicate audit log'
);

select is(
  public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'ready', 'state-request-prep-003',
    '21100000-0000-4000-8000-000000000001'
  ),
  'ready',
  'preparation advances from preparing to ready'
);
select throws_ok(
  $$update public.deliveries
    set status = 'delivered'
    where id = '26000000-0000-0000-0000-000000000003'$$,
  'P0001', 'AUDIT_CONTEXT_REQUIRED',
  'a delivery state cannot change without an explicit audit actor'
);
do $$
begin
  perform app_private.set_audit_context(
    '22000000-0000-0000-0000-000000000001',
    null,
    'webhook:delivery_provider'
  );
  perform set_config('app.state_request_id', 'state-request-delivery-001', true);
  update public.deliveries
  set status = 'delivered'
  where id = '26000000-0000-0000-0000-000000000001';
  perform app_private.restore_audit_context(null, null, null);
  perform set_config('app.state_request_id', '', true);
end;
$$;
select results_eq(
  $$select actor_kind, actor_user_id, system_actor, request_id
    from public.audit_logs
    where resource_id = '26000000-0000-0000-0000-000000000001'
      and action = 'delivery.status_changed'$$,
  $$values (
    'webhook'::text,
    null::uuid,
    'webhook:delivery_provider'::text,
    'state-request-delivery-001'::text
  )$$,
  'the delivery transition records its provider actor and request'
);
select is(
  public.complete_order(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'state-request-complete-002',
    'webhook:delivery_provider'
  ),
  'completed',
  'a paid, ready, delivered order completes'
);
select is(
  (select order_status from public.orders where id = '24000000-0000-0000-0000-000000000001'),
  'completed',
  'the completed order state is persisted'
);
select is(
  public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000001', 'ready', 'state-request-prep-completed-replay',
    '21100000-0000-4000-8000-000000000001'
  ),
  'ready',
  'a completed order can replay its current preparation state as a no-op'
);
select is(
  (select count(*)
   from public.audit_logs
   where resource_id = '24000000-0000-0000-0000-000000000001'
     and action = 'order.preparation_changed'),
  2::bigint,
  'a completed preparation replay creates no additional audit log'
);
select is(
  (
    select request_id
    from public.audit_logs
    where resource_id = '24000000-0000-0000-0000-000000000001'
      and action = 'order.status_changed'
      and metadata ->> 'to' = 'completed'
  ),
  'state-request-complete-002',
  'completion is audited in the same transaction'
);
select throws_ok(
  $$update public.orders
    set order_status = 'confirmed'
    where id = '24000000-0000-0000-0000-000000000001'$$,
  'P0001', 'INVALID_ORDER_TRANSITION',
  'a completed order cannot move backward'
);
select throws_ok(
  $$update public.deliveries
    set status = 'failed'
    where id = '26000000-0000-0000-0000-000000000001'$$,
  'P0001', 'INVALID_DELIVERY_TRANSITION',
  'a delivered shipment cannot invalidate a completed order'
);
select throws_ok(
  $$update public.orders
    set order_status = 'completed'
    where id = '24000000-0000-0000-0000-000000000003'$$,
  'P0001', 'ORDER_COMPLETION_PREREQUISITE_NOT_MET',
  'direct updates cannot bypass completion prerequisites'
);
select throws_ok(
  $$select public.confirm_order(
    '22000000-0000-0000-0000-000000000099',
    '24000000-0000-0000-0000-000000000002', 'state-request-store-001',
    'webhook:payment_provider'
  )$$,
  'P0001', 'ORDER_NOT_FOUND',
  'a state function cannot address an order outside the required store boundary'
);
select throws_ok(
  $$select public.transition_order_preparation(
    '22000000-0000-0000-0000-000000000001',
    '24000000-0000-0000-0000-000000000002', 'preparing', 'short',
    '21100000-0000-4000-8000-000000000001'
  )$$,
  'P0001', 'STATE_REQUEST_ID_INVALID',
  'state changes require a valid request ID'
);

select * from finish();
rollback;
