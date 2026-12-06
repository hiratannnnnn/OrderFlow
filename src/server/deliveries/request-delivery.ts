import { AppError } from "@/lib/errors/app-error";
import type {
  DeliveryProvider,
  DeliveryProviderInput,
  DeliveryProviderResult,
} from "@/server/deliveries/delivery-provider";
import type {
  DeliveryRequestRepository,
  DeliveryRequestStatus,
} from "./delivery-request-repository";

export type RequestDeliveryInput = Readonly<{
  actorUserId: string;
  idempotencyKey: string;
  orderId: string;
  providerInput: Omit<DeliveryProviderInput, "externalId">;
  storeId: string;
}>;

export type RequestDeliveryResult = Readonly<{
  operationId: string;
  status: DeliveryRequestStatus;
}>;

type Dependencies = Readonly<{
  provider: DeliveryProvider;
  repository: DeliveryRequestRepository;
}>;

/**
 * Executes a trusted, freshly quoted delivery request behind a durable DB
 * reservation. Callers must load contacts and addresses from server-owned
 * order/store data; request bodies must never supply providerInput directly.
 */
export async function requestDelivery(
  input: RequestDeliveryInput,
  dependencies: Dependencies,
): Promise<RequestDeliveryResult> {
  const reservation = await dependencies.repository.reserve({
    actorUserId: input.actorUserId,
    idempotencyKey: input.idempotencyKey,
    orderId: input.orderId,
    provider: dependencies.provider.providerName,
    storeId: input.storeId,
  });

  if (!reservation.shouldExecute) {
    return {
      operationId: reservation.operationId,
      status: reservation.status,
    };
  }

  let providerResult: DeliveryProviderResult;
  try {
    providerResult = await dependencies.provider.createDelivery({
      ...input.providerInput,
      externalId: reservation.operationId,
    });
  } catch (error) {
    await recordFailureWithoutMasking({
      dependencies,
      input,
      operationId: reservation.operationId,
      outcome: isDefinitiveRejection(error) ? "rejected" : "ambiguous",
      failureCode: isDefinitiveRejection(error)
        ? "PROVIDER_REJECTED"
        : "PROVIDER_RESULT_UNKNOWN",
    });
    throw error;
  }

  try {
    const status = await dependencies.repository.succeed({
      actorUserId: input.actorUserId,
      currency: providerResult.currency,
      deliveryFee: providerResult.deliveryFee,
      estimatedDropoffAt: providerResult.estimatedDropoffAt,
      estimatedPickupAt: providerResult.estimatedPickupAt,
      operationId: reservation.operationId,
      providerDeliveryId: providerResult.providerDeliveryId,
      providerQuoteId: providerResult.providerQuoteId,
      requestId: input.idempotencyKey,
      storeId: input.storeId,
    });
    return { operationId: reservation.operationId, status };
  } catch (error) {
    await recordFailureWithoutMasking({
      dependencies,
      input,
      operationId: reservation.operationId,
      outcome: "ambiguous",
      failureCode: "PROVIDER_SUCCEEDED_DB_UNCONFIRMED",
    });
    throw error;
  }
}

function isDefinitiveRejection(error: unknown): boolean {
  return (
    error instanceof AppError && error.code === "DELIVERY_REQUEST_REJECTED"
  );
}

async function recordFailureWithoutMasking(options: {
  dependencies: Dependencies;
  failureCode: string;
  input: RequestDeliveryInput;
  operationId: string;
  outcome: "ambiguous" | "rejected";
}): Promise<void> {
  try {
    await options.dependencies.repository.fail({
      actorUserId: options.input.actorUserId,
      failureCode: options.failureCode,
      operationId: options.operationId,
      outcome: options.outcome,
      requestId: options.input.idempotencyKey,
      storeId: options.input.storeId,
    });
  } catch {
    // Preserve the provider/finalization error. A still-reserved operation is
    // fail-closed and must be reconciled; it must never trigger an auto-retry.
  }
}
