import { describe, expect, it } from "vitest";
import { mapOrderRpcError } from "./order-rpc-error";

const publicOrderErrors = [
  [
    "DELIVERY_QUOTE_EXPIRED",
    "配送見積もりの有効期限が切れました。送料を再度確認してください。",
  ],
  [
    "DELIVERY_QUOTE_MISMATCH",
    "配送先または希望日時が見積もり時から変更されています。送料を再度確認してください。",
  ],
  [
    "ORDER_CURRENCY_MISMATCH",
    "商品の通貨設定が更新されました。ページを再読み込みしてください。",
  ],
  [
    "ORDER_ITEM_OPTIONS_UNSUPPORTED",
    "選択した商品情報が更新されました。商品を選び直してください。",
  ],
  ["ORDER_ITEMS_INVALID", "商品を1点以上選び直してください。"],
  [
    "ORDER_LEAD_TIME_NOT_ACCEPTED",
    "希望配送日時は現在受け付けていません。別の日時を選択してください。",
  ],
  [
    "ORDER_QUANTITY_LIMIT_EXCEEDED",
    "まとまった数量のご注文は、ご用意する時間や受け渡し方法を確認するため、お電話でご相談を承っています。数量はそのままで、店舗までお気軽にお電話ください。",
  ],
  [
    "ORDER_TOTAL_OUT_OF_RANGE",
    "注文金額が受付範囲外です。商品数量を変更してください。",
  ],
  [
    "PRODUCT_PRICE_UNAVAILABLE",
    "商品の価格が更新されました。ページを再読み込みして選び直してください。",
  ],
  [
    "PRODUCT_UNAVAILABLE",
    "選択した商品は現在注文できません。ページを再読み込みして選び直してください。",
  ],
] as const;

describe("mapOrderRpcError", () => {
  it.each(publicOrderErrors)(
    "maps %s to an actionable public message without internal details",
    (code, message) => {
      expect(
        mapOrderRpcError({ message: code }, "begin_checkout"),
      ).toMatchObject({
        code,
        details: undefined,
        message,
        status: 422,
      });
    },
  );

  it("keeps unknown database errors generic", () => {
    expect(
      mapOrderRpcError(
        { message: "relation private_table does not exist" },
        "begin_checkout",
      ),
    ).toMatchObject({
      code: "DATABASE_OPERATION_FAILED",
      details: undefined,
      message: "データベース操作に失敗しました。",
      status: 500,
    });
  });
});
