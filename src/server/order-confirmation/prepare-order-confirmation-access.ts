import { hashOrderAccessToken } from "@/server/security/order-access-token";
import { deriveOrderEmailAccessToken } from "./order-email-access-token";
import type { OrderConfirmationAccessRepository } from "./order-confirmation-access-repository";

export type PreparedOrderConfirmationAccess = Readonly<{
  accessUrl: string;
  expiresAt: Date;
  recipient: string;
  publicReference: string;
}>;

export async function prepareOrderConfirmationAccess(input: {
  accessGrantId: string;
  appOrigin: string;
  orderId: string;
  repository: OrderConfirmationAccessRepository;
  tokenSecret: string;
}): Promise<PreparedOrderConfirmationAccess> {
  const accessToken = deriveOrderEmailAccessToken({
    accessGrantId: input.accessGrantId,
    secret: input.tokenSecret,
  });
  const context = await input.repository.issue({
    accessGrantId: input.accessGrantId,
    orderId: input.orderId,
    tokenHash: hashOrderAccessToken(accessToken),
  });
  if (context.accessGrantId !== input.accessGrantId) {
    throw new TypeError("repository returned a different access grant");
  }

  const accessUrl = new URL(
    `/orders/${encodeURIComponent(context.publicReference)}/access`,
    input.appOrigin,
  );
  accessUrl.searchParams.set("token", accessToken);

  return {
    accessUrl: accessUrl.toString(),
    expiresAt: context.expiresAt,
    recipient: context.customerEmail,
    publicReference: context.publicReference,
  };
}

export async function markOrderConfirmationAccessDelivered(input: {
  accessGrantId: string;
  repository: OrderConfirmationAccessRepository;
}): Promise<void> {
  await input.repository.activate({ accessGrantId: input.accessGrantId });
}
