import { describe, expect, it } from "vitest";
import {
  AdminApiError,
  canRequestAdminConfirmationResend,
  formatAdminAddress,
  formatAdminDateTime,
  formatAdminMoney,
  formatAdminTaxIncludedMoney,
  getAdminPreparationAction,
  getAdminDeliveryAction,
  getAdminStatusLabel,
  getAdminStatusTone,
  readAdminApiData,
} from "./admin-order-view";

describe("admin order presentation", () => {
  it("formats dates, money, and addresses for Japanese operators", () => {
    expect(formatAdminDateTime("2026-08-28T03:30:00.000Z")).toContain(
      "2026/08/28",
    );
    expect(formatAdminMoney(1280, "JPY")).toBe("￥1,280");
    expect(formatAdminTaxIncludedMoney(1280, "JPY")).toBe("￥1,280（税込）");
    expect(
      formatAdminAddress({
        city: "藤井寺市",
        countryCode: "JP",
        postalCode: "5830000",
        state: "大阪府",
        streetAddress: ["まぼろし町2-2", "テスト広場"],
      }),
    ).toBe("〒583-0000 大阪府藤井寺市まぼろし町2-2 テスト広場");
  });

  it("maps statuses to operator-facing labels and tones", () => {
    expect(getAdminStatusLabel("partially_refunded")).toBe("一部返金済み");
    expect(getAdminStatusTone("courier_assigned")).toBe("info");
    expect(getAdminStatusTone("problem")).toBe("danger");
    expect(getAdminStatusTone("pending_payment")).toBe("neutral");
  });

  it("offers only valid preparation transitions", () => {
    expect(
      getAdminPreparationAction({
        orderStatus: "confirmed",
        paymentStatus: "paid",
        preparationStatus: "not_started",
      }),
    ).toEqual({ targetStatus: "preparing", label: "調理を開始" });
    expect(
      getAdminPreparationAction({
        orderStatus: "confirmed",
        paymentStatus: "paid",
        preparationStatus: "preparing",
      }),
    ).toEqual({ targetStatus: "ready", label: "発送可能にする" });
    expect(
      getAdminPreparationAction({
        orderStatus: "pending_payment",
        paymentStatus: "pending",
        preparationStatus: "not_started",
      }),
    ).toBeNull();
    expect(
      getAdminPreparationAction({
        orderStatus: "confirmed",
        paymentStatus: "paid",
        preparationStatus: "ready",
      }),
    ).toBeNull();
  });

  it("offers dispatch and completion actions only in operational order", () => {
    const readyOrder = {
      deliveryStatus: "not_requested" as const,
      orderStatus: "confirmed" as const,
      paymentStatus: "paid" as const,
      preparationStatus: "ready" as const,
    };
    expect(getAdminDeliveryAction(readyOrder)).toEqual({
      label: "発送しました",
      targetStatus: "picked_up",
    });
    expect(
      getAdminDeliveryAction({ ...readyOrder, deliveryStatus: "picked_up" }),
    ).toEqual({ label: "配達完了にする", targetStatus: "delivered" });
    expect(
      getAdminDeliveryAction({ ...readyOrder, deliveryStatus: "delivered" }),
    ).toBeNull();
    expect(
      getAdminDeliveryAction({
        ...readyOrder,
        preparationStatus: "preparing",
      }),
    ).toBeNull();
  });

  it("offers confirmation resend only after an order is confirmed", () => {
    expect(canRequestAdminConfirmationResend("pending_payment")).toBe(false);
    expect(canRequestAdminConfirmationResend("cancelled")).toBe(false);
    expect(canRequestAdminConfirmationResend("problem")).toBe(false);
    expect(canRequestAdminConfirmationResend("confirmed")).toBe(true);
    expect(canRequestAdminConfirmationResend("completed")).toBe(true);
  });
});

describe("readAdminApiData", () => {
  it("returns the data envelope", async () => {
    const response = Response.json({ data: { id: "order-1" } });

    await expect(readAdminApiData<{ id: string }>(response)).resolves.toEqual({
      id: "order-1",
    });
  });

  it("preserves API error messages and status", async () => {
    const response = Response.json(
      { error: { message: "注文が見つかりません。" } },
      { status: 404 },
    );

    await expect(readAdminApiData(response)).rejects.toEqual(
      new AdminApiError("注文が見つかりません。", 404),
    );
  });

  it("rejects malformed success responses", async () => {
    const response = Response.json({ result: {} });

    await expect(readAdminApiData(response)).rejects.toEqual(
      new AdminApiError("管理 API の応答形式が不正です。", 200),
    );
  });
});
