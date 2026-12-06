export type SendOrderConfirmationEmailInput = Readonly<{
  accessUrl: string;
  expiresAt: Date;
  idempotencyKey: string;
  publicReference: string;
  recipient: string;
}>;

export type SentOrderConfirmationEmail = Readonly<{
  providerMessageId: string;
}>;

export interface OrderConfirmationEmailProvider {
  readonly providerName: string;
  send(
    input: SendOrderConfirmationEmailInput,
  ): Promise<SentOrderConfirmationEmail>;
}
