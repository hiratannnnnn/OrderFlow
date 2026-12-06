import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import { mapOrderRpcError } from "@/server/orders/order-rpc-error";
import { fakePaymentNotFound } from "./complete-fake-payment";
import type {
  CompletedFakePayment,
  FakePaymentRepository,
} from "./fake-payment-repository";

const responseSchema = z
  .object({
    order_status: z.enum(["confirmed", "completed"]),
    payment_status: z.literal("paid"),
    public_reference: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  })
  .strict();

export class SupabaseFakePaymentRepository implements FakePaymentRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async complete(input: {
    providerCheckoutId: string;
    publicReference: string;
    requestId: string;
    tokenHash: string;
  }): Promise<CompletedFakePayment> {
    const operation = "complete_fake_payment";
    const { data, error } = await this.client.rpc(operation, {
      p_provider_checkout_id: input.providerCheckoutId,
      p_public_reference: input.publicReference,
      p_request_id: input.requestId,
      p_token_hash: input.tokenHash,
    });
    if (error?.message === "ORDER_ACCESS_DENIED") {
      throw fakePaymentNotFound(error);
    }
    if (error !== null) throw mapOrderRpcError(error, operation);

    const parsed = responseSchema.safeParse(data);
    if (!parsed.success) {
      throw new AppError({
        code: "DATABASE_RESPONSE_INVALID",
        details: { operation },
        message: "データベースから不正な応答を受け取りました。",
        status: 500,
      });
    }
    return {
      orderStatus: parsed.data.order_status,
      paymentStatus: parsed.data.payment_status,
      publicReference: parsed.data.public_reference,
    };
  }
}
