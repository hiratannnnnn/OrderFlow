import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import type {
  DeliveryProvider,
  DeliveryProviderInput,
} from "./delivery-provider";
import type { DeliveryRequestRepository } from "./delivery-request-repository";
import { requestDelivery } from "./request-delivery";

const actorUserId = "71100000-0000-4000-8000-000000000001";
const operationId = "75000000-0000-4000-8000-000000000001";
const orderId = "74000000-0000-4000-8000-000000000001";
const storeId = "72000000-0000-4000-8000-000000000001";
const address = {
  city: "藤井寺市",
  countryCode: "JP" as const,
  postalCode: "5830000",
  state: "大阪府",
  streetAddress: ["まぼろし町2-2"],
};
const providerInput: Omit<DeliveryProviderInput, "externalId"> = {
  dropoff: { address, name: "受取 太郎", phone: "+819000000001" },
  manifestItems: [{ name: "シュークリーム 6個セット", quantity: 2 }],
  manifestReference: "ORDERFLOW-000001",
  pickup: {
    address: { ...address, streetAddress: ["架空町1-1"] },
    name: "OrderFlow Demo Store",
    phone: "+81720000000",
  },
  providerQuoteId: "dqt_new",
  providerStoreId: "store-1",
};
const input = {
  actorUserId,
  idempotencyKey: "delivery-request-001",
  orderId,
  providerInput,
  storeId,
};

function dependencies() {
  const repository = {
    fail: vi
      .fn<DeliveryRequestRepository["fail"]>()
      .mockResolvedValue("ambiguous"),
    reserve: vi.fn<DeliveryRequestRepository["reserve"]>().mockResolvedValue({
      operationId,
      shouldExecute: true,
      status: "reserved",
    }),
    succeed: vi
      .fn<DeliveryRequestRepository["succeed"]>()
      .mockResolvedValue("succeeded"),
  } satisfies DeliveryRequestRepository;
  const provider = {
    createDelivery: vi
      .fn<DeliveryProvider["createDelivery"]>()
      .mockResolvedValue({
        currency: "JPY",
        deliveryFee: 875,
        estimatedDropoffAt: new Date("2026-09-02T00:45:00.000Z"),
        estimatedPickupAt: new Date("2026-09-02T00:20:00.000Z"),
        providerDeliveryId: "del_external_1",
        providerQuoteId: "dqt_new",
      }),
    providerName: "uber_direct",
  } satisfies DeliveryProvider;
  return { provider, repository };
}

describe("requestDelivery", () => {
  it("uses the reserved operation ID as provider external ID and atomically persists success", async () => {
    const deps = dependencies();

    await expect(requestDelivery(input, deps)).resolves.toEqual({
      operationId,
      status: "succeeded",
    });
    expect(deps.provider.createDelivery).toHaveBeenCalledWith({
      ...providerInput,
      externalId: operationId,
    });
    expect(deps.repository.succeed).toHaveBeenCalledWith({
      actorUserId,
      currency: "JPY",
      deliveryFee: 875,
      estimatedDropoffAt: new Date("2026-09-02T00:45:00.000Z"),
      estimatedPickupAt: new Date("2026-09-02T00:20:00.000Z"),
      operationId,
      providerDeliveryId: "del_external_1",
      providerQuoteId: "dqt_new",
      requestId: "delivery-request-001",
      storeId,
    });
    expect(deps.repository.fail).not.toHaveBeenCalled();
  });

  it("overrides a runtime-injected external ID with the durable reservation ID", async () => {
    const deps = dependencies();
    const pollutedProviderInput = {
      ...providerInput,
      externalId: "attacker-controlled-id",
    } as Omit<DeliveryProviderInput, "externalId">;

    await requestDelivery(
      { ...input, providerInput: pollutedProviderInput },
      deps,
    );

    expect(deps.provider.createDelivery).toHaveBeenCalledWith(
      expect.objectContaining({ externalId: operationId }),
    );
    expect(deps.provider.createDelivery).not.toHaveBeenCalledWith(
      expect.objectContaining({ externalId: "attacker-controlled-id" }),
    );
  });

  it("never contacts the provider when the durable reservation fails", async () => {
    const deps = dependencies();
    const reservationError = new AppError({
      code: "DELIVERY_REQUEST_ALREADY_RESERVED",
      message: "already reserved",
      status: 409,
    });
    deps.repository.reserve.mockRejectedValue(reservationError);

    await expect(requestDelivery(input, deps)).rejects.toBe(reservationError);
    expect(deps.provider.createDelivery).not.toHaveBeenCalled();
    expect(deps.repository.succeed).not.toHaveBeenCalled();
    expect(deps.repository.fail).not.toHaveBeenCalled();
  });

  it.each(["reserved", "succeeded", "rejected", "ambiguous"] as const)(
    "never calls the provider when a replay returns %s",
    async (status) => {
      const deps = dependencies();
      deps.repository.reserve.mockResolvedValue({
        operationId,
        shouldExecute: false,
        status,
      });

      await expect(requestDelivery(input, deps)).resolves.toEqual({
        operationId,
        status,
      });
      expect(deps.provider.createDelivery).not.toHaveBeenCalled();
      expect(deps.repository.succeed).not.toHaveBeenCalled();
    },
  );

  it("records a definitive provider refusal as rejected", async () => {
    const deps = dependencies();
    const rejection = new AppError({
      code: "DELIVERY_REQUEST_REJECTED",
      message: "rejected",
      status: 422,
    });
    deps.provider.createDelivery.mockRejectedValue(rejection);

    await expect(requestDelivery(input, deps)).rejects.toBe(rejection);
    expect(deps.repository.fail).toHaveBeenCalledWith({
      actorUserId,
      failureCode: "PROVIDER_REJECTED",
      operationId,
      outcome: "rejected",
      requestId: "delivery-request-001",
      storeId,
    });
  });

  it.each([
    new AppError({
      code: "DELIVERY_PROVIDER_UNAVAILABLE",
      message: "unavailable",
      status: 503,
    }),
    new AppError({
      code: "DELIVERY_PROVIDER_RESPONSE_INVALID",
      message: "invalid response",
      status: 503,
    }),
    new TypeError("unexpected adapter failure"),
  ])("records uncertain provider outcome as ambiguous", async (error) => {
    const deps = dependencies();
    deps.provider.createDelivery.mockRejectedValue(error);

    await expect(requestDelivery(input, deps)).rejects.toBe(error);
    expect(deps.repository.fail).toHaveBeenCalledWith(
      expect.objectContaining({
        failureCode: "PROVIDER_RESULT_UNKNOWN",
        operationId,
        outcome: "ambiguous",
      }),
    );
  });

  it("marks a provider success as ambiguous when DB finalization fails", async () => {
    const deps = dependencies();
    const databaseError = new AppError({
      code: "DATABASE_OPERATION_FAILED",
      message: "database unavailable",
      status: 500,
    });
    deps.repository.succeed.mockRejectedValue(databaseError);

    await expect(requestDelivery(input, deps)).rejects.toBe(databaseError);
    expect(deps.repository.fail).toHaveBeenCalledWith(
      expect.objectContaining({
        failureCode: "PROVIDER_SUCCEEDED_DB_UNCONFIRMED",
        operationId,
        outcome: "ambiguous",
      }),
    );
  });

  it("preserves the primary failure when recording ambiguity also fails", async () => {
    const deps = dependencies();
    const providerError = new TypeError("connection closed after write");
    deps.provider.createDelivery.mockRejectedValue(providerError);
    deps.repository.fail.mockRejectedValue(new Error("database unavailable"));

    await expect(requestDelivery(input, deps)).rejects.toBe(providerError);
    expect(deps.provider.createDelivery).toHaveBeenCalledTimes(1);
  });
});
