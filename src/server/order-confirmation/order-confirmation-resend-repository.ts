export type EnqueuedOrderConfirmationResend = Readonly<{
  accessGrantId: string;
  created: boolean;
  jobId: string;
}>;

export interface OrderConfirmationResendRepository {
  enqueue(input: {
    actorUserId: string;
    orderId: string;
    requestId: string;
    storeId: string;
  }): Promise<EnqueuedOrderConfirmationResend>;
}
