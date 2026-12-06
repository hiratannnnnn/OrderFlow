import { AppError } from "@/lib/errors/app-error";
import { PHONE_CONSULTATION_REQUIRED_MESSAGE } from "@/lib/customer-order-copy";

type RpcError = Readonly<{ message: string }>;

const UNPROCESSABLE_CODES = new Set([
  "DELIVERY_PROVIDER_INVALID",
  "DELIVERY_QUOTE_EXPIRED",
  "DELIVERY_QUOTE_MISMATCH",
  "ORDER_CURRENCY_MISMATCH",
  "ORDER_ITEM_OPTIONS_UNSUPPORTED",
  "ORDER_ITEMS_INVALID",
  "ORDER_LEAD_TIME_NOT_ACCEPTED",
  "ORDER_QUANTITY_LIMIT_EXCEEDED",
  "ORDER_TOTAL_OUT_OF_RANGE",
  "PRODUCT_PRICE_UNAVAILABLE",
  "PRODUCT_UNAVAILABLE",
  "DELIVERY_REQUEST_FAILURE_INVALID",
  "DELIVERY_REQUEST_RESULT_INVALID",
]);

const CONFLICT_CODES = new Set([
  "DELIVERY_REQUEST_ALREADY_RESERVED",
  "DELIVERY_REQUEST_NOT_RESOLVABLE",
  "DELIVERY_REQUEST_RESULT_MISMATCH",
  "DELIVERY_QUOTE_ALREADY_USED",
  "INVALID_DELIVERY_TRANSITION",
  "INVALID_ORDER_TRANSITION",
  "INVALID_PAYMENT_OUTCOME",
  "INVALID_PAYMENT_TRANSITION",
  "INVALID_PREPARATION_TRANSITION",
  "ORDER_COMPLETION_PREREQUISITE_NOT_MET",
  "ORDER_CONFIRMATION_PREREQUISITE_NOT_MET",
  "ORDER_PREPARATION_PREREQUISITE_NOT_MET",
  "ORDER_DELIVERY_PREREQUISITE_NOT_MET",
  "IDEMPOTENCY_KEY_REUSED",
]);

const NOT_FOUND_CODES = new Set([
  "DELIVERY_REQUEST_NOT_FOUND",
  "ORDER_NOT_FOUND",
  "PAYMENT_NOT_FOUND",
  "STORE_NOT_FOUND",
]);

const FORBIDDEN_CODES = new Set(["ADMIN_ACTOR_FORBIDDEN"]);

const UNPROCESSABLE_MESSAGES: Readonly<Record<string, string>> = {
  DELIVERY_QUOTE_EXPIRED:
    "配送見積もりの有効期限が切れました。送料を再度確認してください。",
  DELIVERY_QUOTE_MISMATCH:
    "配送先または希望日時が見積もり時から変更されています。送料を再度確認してください。",
  ORDER_CURRENCY_MISMATCH:
    "商品の通貨設定が更新されました。ページを再読み込みしてください。",
  ORDER_ITEM_OPTIONS_UNSUPPORTED:
    "選択した商品情報が更新されました。商品を選び直してください。",
  ORDER_ITEMS_INVALID: "商品を1点以上選び直してください。",
  ORDER_LEAD_TIME_NOT_ACCEPTED:
    "希望配送日時は現在受け付けていません。別の日時を選択してください。",
  ORDER_QUANTITY_LIMIT_EXCEEDED: PHONE_CONSULTATION_REQUIRED_MESSAGE,
  ORDER_TOTAL_OUT_OF_RANGE:
    "注文金額が受付範囲外です。商品数量を変更してください。",
  PRODUCT_PRICE_UNAVAILABLE:
    "商品の価格が更新されました。ページを再読み込みして選び直してください。",
  PRODUCT_UNAVAILABLE:
    "選択した商品は現在注文できません。ページを再読み込みして選び直してください。",
};

export function mapOrderRpcError(error: RpcError, operation: string): AppError {
  if (FORBIDDEN_CODES.has(error.message)) {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "この店舗を操作する権限がありません。",
      status: 403,
    });
  }
  if (UNPROCESSABLE_CODES.has(error.message)) {
    return new AppError({
      cause: error,
      code: error.message,
      message:
        UNPROCESSABLE_MESSAGES[error.message] ??
        "注文内容を現在の条件で確定できません。",
      status: 422,
    });
  }
  if (CONFLICT_CODES.has(error.message)) {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "注文の状態が更新されているため、操作を完了できません。",
      status: 409,
    });
  }
  if (NOT_FOUND_CODES.has(error.message)) {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "対象が見つかりません。",
      status: 404,
    });
  }

  return new AppError({
    cause: error,
    code: "DATABASE_OPERATION_FAILED",
    message: "データベース操作に失敗しました。",
    status: 500,
  });
}

export function invalidOrderRpcResponse(operation: string): AppError {
  return new AppError({
    code: "DATABASE_RESPONSE_INVALID",
    details: { operation },
    message: "データベースから不正な応答を受け取りました。",
    status: 500,
  });
}
