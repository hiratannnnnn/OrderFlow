import { AppError } from "@/lib/errors/app-error";
import { hashOrderAccessToken } from "@/server/security/order-access-token";
import { isOrderAccessCredential } from "@/server/order-status/get-order-status";
import type {
  CompletedFakePayment,
  FakePaymentRepository,
} from "./fake-payment-repository";

const fakeCheckoutIdPattern = /^cs_fake_[0-9a-f]{32}$/;

export async function completeFakePayment(input: {
  accessToken: string | null;
  providerCheckoutId: string;
  publicReference: string;
  repository: FakePaymentRepository;
  requestId: string;
}): Promise<CompletedFakePayment> {
  if (
    !isOrderAccessCredential(input.publicReference, input.accessToken) ||
    !fakeCheckoutIdPattern.test(input.providerCheckoutId)
  ) {
    throw fakePaymentNotFound();
  }

  return input.repository.complete({
    providerCheckoutId: input.providerCheckoutId,
    publicReference: input.publicReference,
    requestId: input.requestId,
    tokenHash: hashOrderAccessToken(input.accessToken),
  });
}

export function fakePaymentNotFound(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "FAKE_PAYMENT_NOT_FOUND",
    message: "テスト決済が見つかりません。",
    status: 404,
  });
}
