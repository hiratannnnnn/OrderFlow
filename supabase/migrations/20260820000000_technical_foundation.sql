begin;

create extension if not exists pgcrypto;
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  name text not null check (char_length(name) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id)
);

create table public.admin_memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  store_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role ~ '^[a-z][a-z0-9_]{1,49}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, store_id)
    references public.stores(tenant_id, id) on delete cascade,
  unique (store_id, user_id)
);

create index admin_memberships_user_store_active_idx
  on public.admin_memberships (user_id, store_id)
  where is_active;

create function app_private.can_access_store(target_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_memberships membership
    where membership.store_id = target_store_id
      and membership.user_id = (select auth.uid())
      and membership.is_active
  );
$$;

revoke all on function app_private.can_access_store(uuid) from public;
grant execute on function app_private.can_access_store(uuid) to authenticated;

alter table public.tenants enable row level security;
alter table public.stores enable row level security;
alter table public.admin_memberships enable row level security;

create policy tenants_select_for_members
  on public.tenants for select to authenticated
  using (
    exists (
      select 1
      from public.admin_memberships membership
      where membership.tenant_id = tenants.id
        and membership.user_id = (select auth.uid())
        and membership.is_active
    )
  );

create policy stores_select_for_members
  on public.stores for select to authenticated
  using ((select app_private.can_access_store(stores.id)));

create policy memberships_select_own
  on public.admin_memberships for select to authenticated
  using (user_id = (select auth.uid()) and is_active);

revoke all on public.tenants, public.stores, public.admin_memberships from anon;
revoke insert, update, delete on public.tenants, public.stores, public.admin_memberships
  from authenticated;
grant select on public.tenants, public.stores, public.admin_memberships to authenticated;

create table public.idempotency_records (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (char_length(scope) between 1 and 100),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  request_hash text not null check (char_length(request_hash) = 43),
  status text not null check (status in ('processing', 'completed', 'failed')),
  response_status integer check (response_status between 100 and 599),
  response_body jsonb,
  locked_until timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (scope, idempotency_key),
  check (
    (status = 'completed' and response_status is not null and completed_at is not null)
    or status <> 'completed'
  )
);

comment on column public.idempotency_records.response_body is
  'Must contain only the minimal replayable response. Do not store secrets or unnecessary personal data.';

create index idempotency_records_cleanup_idx
  on public.idempotency_records (updated_at);

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (char_length(provider) between 1 and 50),
  provider_event_id text not null check (char_length(provider_event_id) between 1 and 255),
  event_type text not null check (char_length(event_type) between 1 and 150),
  provider_occurred_at timestamptz not null,
  payload_hash text not null check (char_length(payload_hash) = 43),
  status text not null check (status in ('received', 'processing', 'processed', 'ignored', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error_code text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

comment on table public.webhook_events is
  'Webhook inbox. Raw payloads are intentionally excluded; retain only the verified event identity and payload hash.';

create index webhook_events_pending_idx
  on public.webhook_events (status, received_at)
  where status in ('received', 'failed');

create table public.audit_logs (
  id bigint generated always as identity primary key,
  tenant_id uuid references public.tenants(id) on delete restrict,
  store_id uuid references public.stores(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 1 and 100),
  resource_type text not null check (char_length(resource_type) between 1 and 100),
  resource_id text,
  request_id text not null check (char_length(request_id) between 8 and 128),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on column public.audit_logs.metadata is
  'Allowlisted operational metadata only. Do not store tokens, secrets, card data, addresses, phone numbers, or email addresses.';

create index audit_logs_store_created_idx
  on public.audit_logs (store_id, created_at desc);

create function app_private.reject_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs are append-only';
end;
$$;

revoke all on function app_private.reject_audit_log_mutation() from public;

create trigger audit_logs_reject_update
before update on public.audit_logs
for each row execute function app_private.reject_audit_log_mutation();

create trigger audit_logs_reject_delete
before delete on public.audit_logs
for each row execute function app_private.reject_audit_log_mutation();

alter table public.idempotency_records enable row level security;
alter table public.webhook_events enable row level security;
alter table public.audit_logs enable row level security;

revoke all on public.idempotency_records, public.webhook_events, public.audit_logs
  from anon, authenticated;

commit;
