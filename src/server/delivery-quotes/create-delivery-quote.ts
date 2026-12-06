import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import {
  deliveryAddressInputSchema,
  fingerprintDeliveryAddress,
  normalizeDeliveryAddress,
} from "./delivery-address";
import type { DeliveryQuoteProvider } from "./delivery-quote-provider";
import type { DeliveryQuoteRepository } from "./delivery-quote-repository";

const MINIMUM_LEAD_TIME_MS = 60 * 60 * 1_000;
const MAXIMUM_LEAD_TIME_MS = 30 * 24 * 60 * 60 * 1_000;

const storeSlugSchema = z
  .string()
  .min(3)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const requestSchema = z
  .object({
    deliveryAddress: deliveryAddressInputSchema,
    requestedDeliveryAt: z.string().refine(isValidTimestamp),
  })
  .strict();

export type PublicDeliveryQuote = Readonly<{
  amount: number;
  currency: string;
  expiresAt: string;
  quoteId: string;
  requestedDeliveryAt: string;
}>;

export async function createDeliveryQuote(input: {
  body: unknown;
  now?: Date;
  provider: DeliveryQuoteProvider;
  repository: DeliveryQuoteRepository;
  storeSlug: string;
}): Promise<PublicDeliveryQuote> {
  const slug = storeSlugSchema.safeParse(input.storeSlug);
  if (!slug.success) {
    throw new AppError({
      code: "STORE_SLUG_INVALID",
      message: "店舗URLが正しくありません。",
      status: 400,
    });
  }

  const request = requestSchema.safeParse(input.body);
  if (!request.success) {
    throw new AppError({
      code: "DELIVERY_QUOTE_INPUT_INVALID",
      message: "配送先または希望配送日時が正しくありません。",
      status: 400,
    });
  }

  const now = input.now ?? new Date();
  const requestedDeliveryAt = new Date(request.data.requestedDeliveryAt);
  const leadTime = requestedDeliveryAt.getTime() - now.getTime();
  if (leadTime < MINIMUM_LEAD_TIME_MS || leadTime > MAXIMUM_LEAD_TIME_MS) {
    throw new AppError({
      code: "REQUESTED_DELIVERY_TIME_UNAVAILABLE",
      message: "希望配送日時は1時間後から30日以内で指定してください。",
      status: 422,
    });
  }

  const deliveryAddress = normalizeDeliveryAddress(
    request.data.deliveryAddress,
  );
  const store = await input.repository.findStoreContext(slug.data);
  const providerQuote = await input.provider.createQuote({
    dropoffAddress: deliveryAddress,
    pickupAddress: store.pickupAddress,
    providerStoreId: store.providerStoreId,
    requestedDeliveryAt,
  });

  if (
    !Number.isSafeInteger(providerQuote.amount) ||
    providerQuote.amount < 0 ||
    providerQuote.currency !== "JPY" ||
    !Number.isFinite(providerQuote.quotedAt.getTime()) ||
    !Number.isFinite(providerQuote.expiresAt.getTime()) ||
    providerQuote.expiresAt <= providerQuote.quotedAt ||
    providerQuote.expiresAt.getTime() <= now.getTime()
  ) {
    throw new AppError({
      code: "DELIVERY_PROVIDER_RESPONSE_INVALID",
      message: "配送サービスから無効な見積もりを受け取りました。",
      status: 503,
    });
  }

  const quoteId = await input.repository.save({
    addressFingerprint: fingerprintDeliveryAddress(deliveryAddress),
    amount: providerQuote.amount,
    currency: providerQuote.currency,
    expiresAt: providerQuote.expiresAt,
    provider: input.provider.providerName,
    providerQuoteId: providerQuote.providerQuoteId,
    quotedAt: providerQuote.quotedAt,
    requestedDeliveryAt,
    storeId: store.storeId,
  });

  return {
    amount: providerQuote.amount,
    currency: providerQuote.currency,
    expiresAt: providerQuote.expiresAt.toISOString(),
    quoteId,
    requestedDeliveryAt: requestedDeliveryAt.toISOString(),
  };
}

function isValidTimestamp(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value,
    ) && Number.isFinite(Date.parse(value))
  );
}
