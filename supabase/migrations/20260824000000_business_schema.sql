begin;

create extension if not exists btree_gist with schema extensions;

create function app_private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function app_private.set_updated_at() from public;

create function app_private.is_valid_time_zone(value text)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_timezone_names() where name = value);
$$;
revoke all on function app_private.is_valid_time_zone(text) from public;

alter table public.stores add column slug text;
alter table public.stores add column time_zone text not null default 'UTC';
update public.stores set slug = 'store-' || left(replace(id::text, '-', ''), 12) where slug is null;
alter table public.stores alter column slug set not null;
alter table public.stores add constraint stores_slug_format_check
  check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 3 and 63);
alter table public.stores add constraint stores_slug_key unique (slug);
alter table public.stores add constraint stores_time_zone_check
  check (app_private.is_valid_time_zone(time_zone));

create table public.products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  name text not null check (char_length(name) between 1 and 200),
  description text not null default '' check (char_length(description) <= 5000),
  image_path text check (image_path is null or char_length(image_path) between 1 and 1024),
  availability_status text not null default 'available'
    check (availability_status in ('available', 'sold_out', 'suspended')),
  publication_status text not null default 'draft'
    check (publication_status in ('draft', 'published', 'archived')),
  display_order integer not null default 0 check (display_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id) references public.stores(tenant_id, id) on delete restrict,
  unique (tenant_id, store_id, id)
);
create index products_store_display_idx on public.products (store_id, display_order, id)
  where publication_status <> 'archived';

create table public.tax_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  code text not null check (code ~ '^[a-z][a-z0-9_]{0,49}$'),
  rate_basis_points integer not null check (rate_basis_points between 0 and 10000),
  pricing_mode text not null check (pricing_mode in ('tax_inclusive')),
  effective_from timestamptz not null,
  effective_until timestamptz,
  effective_period tstzrange generated always as (tstzrange(effective_from, effective_until, '[)')) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id) references public.stores(tenant_id, id) on delete restrict,
  check (effective_until is null or effective_until > effective_from),
  unique (tenant_id, store_id, id),
  exclude using gist (store_id with =, code with =, effective_period with &&)
);

create table public.product_prices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  product_id uuid not null,
  tax_rule_id uuid not null,
  amount integer not null check (amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  effective_from timestamptz not null,
  effective_until timestamptz,
  effective_period tstzrange generated always as (tstzrange(effective_from, effective_until, '[)')) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id, product_id)
    references public.products(tenant_id, store_id, id) on delete restrict,
  foreign key (tenant_id, store_id, tax_rule_id)
    references public.tax_rules(tenant_id, store_id, id) on delete restrict,
  check (effective_until is null or effective_until > effective_from),
  unique (tenant_id, store_id, id),
  exclude using gist (product_id with =, effective_period with &&)
);
create index product_prices_store_effective_idx
  on public.product_prices (store_id, effective_from, effective_until);

create table public.order_acceptance_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  lead_time_min_minutes integer not null check (lead_time_min_minutes >= 0),
  lead_time_max_minutes integer,
  lead_time_range int4range generated always as
    (int4range(lead_time_min_minutes, lead_time_max_minutes, '[)')) stored,
  max_total_quantity integer check (max_total_quantity is null or max_total_quantity > 0),
  effective_from timestamptz not null,
  effective_until timestamptz,
  effective_period tstzrange generated always as (tstzrange(effective_from, effective_until, '[)')) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id) references public.stores(tenant_id, id) on delete restrict,
  check (lead_time_max_minutes is null or lead_time_max_minutes > lead_time_min_minutes),
  check (effective_until is null or effective_until > effective_from),
  unique (tenant_id, store_id, id),
  exclude using gist (store_id with =, lead_time_range with &&, effective_period with &&)
);
create index order_acceptance_rules_store_effective_idx
  on public.order_acceptance_rules (store_id, effective_from, effective_until);

create table public.delivery_quotes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  provider text not null check (provider ~ '^[a-z][a-z0-9_]{1,49}$'),
  provider_quote_id text not null check (char_length(provider_quote_id) between 1 and 255),
  address_fingerprint text not null check (char_length(address_fingerprint) = 43),
  amount integer not null check (amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  quoted_at timestamptz not null,
  expires_at timestamptz not null,
  requested_delivery_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id) references public.stores(tenant_id, id) on delete restrict,
  check (expires_at > quoted_at),
  unique (provider, provider_quote_id),
  unique (tenant_id, store_id, id, address_fingerprint, requested_delivery_at, expires_at, amount, currency)
);
create index delivery_quotes_expiry_idx on public.delivery_quotes (store_id, expires_at)
  where used_at is null;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  delivery_quote_id uuid not null,
  public_reference text not null check (public_reference ~ '^[A-Za-z0-9_-]{16,64}$'),
  customer_name text not null check (char_length(customer_name) between 1 and 200),
  customer_email text not null check (char_length(customer_email) between 3 and 320),
  customer_phone text not null check (char_length(customer_phone) between 5 and 40),
  delivery_address jsonb not null check (jsonb_typeof(delivery_address) = 'object'),
  delivery_address_fingerprint text not null check (char_length(delivery_address_fingerprint) = 43),
  requested_delivery_at timestamptz not null,
  total_quantity integer not null check (total_quantity > 0),
  acceptance_rule_snapshot jsonb not null check (jsonb_typeof(acceptance_rule_snapshot) = 'object'),
  order_status text not null default 'pending_payment'
    check (order_status in ('pending_payment', 'confirmed', 'completed', 'cancelled', 'problem')),
  preparation_status text not null default 'not_started'
    check (preparation_status in ('not_started', 'preparing', 'ready')),
  subtotal integer not null check (subtotal >= 0),
  tax_total integer not null check (tax_total >= 0 and tax_total <= subtotal),
  provider_delivery_quote_amount integer not null check (provider_delivery_quote_amount >= 0),
  customer_delivery_fee integer not null check (customer_delivery_fee >= 0),
  delivery_quote_expires_at timestamptz not null,
  total integer not null check (total >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  calculation_version text not null check (char_length(calculation_version) between 1 and 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (
    tenant_id, store_id, delivery_quote_id, delivery_address_fingerprint,
    requested_delivery_at, delivery_quote_expires_at, provider_delivery_quote_amount, currency
  ) references public.delivery_quotes (
    tenant_id, store_id, id, address_fingerprint,
    requested_delivery_at, expires_at, amount, currency
  ) on delete restrict,
  check (provider_delivery_quote_amount = customer_delivery_fee),
  check (total = subtotal + customer_delivery_fee),
  unique (public_reference),
  unique (tenant_id, store_id, id),
  unique (tenant_id, store_id, id, total, currency)
);
comment on column public.orders.customer_email is
  'Order-contact PII. Do not include in logs, audit metadata, or public responses.';
comment on column public.orders.customer_phone is
  'Order-contact PII. Do not include in logs, audit metadata, or unmasked public responses.';
comment on column public.orders.delivery_address is
  'Delivery PII. Return only the minimum masked representation to customer status pages.';
create index orders_store_created_idx on public.orders (store_id, created_at desc);
create index orders_store_status_idx on public.orders (store_id, order_status, preparation_status, created_at);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  order_id uuid not null,
  product_id uuid not null,
  product_name_snapshot text not null check (char_length(product_name_snapshot) between 1 and 200),
  unit_price_snapshot integer not null check (unit_price_snapshot >= 0),
  tax_rate_basis_points_snapshot integer not null check (tax_rate_basis_points_snapshot between 0 and 10000),
  tax_amount_snapshot integer not null check (tax_amount_snapshot >= 0),
  quantity integer not null check (quantity > 0),
  options_snapshot jsonb not null default '[]'::jsonb
    check (jsonb_typeof(options_snapshot) in ('array', 'object')),
  line_total integer not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id, order_id)
    references public.orders(tenant_id, store_id, id) on delete restrict,
  foreign key (tenant_id, store_id, product_id)
    references public.products(tenant_id, store_id, id) on delete restrict,
  check (line_total = unit_price_snapshot * quantity),
  check (tax_amount_snapshot <= line_total),
  unique (tenant_id, store_id, id)
);
create index order_items_order_idx on public.order_items (order_id, id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  order_id uuid not null,
  provider text not null check (provider ~ '^[a-z][a-z0-9_]{1,49}$'),
  provider_checkout_id text check (provider_checkout_id is null or char_length(provider_checkout_id) between 1 and 255),
  provider_payment_id text check (provider_payment_id is null or char_length(provider_payment_id) between 1 and 255),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed', 'refunded', 'partially_refunded')),
  amount integer not null check (amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  last_provider_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id, order_id, amount, currency)
    references public.orders(tenant_id, store_id, id, total, currency) on delete restrict,
  unique (tenant_id, store_id, id),
  unique (provider, provider_checkout_id),
  unique (provider, provider_payment_id)
);
create index payments_order_created_idx on public.payments (order_id, created_at desc);

create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  order_id uuid not null,
  provider text not null check (provider ~ '^[a-z][a-z0-9_]{1,49}$'),
  provider_quote_id text,
  provider_delivery_id text,
  status text not null default 'not_requested'
    check (status in ('not_requested', 'delivery_requested', 'courier_assigned', 'pickup_in_progress', 'picked_up', 'delivering', 'delivered', 'failed', 'cancelled')),
  delivery_fee integer not null check (delivery_fee >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  estimated_pickup_at timestamptz,
  estimated_dropoff_at timestamptz,
  last_provider_event_id text,
  last_synced_at timestamptz,
  failure_code text,
  failure_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id, order_id)
    references public.orders(tenant_id, store_id, id) on delete restrict,
  unique (tenant_id, store_id, id),
  unique (provider, provider_delivery_id)
);
create unique index deliveries_one_active_per_order_idx on public.deliveries (order_id)
  where status in ('not_requested', 'delivery_requested', 'courier_assigned', 'pickup_in_progress', 'picked_up', 'delivering');

create table public.order_access_tokens (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  order_id uuid not null,
  token_hash text not null check (char_length(token_hash) = 43),
  expires_at timestamptz not null,
  exchanged_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id, order_id)
    references public.orders(tenant_id, store_id, id) on delete cascade,
  check (expires_at > created_at),
  unique (token_hash),
  unique (tenant_id, store_id, id)
);
comment on column public.order_access_tokens.token_hash is
  'SHA-256 base64url hash only. Never persist the plaintext order access token.';
create index order_access_tokens_order_idx on public.order_access_tokens (order_id, expires_at)
  where revoked_at is null;

create table public.outbox_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  job_type text not null check (job_type ~ '^[a-z][a-z0-9_]{1,99}$'),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 10 check (max_attempts > 0),
  available_at timestamptz not null default now(),
  locked_by text,
  locked_until timestamptz,
  last_error_code text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id) references public.stores(tenant_id, id) on delete restrict,
  check (
    (status = 'processing' and locked_by is not null and locked_until is not null)
    or (status <> 'processing' and locked_by is null and locked_until is null)
  ),
  check (
    (status = 'completed' and completed_at is not null)
    or (status <> 'completed' and completed_at is null)
  ),
  unique (tenant_id, store_id, id)
);
comment on column public.outbox_jobs.payload is
  'Identifiers and allowlisted job input only. Do not store secrets or unnecessary PII.';
create index outbox_jobs_claim_idx on public.outbox_jobs (available_at, created_at)
  where status in ('pending', 'failed');

create trigger tenants_set_updated_at before update on public.tenants for each row execute function app_private.set_updated_at();
create trigger stores_set_updated_at before update on public.stores for each row execute function app_private.set_updated_at();
create trigger admin_memberships_set_updated_at before update on public.admin_memberships for each row execute function app_private.set_updated_at();
create trigger idempotency_records_set_updated_at before update on public.idempotency_records for each row execute function app_private.set_updated_at();
create trigger webhook_events_set_updated_at before update on public.webhook_events for each row execute function app_private.set_updated_at();
create trigger products_set_updated_at before update on public.products for each row execute function app_private.set_updated_at();
create trigger tax_rules_set_updated_at before update on public.tax_rules for each row execute function app_private.set_updated_at();
create trigger product_prices_set_updated_at before update on public.product_prices for each row execute function app_private.set_updated_at();
create trigger order_acceptance_rules_set_updated_at before update on public.order_acceptance_rules for each row execute function app_private.set_updated_at();
create trigger delivery_quotes_set_updated_at before update on public.delivery_quotes for each row execute function app_private.set_updated_at();
create trigger orders_set_updated_at before update on public.orders for each row execute function app_private.set_updated_at();
create trigger order_items_set_updated_at before update on public.order_items for each row execute function app_private.set_updated_at();
create trigger payments_set_updated_at before update on public.payments for each row execute function app_private.set_updated_at();
create trigger deliveries_set_updated_at before update on public.deliveries for each row execute function app_private.set_updated_at();
create trigger order_access_tokens_set_updated_at before update on public.order_access_tokens for each row execute function app_private.set_updated_at();
create trigger outbox_jobs_set_updated_at before update on public.outbox_jobs for each row execute function app_private.set_updated_at();

alter table public.products enable row level security;
alter table public.product_prices enable row level security;
alter table public.tax_rules enable row level security;
alter table public.order_acceptance_rules enable row level security;
alter table public.delivery_quotes enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.deliveries enable row level security;
alter table public.order_access_tokens enable row level security;
alter table public.outbox_jobs enable row level security;

create policy products_select_for_members on public.products for select to authenticated
using ((select app_private.can_access_store(products.store_id)));
create policy product_prices_select_for_members on public.product_prices for select to authenticated
using ((select app_private.can_access_store(product_prices.store_id)));
create policy tax_rules_select_for_members on public.tax_rules for select to authenticated
using ((select app_private.can_access_store(tax_rules.store_id)));
create policy acceptance_rules_select_for_members on public.order_acceptance_rules for select to authenticated
using ((select app_private.can_access_store(order_acceptance_rules.store_id)));

revoke all on public.products, public.product_prices, public.tax_rules,
  public.order_acceptance_rules, public.delivery_quotes, public.orders,
  public.order_items, public.payments, public.deliveries,
  public.order_access_tokens, public.outbox_jobs from anon, authenticated;
grant select on public.products, public.product_prices, public.tax_rules,
  public.order_acceptance_rules to authenticated;

commit;
