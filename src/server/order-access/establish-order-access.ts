import { hashOrderAccessToken } from "@/server/security/order-access-token";
import {
  isOrderAccessCredential,
  orderNotFound,
} from "@/server/order-status/get-order-status";
import type { OrderAccessRepository } from "./order-access-repository";

export async function establishOrderAccess(input: {
  accessToken: string | null;
  publicReference: string;
  repository: OrderAccessRepository;
}): Promise<{ accessToken: string; expiresAt: Date }> {
  if (!isOrderAccessCredential(input.publicReference, input.accessToken)) {
    throw orderNotFound();
  }

  const expiresAt = await input.repository.validateEmailLink({
    publicReference: input.publicReference,
    tokenHash: hashOrderAccessToken(input.accessToken),
  });
  return { accessToken: input.accessToken, expiresAt };
}
