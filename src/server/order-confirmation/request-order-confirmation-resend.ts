import type {
  EnqueuedOrderConfirmationResend,
  OrderConfirmationResendRepository,
} from "./order-confirmation-resend-repository";

export async function requestOrderConfirmationResend(input: {
  actorUserId: string;
  orderId: string;
  repository: OrderConfirmationResendRepository;
  requestId: string;
  storeId: string;
}): Promise<EnqueuedOrderConfirmationResend> {
  return input.repository.enqueue({
    actorUserId: input.actorUserId,
    orderId: input.orderId,
    requestId: input.requestId,
    storeId: input.storeId,
  });
}
