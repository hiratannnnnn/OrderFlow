export type CompletedFakePayment = Readonly<{
  orderStatus: "confirmed" | "completed";
  paymentStatus: "paid";
  publicReference: string;
}>;

export interface FakePaymentRepository {
  complete(input: {
    providerCheckoutId: string;
    publicReference: string;
    requestId: string;
    tokenHash: string;
  }): Promise<CompletedFakePayment>;
}
