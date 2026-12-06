import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isFakePaymentEnabled } from "@/server/integrations/payment-checkout-provider";

export const metadata: Metadata = {
  robots: { follow: false, index: false },
  title: "Fake payment | OrderFlow",
};

export default async function FakePaymentPage(props: {
  params: Promise<{ publicReference: string }>;
  searchParams: Promise<{ session_id?: string | string[] }>;
}) {
  if (!isFakePaymentEnabled(process.env)) notFound();

  const { publicReference } = await props.params;
  const { session_id: sessionId } = await props.searchParams;
  if (
    typeof sessionId !== "string" ||
    !/^cs_fake_[0-9a-f]{32}$/.test(sessionId) ||
    !/^[A-Za-z0-9_-]{16,64}$/.test(publicReference)
  ) {
    notFound();
  }

  return (
    <main>
      <h1>ローカルテスト決済</h1>
      <p>
        これは非production環境専用です。カード情報は入力せず、注文フローの確認だけに使用します。
      </p>
      <form
        action={`/api/orders/${publicReference}/fake-payment`}
        method="post"
      >
        <input name="sessionId" type="hidden" value={sessionId} />
        <button type="submit">テスト決済を完了する</button>
      </form>
    </main>
  );
}
