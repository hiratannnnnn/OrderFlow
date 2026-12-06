export type OrderConfirmationAccessContext = Readonly<{
  accessGrantId: string;
  customerEmail: string;
  expiresAt: Date;
  publicReference: string;
}>;

export interface OrderConfirmationAccessRepository {
  activate(input: { accessGrantId: string }): Promise<void>;
  issue(input: {
    accessGrantId: string;
    orderId: string;
    tokenHash: string;
  }): Promise<OrderConfirmationAccessContext>;
}
