export type CreatePaymentCheckoutInput = Readonly<{
  amount: number;
  currency: string;
  customerEmail: string;
  idempotencyKey: string;
  orderId: string;
  paymentId: string;
  publicReference: string;
}>;

export type CreatedPaymentCheckout = Readonly<{
  providerCheckoutId: string;
  redirectUrl: string;
}>;

export interface PaymentCheckoutProvider {
  readonly providerName: string;
  createCheckout(
    input: CreatePaymentCheckoutInput,
  ): Promise<CreatedPaymentCheckout>;
}
