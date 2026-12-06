import type { Metadata } from "next";
import { CustomerOrderStatusView } from "./customer-order-status-view";

export const metadata: Metadata = {
  robots: { follow: false, index: false },
  title: "ご注文状況 | OrderFlow",
};

export default async function CustomerOrderStatusPage({
  params,
}: {
  params: Promise<{ publicReference: string }>;
}) {
  const { publicReference } = await params;
  return <CustomerOrderStatusView publicReference={publicReference} />;
}
