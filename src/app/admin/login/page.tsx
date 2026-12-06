import Link from "next/link";
import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "店舗管理ログイン" };

export default function AdminLoginPage() {
  const developmentMode =
    process.env.NODE_ENV !== "production" &&
    process.env.ORDERFLOW_CUSTOMER_TEST_MODE === "1";
  return (
    <main>
      <Link className="admin-back-link" href="/">
        ← 注文・配送システムへ戻る
      </Link>
      <h1>店舗管理ログイン</h1>
      <p>登録済みの管理者メールアドレスへログインリンクを送ります。</p>
      {developmentMode ? (
        <aside className="development-tool-note">
          <strong>開発用管理者を入力済みです</strong>
          <p>送信後、開発メール受信箱でMagic Linkを開いてください。</p>
        </aside>
      ) : null}
      <LoginForm
        defaultEmail={developmentMode ? "e2e-admin@example.invalid" : ""}
      />
    </main>
  );
}
