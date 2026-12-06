export type CartQuantities = Readonly<Record<string, number>>;

export type CustomerAcceptanceRule = Readonly<{
  leadTimeMinMinutes: number;
  leadTimeMaxMinutes: number | null;
  maxTotalQuantity: number | null;
}>;

export function earliestPhoneConsultationQuantity(
  rules: readonly CustomerAcceptanceRule[],
): number | null {
  const limits = rules.flatMap((rule) =>
    rule.maxTotalQuantity === null ? [] : [rule.maxTotalQuantity + 1],
  );
  return limits.length === 0 ? null : Math.min(...limits);
}

export function requiresPhoneConsultation(input: {
  now?: Date;
  requestedDeliveryAt: Date;
  rules: readonly CustomerAcceptanceRule[];
  totalQuantity: number;
}): boolean {
  const now = input.now ?? new Date();
  if (
    !Number.isFinite(now.getTime()) ||
    !Number.isFinite(input.requestedDeliveryAt.getTime())
  ) {
    return false;
  }
  const leadTimeMinutes =
    (input.requestedDeliveryAt.getTime() - now.getTime()) / 60_000;
  const rule = input.rules.find(
    (candidate) =>
      leadTimeMinutes >= candidate.leadTimeMinMinutes &&
      (candidate.leadTimeMaxMinutes === null ||
        leadTimeMinutes < candidate.leadTimeMaxMinutes),
  );
  return (
    rule?.maxTotalQuantity !== null &&
    rule?.maxTotalQuantity !== undefined &&
    input.totalQuantity > rule.maxTotalQuantity
  );
}

export function sanitizeCart(
  value: unknown,
  productIds: ReadonlySet<string>,
): CartQuantities {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, number> = {};
  for (const [productId, quantity] of Object.entries(value)) {
    if (
      productIds.has(productId) &&
      Number.isInteger(quantity) &&
      typeof quantity === "number" &&
      quantity > 0 &&
      quantity <= 1_000
    ) {
      result[productId] = quantity;
    }
  }
  return result;
}

export function cartQuantity(cart: CartQuantities): number {
  return Object.values(cart).reduce((total, quantity) => total + quantity, 0);
}

export function isDeliveryQuoteExpired(
  expiresAt: string,
  now: Date = new Date(),
): boolean {
  const expiresAtMs = Date.parse(expiresAt);
  return !Number.isFinite(expiresAtMs) || expiresAtMs <= now.getTime();
}

export class CustomerApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CustomerApiError";
  }
}

export async function readCustomerApiData<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      body &&
      typeof body === "object" &&
      "error" in body &&
      body.error &&
      typeof body.error === "object" &&
      "message" in body.error &&
      typeof body.error.message === "string"
        ? body.error.message
        : "通信に失敗しました。時間をおいて再度お試しください。";
    throw new CustomerApiError(message, response.status);
  }
  if (!body || typeof body !== "object" || !("data" in body)) {
    throw new CustomerApiError("サーバーから不正な応答を受け取りました。", 500);
  }
  return body.data as T;
}
