import { randomBytes } from "node:crypto";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import {
  deliveryAddressInputSchema,
  fingerprintDeliveryAddress,
  normalizeDeliveryAddress,
} from "@/server/delivery-quotes/delivery-address";
import {
  hashRequestBody,
  validateIdempotencyKey,
} from "@/server/idempotency/idempotency";
import {
  issueOrderAccessToken,
  type IssuedOrderAccessToken,
} from "@/server/security/order-access-token";
import type { CheckoutRepository } from "./checkout-repository";
import type {
  CreatedPaymentCheckout,
  PaymentCheckoutProvider,
} from "./payment-checkout-provider";

const MINIMUM_ORDER_ACCESS_TTL_SECONDS = 7 * 24 * 60 * 60;
const POST_DELIVERY_ACCESS_SECONDS = 7 * 24 * 60 * 60;
const postgresUuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const timestampSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/)
  .refine((value) => Number.isFinite(Date.parse(value)));
const checkoutRequestSchema = z
  .object({
    customer: z
      .object({
        email: z.email().max(320),
        name: z.string().trim().min(1).max(200),
        phone: z
          .string()
          .trim()
          .min(5)
          .max(40)
          .regex(/^\+?[0-9 ()-]+$/)
          .refine(hasContactablePhoneDigits),
      })
      .strict(),
    deliveryAddress: deliveryAddressInputSchema,
    deliveryQuoteId: postgresUuidSchema,
    items: z
      .array(
        z
          .object({
            productId: postgresUuidSchema,
            quantity: z.number().int().positive().max(1_000),
          })
          .strict(),
      )
      .min(1)
      .max(100)
      .superRefine((items, context) => {
        const seen = new Set<string>();
        for (const [index, item] of items.entries()) {
          if (seen.has(item.productId)) {
            context.addIssue({
              code: "custom",
              message: "duplicate products are not allowed",
              path: [index, "productId"],
            });
          }
          seen.add(item.productId);
        }
      }),
    requestedDeliveryAt: timestampSchema,
  })
  .strict();
const storeSlugSchema = z
  .string()
  .min(3)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

function hasContactablePhoneDigits(value: string): boolean {
  const digitCount = value.replace(/\D/g, "").length;
  return digitCount >= 8 && digitCount <= 15;
}

export type StartedCheckout = Readonly<{
  accessToken: IssuedOrderAccessToken;
  orderReference: string;
  redirectUrl: string;
}>;

export async function startCheckout(input: {
  body: unknown;
  idempotencyKey: string | null;
  issueAccessToken?: typeof issueOrderAccessToken;
  now?: Date;
  paymentProvider: PaymentCheckoutProvider;
  rawBody: string;
  repository: CheckoutRepository;
  storeSlug: string;
}): Promise<StartedCheckout> {
  const storeSlug = storeSlugSchema.safeParse(input.storeSlug);
  const request = checkoutRequestSchema.safeParse(input.body);
  if (!storeSlug.success || !request.success) {
    throw new AppError({
      code: "CHECKOUT_INPUT_INVALID",
      message: "注文内容が正しくありません。",
      status: 400,
    });
  }

  const idempotencyKey = validateIdempotencyKey(input.idempotencyKey);
  const requestHash = hashRequestBody(input.rawBody);
  const now = input.now ?? new Date();
  const requestedDeliveryAt = new Date(request.data.requestedDeliveryAt);
  const issueAccessToken = input.issueAccessToken ?? issueOrderAccessToken;
  const accessToken = issueAccessToken({
    now,
    ttlSeconds: calculateOrderAccessTtlSeconds(now, requestedDeliveryAt),
  });
  const deliveryAddress = normalizeDeliveryAddress(
    request.data.deliveryAddress,
  );

  const context = await input.repository.begin({
    customerEmail: request.data.customer.email,
    customerName: request.data.customer.name,
    customerPhone: request.data.customer.phone,
    deliveryAddress,
    deliveryAddressFingerprint: fingerprintDeliveryAddress(deliveryAddress),
    deliveryQuoteId: request.data.deliveryQuoteId,
    idempotencyKey,
    items: request.data.items.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
    })),
    orderAccessTokenExpiresAt: accessToken.expiresAt,
    orderAccessTokenHash: accessToken.hash,
    paymentProvider: input.paymentProvider.providerName,
    publicReference: createPublicReference(),
    requestHash,
    requestedDeliveryAt,
    storeSlug: storeSlug.data,
  });

  if (context.decision === "replay") {
    if (context.redirectUrl === null) throw invalidCheckoutContext();
    return {
      accessToken,
      orderReference: context.publicReference,
      redirectUrl: context.redirectUrl,
    };
  }

  let paymentCheckout: CreatedPaymentCheckout;
  try {
    paymentCheckout = await input.paymentProvider.createCheckout({
      amount: context.amount,
      currency: context.currency,
      customerEmail: request.data.customer.email,
      idempotencyKey: `checkout_session:${context.paymentId}`,
      orderId: context.orderId,
      paymentId: context.paymentId,
      publicReference: context.publicReference,
    });
  } catch (error) {
    await input.repository.fail({
      errorCode:
        error instanceof AppError ? error.code : "PAYMENT_PROVIDER_FAILED",
      idempotencyKey,
      paymentId: context.paymentId,
      requestHash,
      storeId: context.storeId,
    });
    throw error;
  }

  const completed = await input.repository.complete({
    idempotencyKey,
    paymentId: context.paymentId,
    providerCheckoutId: paymentCheckout.providerCheckoutId,
    redirectUrl: paymentCheckout.redirectUrl,
    requestHash,
    storeId: context.storeId,
  });
  if (completed.redirectUrl === null) throw invalidCheckoutContext();

  return {
    accessToken,
    orderReference: completed.publicReference,
    redirectUrl: completed.redirectUrl,
  };
}

export function calculateOrderAccessTtlSeconds(
  now: Date,
  requestedDeliveryAt: Date,
): number {
  const throughDelivery = Math.ceil(
    (requestedDeliveryAt.getTime() - now.getTime()) / 1_000,
  );
  return Math.max(
    MINIMUM_ORDER_ACCESS_TTL_SECONDS,
    throughDelivery + POST_DELIVERY_ACCESS_SECONDS,
  );
}

function createPublicReference(): string {
  return `ord_${randomBytes(18).toString("base64url")}`;
}

function invalidCheckoutContext(): AppError {
  return new AppError({
    code: "CHECKOUT_CONTEXT_INVALID",
    message: "注文処理の応答が正しくありません。",
    status: 500,
  });
}
