import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getVerifiedUserId } from "@/server/auth/verified-user";
import { createUserSupabaseClient } from "@/server/supabase/user-client";
import { LogoutButton } from "./logout-button";

export const metadata: Metadata = { title: "店舗管理" };

export default async function AdminPage() {
  const client = await createUserSupabaseClient();
  const userId = await getVerifiedUserId(client);
  if (userId === null) redirect("/admin/login");

  const { data: memberships, error } = await client
    .from("admin_memberships")
    .select("role, store_id")
    .eq("user_id", userId)
    .eq("is_active", true);

  if (error !== null) throw new Error("Failed to load admin memberships");

  return (
    <main className="admin-shell">
      <header className="admin-page-header">
        <div>
          <p className="admin-eyebrow">ORDERFLOW ADMIN</p>
          <h1>店舗管理</h1>
          <p className="admin-muted">操作する店舗を選択してください。</p>
        </div>
        <LogoutButton />
      </header>
      {memberships === null || memberships.length === 0 ? (
        <div className="admin-empty">
          <h2>操作できる店舗がありません</h2>
          <p>管理者に店舗メンバーシップの追加を依頼してください。</p>
        </div>
      ) : (
        <ul className="admin-store-list">
          {memberships.map((membership) => (
            <li key={membership.store_id}>
              <div>
                <strong>店舗 {membership.store_id.slice(0, 8)}</strong>
                <small>{membership.role}</small>
              </div>
              <div className="admin-header-actions">
                <Link
                  className="admin-row-link"
                  href={`/admin/stores/${membership.store_id}/orders`}
                >
                  注文管理
                </Link>
                <Link
                  className="admin-row-link"
                  href={`/admin/stores/${membership.store_id}/products`}
                >
                  商品管理
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
