export type ProductOptionSnapshot = Readonly<{
  name: string;
  value: string;
}>;

export type PricingInputItem = Readonly<{
  productId: string;
  productName: string;
  unitPrice: number;
  taxRateBasisPoints: number;
  quantity: number;
  options?: readonly ProductOptionSnapshot[];
}>;

export type PricedOrderItem = Readonly<{
  productId: string;
  productName: string;
  unitPrice: number;
  taxRateBasisPoints: number;
  taxAmount: number;
  quantity: number;
  options?: readonly ProductOptionSnapshot[];
  lineTotal: number;
}>;

export type OrderPricing = Readonly<{
  items: readonly PricedOrderItem[];
  subtotal: number;
  taxTotal: number;
  customerDeliveryFee: number;
  total: number;
}>;

const BASIS_POINTS_DENOMINATOR = 10_000n;
const MAX_SAFE_INTEGER = BigInt(Number.MAX_SAFE_INTEGER);

export function calculateOrderPricing(input: {
  items: readonly PricingInputItem[];
  customerDeliveryFee: number;
}): OrderPricing {
  assertNonNegativeInteger(input.customerDeliveryFee, "customerDeliveryFee");
  if (input.items.length === 0) {
    throw new TypeError("items must contain at least one product");
  }

  let subtotal = 0;
  let taxTotal = 0;
  const items = input.items.map((item): PricedOrderItem => {
    assertItem(item);
    const lineTotal = safeMultiply(item.unitPrice, item.quantity, "lineTotal");
    const taxAmount = calculateIncludedTax(lineTotal, item.taxRateBasisPoints);
    subtotal = safeAdd(subtotal, lineTotal, "subtotal");
    taxTotal = safeAdd(taxTotal, taxAmount, "taxTotal");

    return {
      lineTotal,
      productId: item.productId,
      productName: item.productName,
      quantity: item.quantity,
      taxAmount,
      taxRateBasisPoints: item.taxRateBasisPoints,
      unitPrice: item.unitPrice,
      ...(item.options === undefined
        ? {}
        : {
            options: item.options.map((option) => ({ ...option })),
          }),
    };
  });

  return {
    customerDeliveryFee: input.customerDeliveryFee,
    items,
    subtotal,
    taxTotal,
    total: safeAdd(subtotal, input.customerDeliveryFee, "total"),
  };
}

function calculateIncludedTax(
  taxIncludedAmount: number,
  rateBasisPoints: number,
): number {
  const rate = BigInt(rateBasisPoints);
  const denominator = BASIS_POINTS_DENOMINATOR + rate;
  const numerator = BigInt(taxIncludedAmount) * rate;
  const rounded = (numerator + denominator / 2n) / denominator;
  if (rounded > MAX_SAFE_INTEGER) {
    throw new RangeError("taxAmount exceeds the safe integer range");
  }
  return Number(rounded);
}

function assertItem(item: PricingInputItem): void {
  if (item.productId.length === 0) {
    throw new TypeError("productId must not be empty");
  }
  if (item.productName.length === 0) {
    throw new TypeError("productName must not be empty");
  }
  assertNonNegativeInteger(item.unitPrice, "unitPrice");
  assertPositiveInteger(item.quantity, "quantity");
  if (
    !Number.isSafeInteger(item.taxRateBasisPoints) ||
    item.taxRateBasisPoints < 0 ||
    item.taxRateBasisPoints > 10_000
  ) {
    throw new TypeError("taxRateBasisPoints must be between 0 and 10000");
  }
  for (const option of item.options ?? []) {
    if (option.name.length === 0 || option.value.length === 0) {
      throw new TypeError("product options must have a name and value");
    }
  }
}

function safeMultiply(left: number, right: number, name: string): number {
  const result = BigInt(left) * BigInt(right);
  if (result > MAX_SAFE_INTEGER) {
    throw new RangeError(`${name} exceeds the safe integer range`);
  }
  return Number(result);
}

function safeAdd(left: number, right: number, name: string): number {
  const result = left + right;
  if (!Number.isSafeInteger(result)) {
    throw new RangeError(`${name} exceeds the safe integer range`);
  }
  return result;
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError(`${name} must be a positive safe integer`);
  }
}

function assertNonNegativeInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer`);
  }
}
