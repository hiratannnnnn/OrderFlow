import type { Metadata } from "next";
import { CustomerOrderFlow } from "./customer-order-flow";

export const metadata: Metadata = { title: "ご注文 | OrderFlow" };

export default async function CustomerOrderPage({
  params,
}: {
  params: Promise<{ storeSlug: string }>;
}) {
  const { storeSlug } = await params;
  const developmentMode =
    process.env.NODE_ENV !== "production" &&
    process.env.ORDERFLOW_CUSTOMER_TEST_MODE === "1";
  return (
    <CustomerOrderFlow
      developmentMode={developmentMode}
      storeSlug={storeSlug}
    />
  );
}
