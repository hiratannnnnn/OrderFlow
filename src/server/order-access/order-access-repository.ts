export interface OrderAccessRepository {
  validateEmailLink(input: {
    publicReference: string;
    tokenHash: string;
  }): Promise<Date>;
}
