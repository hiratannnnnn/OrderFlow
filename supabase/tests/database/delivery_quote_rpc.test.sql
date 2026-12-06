begin;

select plan(13);

select has_function(
  'public', 'get_delivery_quote_context', array['text'],
  'delivery quote context function exists'
);
select has_function(
  'public', 'save_delivery_quote',
  array['uuid', 'text', 'text', 'text', 'integer', 'text', 'timestamp with time zone', 'timestamp with time zone', 'timestamp with time zone'],
  'delivery quote persistence function exists'
);
select ok(
  not has_function_privilege('anon', 'public.get_delivery_quote_context(text)', 'EXECUTE'),
  'anonymous clients cannot read trusted pickup configuration'
);
select ok(
  has_function_privilege('service_role', 'public.get_delivery_quote_context(text)', 'EXECUTE'),
  'the server service role can load quote context'
);
select ok(
  not has_table_privilege('service_role', 'public.delivery_quotes', 'INSERT'),
  'the service role cannot bypass the quote persistence function'
);

insert into public.tenants (id, name)
values ('41000000-0000-0000-0000-000000000001', 'Delivery quote tenant');

insert into public.stores (
  id, tenant_id, slug, name, time_zone,
  delivery_pickup_address, delivery_pickup_latitude,
  delivery_pickup_longitude, delivery_provider_store_id
) values (
  '42000000-0000-0000-0000-000000000001',
  '41000000-0000-0000-0000-000000000001',
  'delivery-store', 'Delivery store', 'Asia/Tokyo',
  '{"street_address":["架空町1-1"],"city":"藤井寺市","state":"大阪府","zip_code":"583-0000","country":"JP"}',
  34.57, 135.59, 'store-42'
);

create temporary table quote_context on commit drop as
select public.get_delivery_quote_context('delivery-store') as payload;

select is(
  (select payload ->> 'store_id' from quote_context),
  '42000000-0000-0000-0000-000000000001',
  'quote context resolves the internal store on the server'
);
select is(
  (select payload -> 'pickup_address' -> 'street_address' ->> 0 from quote_context),
  '架空町1-1',
  'quote context returns the trusted structured pickup address'
);
select is(
  (select payload ->> 'provider_store_id' from quote_context),
  'store-42',
  'quote context returns the optional provider store reference'
);

create temporary table saved_quote on commit drop as
select public.save_delivery_quote(
  '42000000-0000-0000-0000-000000000001',
  'uber_direct', 'dqt_test_1', repeat('a', 43), 850, 'jpy',
  now(), now() + interval '15 minutes', now() + interval '2 hours'
) as id;

select is(
  (select quote.amount from public.delivery_quotes quote join saved_quote on quote.id = saved_quote.id),
  850,
  'the trusted provider amount is persisted'
);
select is(
  (select quote.currency from public.delivery_quotes quote join saved_quote on quote.id = saved_quote.id),
  'JPY',
  'currency is normalized before persistence'
);
select is(
  (select quote.tenant_id::text from public.delivery_quotes quote join saved_quote on quote.id = saved_quote.id),
  '41000000-0000-0000-0000-000000000001',
  'tenant identity is derived from the trusted store'
);
select throws_ok(
  $$select public.get_delivery_quote_context('missing-store')$$,
  'P0001', 'STORE_NOT_FOUND',
  'an unknown store is rejected'
);
select throws_ok(
  $$select public.save_delivery_quote(
      '42000000-0000-0000-0000-000000000001',
      'uber_direct', 'dqt_test_1', repeat('b', 43), 900, 'JPY',
      now(), now() + interval '15 minutes', now() + interval '3 hours'
    )$$,
  'P0001', 'DELIVERY_QUOTE_ALREADY_SAVED',
  'the same provider quote cannot be persisted twice'
);

select * from finish();
rollback;
