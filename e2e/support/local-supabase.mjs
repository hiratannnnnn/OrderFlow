import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

export const fixture = Object.freeze({
  adminEmail: "e2e-admin@example.invalid",
  adminUserId: "e2000000-0000-4000-8000-000000000007",
  otherStoreId: "e2000000-0000-4000-8000-000000000008",
  productId: "e2000000-0000-4000-8000-000000000003",
  secondProductId: "e2000000-0000-4000-8000-000000000009",
  thirdProductId: "e2000000-0000-4000-8000-000000000010",
  storeId: "e2000000-0000-4000-8000-000000000002",
  storeSlug: "e2e-customer-store",
  tenantId: "e2000000-0000-4000-8000-000000000001",
});

export function readLocalSupabaseStatus() {
  const output = execFileSync(
    "pnpm",
    ["exec", "supabase", "status", "-o", "json"],
    {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const status = JSON.parse(output);
  for (const key of [
    "API_URL",
    "MAILPIT_URL",
    "PUBLISHABLE_KEY",
    "SECRET_KEY",
  ]) {
    if (typeof status[key] !== "string" || status[key].length === 0) {
      throw new Error(`Local Supabase status is missing ${key}`);
    }
  }
  return status;
}

export function runLocalSql(sql) {
  executeLocalSql(sql, false);
}

export function queryLocalSql(sql) {
  return executeLocalSql(sql, true).trim();
}

export async function cleanupFixtureStorage() {
  const paths = queryLocalSql(`
select name
from storage.objects
where bucket_id = 'product-images'
  and name like '${fixture.storeId}/%'
order by name;
`)
    .split("\n")
    .map((path) => path.trim())
    .filter(Boolean);
  if (paths.length === 0) {
    return;
  }

  const status = readLocalSupabaseStatus();
  const client = createClient(status.API_URL, status.SECRET_KEY, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
  const { error } = await client.storage.from("product-images").remove(paths);
  if (error !== null) {
    throw new Error("Could not remove the fixture product images", {
      cause: error,
    });
  }
}

export async function setupFixtureAdministrator() {
  const status = readLocalSupabaseStatus();
  const client = createClient(status.API_URL, status.SECRET_KEY, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
  const { error } = await client.auth.admin.createUser({
    email: fixture.adminEmail,
    email_confirm: true,
    id: fixture.adminUserId,
  });
  if (error !== null) {
    throw new Error("Could not create the fixture administrator", {
      cause: error,
    });
  }
  runLocalSql(adminMembershipSql);
}

function executeLocalSql(sql, captureOutput) {
  const config = readFileSync(resolve("supabase/config.toml"), "utf8");
  const projectId = config.match(/^project_id\s*=\s*"([a-zA-Z0-9_-]+)"/m)?.[1];
  if (!projectId) throw new Error("supabase/config.toml has no project_id");

  const args = [
    "exec",
    "-i",
    `supabase_db_${projectId}`,
    "psql",
    "-X",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    "-U",
    "postgres",
    "-d",
    "postgres",
  ];
  if (captureOutput) args.push("--tuples-only", "--no-align");

  return execFileSync("docker", args, {
    cwd: process.cwd(),
    encoding: captureOutput ? "utf8" : undefined,
    input: sql,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

export const cleanupDevelopmentSql = `
begin;
set local session_replication_role = replica;
delete from public.audit_logs where tenant_id = '${fixture.tenantId}';
delete from public.outbox_jobs where tenant_id = '${fixture.tenantId}';
delete from public.order_access_tokens where tenant_id = '${fixture.tenantId}';
delete from public.deliveries where tenant_id = '${fixture.tenantId}';
delete from public.payments where tenant_id = '${fixture.tenantId}';
delete from public.order_items where tenant_id = '${fixture.tenantId}';
delete from public.orders where tenant_id = '${fixture.tenantId}';
delete from public.delivery_quotes where tenant_id = '${fixture.tenantId}';
delete from public.idempotency_records where scope = 'checkout:${fixture.storeId}';
delete from public.admin_memberships where tenant_id = '${fixture.tenantId}';
commit;
delete from auth.users where id = '${fixture.adminUserId}';
`;

export const cleanupSql = `
${cleanupDevelopmentSql}
begin;
set local session_replication_role = replica;
delete from public.product_prices where tenant_id = '${fixture.tenantId}';
delete from public.order_acceptance_rules where tenant_id = '${fixture.tenantId}';
delete from public.tax_rules where tenant_id = '${fixture.tenantId}';
delete from public.products where tenant_id = '${fixture.tenantId}';
delete from public.stores where tenant_id = '${fixture.tenantId}';
delete from public.tenants where id = '${fixture.tenantId}';
commit;
`;

const fixtureConfigurationSql = `
insert into public.tenants (id, name)
values ('${fixture.tenantId}', 'E2E customer tenant');

insert into public.stores (
  id, tenant_id, slug, name, time_zone, delivery_pickup_address
) values
  (
    '${fixture.storeId}',
    '${fixture.tenantId}',
    '${fixture.storeSlug}',
    'OrderFlow Demo Store',
    'Asia/Tokyo',
    '{"country":"JP","state":"大阪府","city":"藤井寺市","zip_code":"5830000","street_address":["架空町1-1"]}'::jsonb
  ),
  (
    '${fixture.otherStoreId}',
    '${fixture.tenantId}',
    'e2e-inaccessible-store',
    'E2E 権限外店舗',
    'Asia/Tokyo',
    null
  );

insert into public.products (
  id, tenant_id, store_id, name, description,
  availability_status, publication_status, display_order, content_quantity
) values
  (
    '${fixture.productId}',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'シュークリームA 4個セット',
    '商品Aを4個詰め合わせる、小人数向けのセット案です。',
    'available',
    'published',
    1,
    4
  ),
  (
    '${fixture.secondProductId}',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'シュークリームA 6個セット',
    '商品Aを6個詰め合わせる、標準サイズのセット案です。',
    'available',
    'published',
    2,
    6
  ),
  (
    '${fixture.thirdProductId}',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'シュークリームA 10個セット',
    '商品Aを10個詰め合わせる、大人数向けのセット案です。',
    'available',
    'published',
    3,
    10
  ),
  (
    'e2000000-0000-4000-8000-000000000013',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'シュークリームB 4個セット',
    '商品Bを4個詰め合わせる、小人数向けのセット案です。',
    'available',
    'published',
    4,
    4
  ),
  (
    'e2000000-0000-4000-8000-000000000014',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'シュークリームB 6個セット',
    '商品Bを6個詰め合わせる、標準サイズのセット案です。',
    'available',
    'published',
    5,
    6
  ),
  (
    'e2000000-0000-4000-8000-000000000015',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'シュークリームB 10個セット',
    '商品Bを10個詰め合わせる、大人数向けのセット案です。',
    'available',
    'published',
    6,
    10
  ),
  (
    'e2000000-0000-4000-8000-000000000016',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'シュークリームA・B 6個セット',
    '商品Aと商品Bを各3個ずつ組み合わせるセット案です。',
    'available',
    'published',
    7,
    6
  ),
  (
    'e2000000-0000-4000-8000-000000000017',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'シュークリームA・B 10個セット',
    '商品Aと商品Bを各5個ずつ組み合わせるセット案です。',
    'available',
    'published',
    8,
    10
  ),
  (
    'e2000000-0000-4000-8000-000000000018',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'お試し3個セット',
    '初回購入や少量需要を想定した、3個入りのセット案です。',
    'available',
    'published',
    9,
    3
  );

insert into public.tax_rules (
  id, tenant_id, store_id, code, rate_basis_points, pricing_mode, effective_from
) values (
  'e2000000-0000-4000-8000-000000000004',
  '${fixture.tenantId}',
  '${fixture.storeId}',
  'e2e_food',
  800,
  'tax_inclusive',
  now() - interval '1 day'
);

insert into public.product_prices (
  id, tenant_id, store_id, product_id, tax_rule_id,
  amount, currency, effective_from
) values
  (
    'e2000000-0000-4000-8000-000000000005',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    '${fixture.productId}',
    'e2000000-0000-4000-8000-000000000004',
    1200,
    'JPY',
    now() - interval '1 day'
  ),
  (
    'e2000000-0000-4000-8000-000000000011',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    '${fixture.secondProductId}',
    'e2000000-0000-4000-8000-000000000004',
    1800,
    'JPY',
    now() - interval '1 day'
  ),
  (
    'e2000000-0000-4000-8000-000000000012',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    '${fixture.thirdProductId}',
    'e2000000-0000-4000-8000-000000000004',
    3000,
    'JPY',
    now() - interval '1 day'
  ),
  (
    'e2000000-0000-4000-8000-000000000019',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'e2000000-0000-4000-8000-000000000013',
    'e2000000-0000-4000-8000-000000000004',
    1360,
    'JPY',
    now() - interval '1 day'
  ),
  (
    'e2000000-0000-4000-8000-000000000020',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'e2000000-0000-4000-8000-000000000014',
    'e2000000-0000-4000-8000-000000000004',
    2040,
    'JPY',
    now() - interval '1 day'
  ),
  (
    'e2000000-0000-4000-8000-000000000021',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'e2000000-0000-4000-8000-000000000015',
    'e2000000-0000-4000-8000-000000000004',
    3400,
    'JPY',
    now() - interval '1 day'
  ),
  (
    'e2000000-0000-4000-8000-000000000022',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'e2000000-0000-4000-8000-000000000016',
    'e2000000-0000-4000-8000-000000000004',
    1920,
    'JPY',
    now() - interval '1 day'
  ),
  (
    'e2000000-0000-4000-8000-000000000023',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'e2000000-0000-4000-8000-000000000017',
    'e2000000-0000-4000-8000-000000000004',
    3200,
    'JPY',
    now() - interval '1 day'
  ),
  (
    'e2000000-0000-4000-8000-000000000024',
    '${fixture.tenantId}',
    '${fixture.storeId}',
    'e2000000-0000-4000-8000-000000000018',
    'e2000000-0000-4000-8000-000000000004',
    960,
    'JPY',
    now() - interval '1 day'
  );

insert into public.order_acceptance_rules (
  id, tenant_id, store_id, lead_time_min_minutes, lead_time_max_minutes,
  max_total_quantity, effective_from
) values
(
  'e2000000-0000-4000-8000-000000000006',
  '${fixture.tenantId}',
  '${fixture.storeId}',
  60,
  1440,
  30,
  now() - interval '1 day'
),
(
  'e2000000-0000-4000-8000-000000000025',
  '${fixture.tenantId}',
  '${fixture.storeId}',
  1440,
  2880,
  80,
  now() - interval '1 day'
),
(
  'e2000000-0000-4000-8000-000000000026',
  '${fixture.tenantId}',
  '${fixture.storeId}',
  2880,
  null,
  null,
  now() - interval '1 day'
);
`;

export const setupSql = `
${cleanupSql}
${fixtureConfigurationSql}
`;

export const setupDevelopmentSql = `
${cleanupDevelopmentSql}
do $fixture$
begin
  if not exists (
    select 1 from public.tenants where id = '${fixture.tenantId}'
  ) then
    ${fixtureConfigurationSql}
  end if;
end
$fixture$;
`;

export const adminMembershipSql = `
insert into public.admin_memberships (
  tenant_id, store_id, user_id, role, is_active
) values (
  '${fixture.tenantId}',
  '${fixture.storeId}',
  '${fixture.adminUserId}',
  'manager',
  true
);
`;
