import { AppError } from "@/lib/errors/app-error";
import { hashOrderAccessToken } from "@/server/security/order-access-token";
import type {
  CustomerOrderStatus,
  OrderStatusRepository,
} from "./order-status-repository";

const publicReferencePattern = /^[A-Za-z0-9_-]{16,64}$/;
const accessTokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function isOrderAccessCredential(
  publicReference: string,
  accessToken: string | null,
): accessToken is string {
  return (
    publicReferencePattern.test(publicReference) &&
    accessToken !== null &&
    accessTokenPattern.test(accessToken)
  );
}

export async function getOrderStatus(input: {
  accessToken: string | null;
  publicReference: string;
  repository: OrderStatusRepository;
}): Promise<CustomerOrderStatus> {
  if (!isOrderAccessCredential(input.publicReference, input.accessToken)) {
    throw orderNotFound();
  }

  return input.repository.findByAccess({
    publicReference: input.publicReference,
    tokenHash: hashOrderAccessToken(input.accessToken),
  });
}

export function orderAccessCookieName(publicReference: string): string | null {
  return publicReferencePattern.test(publicReference)
    ? `orderflow_order_${publicReference}`
    : null;
}

export function orderNotFound(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "ORDER_NOT_FOUND",
    message: "注文が見つかりません。",
    status: 404,
  });
}
