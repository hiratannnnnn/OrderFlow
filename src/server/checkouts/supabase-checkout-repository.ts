import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";
import type { Database, Json } from "@/lib/supabase/database.types";
import { mapOrderRpcError } from "@/server/orders/order-rpc-error";
import { mapCheckoutContext } from "./checkout-mapper";
import type {
  BeginCheckoutInput,
  CheckoutContext,
  CheckoutRepository,
} from "./checkout-repository";

export class SupabaseCheckoutRepository implements CheckoutRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async begin(input: BeginCheckoutInput): Promise<CheckoutContext> {
    const operation = "begin_checkout";
    const { data, error } = await this.client.rpc(operation, {
      p_customer_email: input.customerEmail,
      p_customer_name: input.customerName,
      p_customer_phone: input.customerPhone,
      p_delivery_address: input.deliveryAddress,
      p_delivery_address_fingerprint: input.deliveryAddressFingerprint,
      p_delivery_quote_id: input.deliveryQuoteId,
      p_idempotency_key: input.idempotencyKey,
      p_items: input.items.map(
        (item): Json => ({
          product_id: item.productId,
          quantity: item.quantity,
        }),
      ),
      p_order_access_token_expires_at:
        input.orderAccessTokenExpiresAt.toISOString(),
      p_order_access_token_hash: input.orderAccessTokenHash,
      p_payment_provider: input.paymentProvider,
      p_public_reference: input.publicReference,
      p_request_hash: input.requestHash,
      p_requested_delivery_at: input.requestedDeliveryAt.toISOString(),
      p_store_slug: input.storeSlug,
    });
    if (error !== null) throw mapCheckoutRpcError(error, operation);
    return mapCheckoutContext(data as Json);
  }

  async complete(
    input: Parameters<CheckoutRepository["complete"]>[0],
  ): Promise<CheckoutContext> {
    const operation = "complete_checkout";
    const { data, error } = await this.client.rpc(operation, {
      p_idempotency_key: input.idempotencyKey,
      p_payment_id: input.paymentId,
      p_provider_checkout_id: input.providerCheckoutId,
      p_redirect_url: input.redirectUrl,
      p_request_hash: input.requestHash,
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapCheckoutRpcError(error, operation);
    return mapCheckoutContext({
      ...(data as object),
      decision: "execute",
    } as Json);
  }

  async fail(input: Parameters<CheckoutRepository["fail"]>[0]): Promise<void> {
    const operation = "fail_checkout";
    const { error } = await this.client.rpc(operation, {
      p_error_code: input.errorCode,
      p_idempotency_key: input.idempotencyKey,
      p_payment_id: input.paymentId,
      p_request_hash: input.requestHash,
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapCheckoutRpcError(error, operation);
  }
}

function mapCheckoutRpcError(
  error: Readonly<{ message: string }>,
  operation: string,
): AppError {
  if (error.message === "IDEMPOTENCY_KEY_REUSED") {
    return new AppError({
      cause: error,
      code: error.message,
      message: "同じ冪等キーを異なる注文内容には使用できません。",
      status: 409,
    });
  }
  if (error.message === "CHECKOUT_IN_PROGRESS") {
    return new AppError({
      cause: error,
      code: error.message,
      message:
        "同じ注文の処理が進行中です。しばらくしてから再試行してください。",
      status: 409,
    });
  }
  return mapOrderRpcError(error, operation);
}
