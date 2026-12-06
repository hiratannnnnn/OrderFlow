import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type {
  DeliveryProvider,
  DeliveryProviderInput,
  DeliveryProviderResult,
} from "@/server/deliveries/delivery-provider";
import type { DeliveryAddress } from "@/server/delivery-quotes/delivery-address";
import type {
  DeliveryQuoteProvider,
  DeliveryQuoteProviderInput,
  DeliveryQuoteProviderResult,
} from "@/server/delivery-quotes/delivery-quote-provider";
import type { UberDirectEnv } from "./uber-direct-env";

const AUTH_URL = "https://auth.uber.com/oauth/v2/token";
const API_ORIGIN = "https://api.uber.com";
const TOKEN_EXPIRY_SKEW_MS = 60_000;

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int().positive(),
  token_type: z.string().toLowerCase().pipe(z.literal("bearer")),
});

const quoteResponseSchema = z.object({
  created: z.string(),
  currency: z.string().regex(/^[a-zA-Z]{3}$/),
  expires: z.string(),
  fee: z.number().int().nonnegative(),
  id: z.string().min(1).max(255),
});

const deliveryResponseSchema = z.object({
  currency: z.string().regex(/^[a-zA-Z]{3}$/),
  dropoff_eta: z.string().nullable().optional(),
  fee: z.number().int().nonnegative(),
  id: z.string().min(1).max(255),
  pickup_eta: z.string().nullable().optional(),
  quote_id: z.string().min(1).max(255),
  status: z.literal("pending"),
});

type Fetch = typeof fetch;

export class UberDirectClient
  implements DeliveryQuoteProvider, DeliveryProvider
{
  readonly providerName = "uber_direct";
  private token: { accessToken: string; expiresAtMs: number } | undefined;

  constructor(
    private readonly env: UberDirectEnv,
    private readonly fetcher: Fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  async createQuote(
    input: DeliveryQuoteProviderInput,
  ): Promise<DeliveryQuoteProviderResult> {
    const accessToken = await this.getAccessToken();
    const response = await this.request(
      `${API_ORIGIN}/v1/customers/${encodeURIComponent(this.env.UBER_DIRECT_CUSTOMER_ID)}/delivery_quotes`,
      {
        body: JSON.stringify({
          dropoff_address: JSON.stringify(toUberAddress(input.dropoffAddress)),
          ...(input.dropoffAddress.latitude === undefined
            ? {}
            : {
                dropoff_latitude: input.dropoffAddress.latitude,
                dropoff_longitude: input.dropoffAddress.longitude,
              }),
          dropoff_ready_dt: input.requestedDeliveryAt.toISOString(),
          ...(input.providerStoreId === null
            ? {}
            : { external_store_id: input.providerStoreId }),
          pickup_address: JSON.stringify(toUberAddress(input.pickupAddress)),
          ...(input.pickupAddress.latitude === undefined
            ? {}
            : {
                pickup_latitude: input.pickupAddress.latitude,
                pickup_longitude: input.pickupAddress.longitude,
              }),
        }),
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        method: "POST",
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!response.ok) throw mapUberError(response.status, "create_quote");

    const payload = quoteResponseSchema.safeParse(await readJson(response));
    if (!payload.success) throw invalidProviderResponse("create_quote");
    const quotedAt = new Date(payload.data.created);
    const expiresAt = new Date(payload.data.expires);
    if (
      !Number.isFinite(quotedAt.getTime()) ||
      !Number.isFinite(expiresAt.getTime()) ||
      expiresAt <= quotedAt
    ) {
      throw invalidProviderResponse("create_quote");
    }

    return {
      amount: payload.data.fee,
      currency: payload.data.currency.toUpperCase(),
      expiresAt,
      providerQuoteId: payload.data.id,
      quotedAt,
    };
  }

  async createDelivery(
    input: DeliveryProviderInput,
  ): Promise<DeliveryProviderResult> {
    const accessToken = await this.getAccessToken();
    const response = await this.request(
      `${API_ORIGIN}/v1/customers/${encodeURIComponent(this.env.UBER_DIRECT_CUSTOMER_ID)}/deliveries`,
      {
        body: JSON.stringify({
          dropoff_address: JSON.stringify(toUberAddress(input.dropoff.address)),
          ...(input.dropoff.address.latitude === undefined
            ? {}
            : {
                dropoff_latitude: input.dropoff.address.latitude,
                dropoff_longitude: input.dropoff.address.longitude,
              }),
          dropoff_name: input.dropoff.name,
          dropoff_phone_number: input.dropoff.phone,
          external_id: input.externalId,
          ...(input.providerStoreId === null
            ? {}
            : { external_store_id: input.providerStoreId }),
          manifest_items: input.manifestItems.map((item) => ({
            name: item.name,
            quantity: item.quantity,
          })),
          manifest_reference: input.manifestReference,
          pickup_address: JSON.stringify(toUberAddress(input.pickup.address)),
          ...(input.pickup.address.latitude === undefined
            ? {}
            : {
                pickup_latitude: input.pickup.address.latitude,
                pickup_longitude: input.pickup.address.longitude,
              }),
          pickup_name: input.pickup.name,
          pickup_phone_number: input.pickup.phone,
          quote_id: input.providerQuoteId,
        }),
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        method: "POST",
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!response.ok) throw mapUberError(response.status, "create_delivery");
    const payload = deliveryResponseSchema.safeParse(await readJson(response));
    if (!payload.success || payload.data.quote_id !== input.providerQuoteId) {
      throw invalidProviderResponse("create_delivery");
    }

    return {
      currency: payload.data.currency.toUpperCase(),
      deliveryFee: payload.data.fee,
      estimatedDropoffAt: parseOptionalDate(
        payload.data.dropoff_eta,
        "create_delivery",
      ),
      estimatedPickupAt: parseOptionalDate(
        payload.data.pickup_eta,
        "create_delivery",
      ),
      providerDeliveryId: payload.data.id,
      providerQuoteId: payload.data.quote_id,
    };
  }

  private async getAccessToken(): Promise<string> {
    if (
      this.token !== undefined &&
      this.token.expiresAtMs - TOKEN_EXPIRY_SKEW_MS > this.now()
    ) {
      return this.token.accessToken;
    }

    const body = new URLSearchParams({
      client_id: this.env.UBER_DIRECT_CLIENT_ID,
      client_secret: this.env.UBER_DIRECT_CLIENT_SECRET,
      grant_type: "client_credentials",
      scope: "eats.deliveries",
    });
    const response = await this.request(AUTH_URL, {
      body,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      method: "POST",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw mapUberError(response.status, "authenticate");

    const payload = tokenResponseSchema.safeParse(await readJson(response));
    if (!payload.success) throw invalidProviderResponse("authenticate");
    this.token = {
      accessToken: payload.data.access_token,
      expiresAtMs: this.now() + payload.data.expires_in * 1_000,
    };
    return this.token.accessToken;
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetcher(url, init);
    } catch (cause) {
      throw new AppError({
        cause,
        code: "DELIVERY_PROVIDER_UNAVAILABLE",
        message: "配送サービスへ一時的に接続できません。",
        status: 503,
      });
    }
  }
}

function toUberAddress(address: DeliveryAddress): Record<string, unknown> {
  return {
    city: address.city,
    country: address.countryCode,
    state: address.state,
    street_address: address.streetAddress,
    zip_code: address.postalCode,
  };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function mapUberError(status: number, operation: string): AppError {
  if (
    status === 400 ||
    status === 403 ||
    status === 404 ||
    status === 409 ||
    status === 422
  ) {
    if (operation === "create_delivery") {
      return new AppError({
        code: "DELIVERY_REQUEST_REJECTED",
        details: { operation },
        message: "配送サービスに依頼を受け付けてもらえませんでした。",
        status: 422,
      });
    }
    return new AppError({
      code: "DELIVERY_QUOTE_UNAVAILABLE",
      details: { operation },
      message: "指定された配送先の見積もりを取得できませんでした。",
      status: 422,
    });
  }

  return new AppError({
    code: "DELIVERY_PROVIDER_UNAVAILABLE",
    details: { operation },
    message: "配送サービスへ一時的に接続できません。",
    status: 503,
  });
}

function parseOptionalDate(
  value: string | null | undefined,
  operation: string,
): Date | null {
  if (value === undefined || value === null) return null;
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw invalidProviderResponse(operation);
  }
  return parsed;
}

function invalidProviderResponse(operation: string): AppError {
  return new AppError({
    code: "DELIVERY_PROVIDER_RESPONSE_INVALID",
    details: { operation },
    message: "配送サービスから無効な応答を受け取りました。",
    status: 503,
  });
}
