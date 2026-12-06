"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import type { PublicMenuItem } from "@/server/menu/menu-repository";
import type { PublicOrderAcceptanceRule } from "@/server/menu/menu-repository";
import {
  LARGE_ORDER_ADVISORY_MESSAGE,
  PHONE_CONSULTATION_REQUIRED_MESSAGE,
} from "@/lib/customer-order-copy";
import {
  cartQuantity,
  earliestPhoneConsultationQuantity,
  type CartQuantities,
  isDeliveryQuoteExpired,
  readCustomerApiData,
  requiresPhoneConsultation,
  sanitizeCart,
} from "../customer-order-view";

type MenuResponse = {
  acceptanceRules: readonly PublicOrderAcceptanceRule[];
  items: readonly PublicMenuItem[];
  store: { name: string; slug: string };
};
type DeliveryQuote = {
  amount: number;
  currency: "JPY";
  expiresAt: string;
  quoteId: string;
  requestedDeliveryAt: string;
};
type AddressForm = {
  address1: string;
  address2: string;
  city: string;
  postalCode: string;
  state: string;
};
type OrderStep = "products" | "delivery" | "confirmation";
type DevelopmentDeliveryScenario = "near" | "standard" | "far";

const developmentAddresses: Readonly<
  Record<DevelopmentDeliveryScenario, AddressForm>
> = {
  near: {
    address1: "まぼろし町1-1",
    address2: "近距離テスト広場",
    city: "藤井寺市",
    postalCode: "583-0000",
    state: "大阪府",
  },
  standard: {
    address1: "まぼろし町2-2",
    address2: "標準テスト広場",
    city: "藤井寺市",
    postalCode: "583-0000",
    state: "大阪府",
  },
  far: {
    address1: "おとぎ町3-3",
    address2: "遠距離テスト広場",
    city: "藤井寺市",
    postalCode: "583-0000",
    state: "大阪府",
  },
};

const orderSteps: readonly Readonly<{
  id: OrderStep;
  label: string;
  number: string;
}>[] = [
  { id: "products", label: "商品を選ぶ", number: "01" },
  { id: "delivery", label: "お届け先", number: "02" },
  { id: "confirmation", label: "注文確認", number: "03" },
];

const emptyAddress: AddressForm = {
  address1: "",
  address2: "",
  city: "",
  postalCode: "",
  state: "",
};

export function CustomerOrderFlow({
  developmentMode,
  storeSlug,
}: {
  developmentMode: boolean;
  storeSlug: string;
}) {
  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [cart, setCart] = useState<CartQuantities>({});
  const [address, setAddress] = useState<AddressForm>(emptyAddress);
  const [requestedAt, setRequestedAt] = useState("");
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);
  const [customer, setCustomer] = useState({ email: "", name: "", phone: "" });
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<OrderStep>("products");
  const [loading, setLoading] = useState(true);
  const [quoting, setQuoting] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<PublicMenuItem | null>(
    null,
  );
  const [draftQuantity, setDraftQuantity] = useState(0);
  const errorRef = useRef<HTMLDivElement>(null);
  const productDialogRef = useRef<HTMLDialogElement>(null);
  const quantityIncreaseRef = useRef<HTMLButtonElement>(null);
  const productTriggerRef = useRef<HTMLButtonElement | null>(null);
  const stepTabRefs = useRef<
    Partial<Record<OrderStep, HTMLButtonElement | null>>
  >({});
  const checkoutAttempt = useRef<{
    body: string;
    key: string;
  } | null>(null);
  const checkoutInFlight = useRef(false);
  const storageKey = `orderflow_cart_${storeSlug}`;

  const loadMenu = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/stores/${storeSlug}/menu`);
      const nextMenu = await readCustomerApiData<MenuResponse>(response);
      setMenu(nextMenu);
      const saved = sessionStorage.getItem(storageKey);
      let parsed: unknown = {};
      try {
        parsed = saved ? JSON.parse(saved) : {};
      } catch {
        sessionStorage.removeItem(storageKey);
      }
      setCart(
        sanitizeCart(
          parsed,
          new Set(nextMenu.items.map((item) => item.productId)),
        ),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "メニューを取得できませんでした。",
      );
    } finally {
      setLoading(false);
    }
  }, [storageKey, storeSlug]);

  useEffect(() => {
    void loadMenu();
  }, [loadMenu]);

  useEffect(() => {
    if (menu) sessionStorage.setItem(storageKey, JSON.stringify(cart));
  }, [cart, menu, storageKey]);

  useEffect(() => {
    if (error && !loading) errorRef.current?.focus();
  }, [error, loading]);

  useEffect(() => {
    const dialog = productDialogRef.current;
    if (!dialog) return;
    if (selectedProduct && !dialog.open) {
      dialog.showModal();
      requestAnimationFrame(() => quantityIncreaseRef.current?.focus());
    }
    if (!selectedProduct && dialog.open) dialog.close();
  }, [selectedProduct]);

  const selectedItems = useMemo(
    () =>
      (menu?.items ?? [])
        .filter((item) => (cart[item.productId] ?? 0) > 0)
        .map((item) => ({ ...item, quantity: cart[item.productId] ?? 0 })),
    [cart, menu],
  );
  const subtotal = selectedItems.reduce(
    (total, item) => total + item.unitPrice * item.quantity,
    0,
  );
  const totalContentQuantity = selectedItems.reduce(
    (total, item) => total + item.contentQuantity * item.quantity,
    0,
  );
  const earliestConsultationQuantity = earliestPhoneConsultationQuantity(
    menu?.acceptanceRules ?? [],
  );
  const showLargeOrderAdvisory =
    earliestConsultationQuantity !== null &&
    totalContentQuantity >= earliestConsultationQuantity;
  const phoneConsultationRequired =
    requestedAt.length > 0 &&
    requiresPhoneConsultation({
      requestedDeliveryAt: new Date(requestedAt),
      rules: menu?.acceptanceRules ?? [],
      totalQuantity: totalContentQuantity,
    });
  const draftTotalContentQuantity = selectedProduct
    ? totalContentQuantity -
      (cart[selectedProduct.productId] ?? 0) * selectedProduct.contentQuantity +
      draftQuantity * selectedProduct.contentQuantity
    : totalContentQuantity;
  const showDraftLargeOrderAdvisory =
    earliestConsultationQuantity !== null &&
    draftTotalContentQuantity >= earliestConsultationQuantity;

  function canOpenStep(candidate: OrderStep): boolean {
    if (candidate === "products") return true;
    if (candidate === "delivery") return selectedItems.length > 0;
    return quote !== null;
  }

  function openStep(nextStep: OrderStep): void {
    if (!canOpenStep(nextStep)) return;
    setError(null);
    setStep(nextStep);
  }

  function handleStepKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    currentStep: OrderStep,
  ): void {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const available = orderSteps.filter(({ id }) => canOpenStep(id));
    const currentIndex = available.findIndex(({ id }) => id === currentStep);
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const nextIndex =
      (currentIndex + direction + available.length) % available.length;
    const nextStep = available[nextIndex]?.id;
    if (!nextStep) return;
    setStep(nextStep);
    stepTabRefs.current[nextStep]?.focus();
  }

  function updateQuantity(productId: string, quantity: number) {
    setCart((current) => {
      const next = { ...current };
      if (quantity <= 0) delete next[productId];
      else next[productId] = Math.min(quantity, 1_000);
      return next;
    });
    setQuote(null);
    checkoutAttempt.current = null;
  }

  function openProduct(item: PublicMenuItem, trigger: HTMLButtonElement): void {
    productTriggerRef.current = trigger;
    setDraftQuantity(cart[item.productId] ?? 0);
    setSelectedProduct(item);
  }

  function closeProduct(): void {
    setSelectedProduct(null);
    requestAnimationFrame(() => productTriggerRef.current?.focus());
  }

  function confirmProduct(): void {
    if (!selectedProduct) return;
    updateQuantity(selectedProduct.productId, draftQuantity);
    closeProduct();
  }

  function fillDevelopmentForm(
    scenario: DevelopmentDeliveryScenario,
    requiresPhoneConsultation = false,
  ): void {
    setAddress(developmentAddresses[scenario]);
    setRequestedAt(developmentDeliveryTime());
    setCustomer({
      email: "dev-customer@example.test",
      name: "開発テスト顧客",
      phone: "090-1234-5678",
    });
    if (requiresPhoneConsultation) {
      const consultationCart = buildPhoneConsultationCart(menu?.items ?? []);
      if (consultationCart) setCart(consultationCart);
    }
    setQuote(null);
    checkoutAttempt.current = null;
  }

  function updateAddress(field: keyof AddressForm, value: string) {
    setAddress((current) => ({ ...current, [field]: value }));
    setQuote(null);
    checkoutAttempt.current = null;
  }

  function deliveryAddress() {
    return {
      city: address.city,
      countryCode: "JP" as const,
      postalCode: address.postalCode,
      state: address.state,
      streetAddress: [
        address.address1,
        ...(address.address2 ? [address.address2] : []),
      ],
    };
  }

  async function requestQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phoneConsultationRequired) return;
    setQuoting(true);
    setError(null);
    try {
      const response = await fetch(`/api/stores/${storeSlug}/delivery-quotes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          deliveryAddress: deliveryAddress(),
          requestedDeliveryAt: new Date(requestedAt).toISOString(),
        }),
      });
      const nextQuote = await readCustomerApiData<DeliveryQuote>(response);
      setQuote(nextQuote);
      setStep("confirmation");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "配送見積もりを取得できませんでした。",
      );
    } finally {
      setQuoting(false);
    }
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote || checkoutInFlight.current) return;
    if (isDeliveryQuoteExpired(quote.expiresAt)) {
      setQuote(null);
      setStep("delivery");
      checkoutAttempt.current = null;
      setError(
        "配送見積もりの有効期限が切れました。送料を再度確認してください。",
      );
      return;
    }
    checkoutInFlight.current = true;
    setCheckingOut(true);
    setError(null);
    const rawBody = JSON.stringify({
      customer,
      deliveryAddress: deliveryAddress(),
      deliveryQuoteId: quote.quoteId,
      items: selectedItems.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      })),
      requestedDeliveryAt: quote.requestedDeliveryAt,
    });
    const attempt =
      checkoutAttempt.current?.body === rawBody
        ? checkoutAttempt.current
        : { body: rawBody, key: crypto.randomUUID() };
    checkoutAttempt.current = attempt;
    try {
      const response = await fetch(`/api/stores/${storeSlug}/checkouts`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": attempt.key,
        },
        body: attempt.body,
      });
      const result = await readCustomerApiData<{
        orderReference: string;
        redirectUrl: string;
      }>(response);
      sessionStorage.removeItem(storageKey);
      window.location.assign(result.redirectUrl);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "決済を開始できませんでした。",
      );
      checkoutInFlight.current = false;
      setCheckingOut(false);
    }
  }

  if (loading)
    return (
      <main className="customer-shell">
        <p>メニューを読み込んでいます…</p>
      </main>
    );
  if (!menu) {
    return (
      <main className="customer-shell">
        <div
          className="customer-alert"
          ref={errorRef}
          role="alert"
          tabIndex={-1}
        >
          {error ?? "メニューを表示できません。"}
        </div>
        <button onClick={() => void loadMenu()} type="button">
          再読み込み
        </button>
      </main>
    );
  }

  return (
    <main className="customer-shell">
      <header className="customer-hero">
        <p>ONLINE ORDER</p>
        <h1>{menu.store.name}</h1>
        <span>お届け希望日時に合わせて、できたての商品をご用意します。</span>
      </header>

      {error ? (
        <div
          className="customer-alert"
          ref={errorRef}
          role="alert"
          tabIndex={-1}
        >
          {error}
        </div>
      ) : null}

      <div
        aria-label="注文の手順"
        className="customer-step-tabs"
        role="tablist"
      >
        {orderSteps.map(({ id, label, number }) => {
          const available = canOpenStep(id);
          const complete =
            id === "products"
              ? selectedItems.length > 0
              : id === "delivery"
                ? quote !== null
                : false;
          return (
            <button
              aria-controls={`customer-panel-${id}`}
              aria-selected={step === id}
              className="customer-step-tab"
              data-complete={complete}
              disabled={!available}
              id={`customer-tab-${id}`}
              key={id}
              onClick={() => openStep(id)}
              onKeyDown={(event) => handleStepKeyDown(event, id)}
              ref={(node) => {
                stepTabRefs.current[id] = node;
              }}
              role="tab"
              tabIndex={step === id ? 0 : -1}
              type="button"
            >
              <span>{number}</span>
              <strong>{label}</strong>
            </button>
          );
        })}
      </div>

      {step === "products" ? (
        <section
          aria-labelledby="customer-tab-products"
          className="customer-step-panel"
          id="customer-panel-products"
          role="tabpanel"
        >
          <div className="customer-panel-heading">
            <p>OUR SELECTION</p>
            <h2>商品を選ぶ</h2>
            <span>
              商品名とセット構成はご提案用の仮案です。候補を比較しながらお選びください。
            </span>
          </div>
          {menu.items.length === 0 ? (
            <p className="customer-empty">現在注文できる商品はありません。</p>
          ) : (
            <div className="customer-menu-grid">
              {menu.items.map((item, index) => (
                <article
                  className="customer-product-card"
                  data-selected={(cart[item.productId] ?? 0) > 0}
                  key={item.productId}
                >
                  <div className="customer-product-main">
                    <div>
                      <span className="customer-product-kicker">
                        OPTION {String(index + 1).padStart(2, "0")}
                      </span>
                      <h3>{item.productName}</h3>
                      <span>1セット {item.contentQuantity}個</span>
                      <p>{item.description}</p>
                    </div>
                    <div className="customer-product-media">
                      {item.imagePath?.startsWith("/") ? (
                        <Image
                          alt=""
                          fill
                          sizes="(max-width: 672px) 6rem, 6.5rem"
                          src={item.imagePath}
                        />
                      ) : (
                        <span>商品画像を追加予定</span>
                      )}
                    </div>
                  </div>
                  <div className="customer-product-action">
                    <strong>
                      {formatTaxIncludedMoney(item.unitPrice, item.currency)}
                    </strong>
                    <button
                      aria-label={`${item.productName}の数量を選ぶ`}
                      className="customer-product-select"
                      onClick={(event) =>
                        openProduct(item, event.currentTarget)
                      }
                      type="button"
                    >
                      {(cart[item.productId] ?? 0) > 0
                        ? `${cart[item.productId]}セット選択中`
                        : "セット数を選ぶ"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
          <ConsultationNotice
            id="customer-large-order-guidance"
            message={LARGE_ORDER_ADVISORY_MESSAGE}
            role="status"
            title="まとまった数量のご注文について"
            visible={showLargeOrderAdvisory}
          />
          <div
            className="customer-cart-summary"
            data-empty={!selectedItems.length}
          >
            <div>
              <span>{selectedItems.length ? "選択中" : "未選択"}</span>
              <strong>
                {cartQuantity(cart)}セット（合計{totalContentQuantity}個）・
                {formatTaxIncludedMoney(subtotal, "JPY")}
              </strong>
              {!selectedItems.length ? (
                <p
                  className="customer-cart-guidance"
                  id="customer-cart-guidance"
                >
                  商品を1セット以上選ぶと次へ進めます。
                </p>
              ) : null}
            </div>
            <button
              aria-describedby={
                selectedItems.length
                  ? showLargeOrderAdvisory
                    ? "customer-large-order-guidance"
                    : undefined
                  : "customer-cart-guidance"
              }
              disabled={selectedItems.length === 0}
              onClick={() => openStep("delivery")}
              type="button"
            >
              お届け先の入力へ
            </button>
          </div>
        </section>
      ) : null}

      <dialog
        aria-labelledby="product-dialog-heading"
        className="customer-product-dialog"
        onCancel={(event) => {
          event.preventDefault();
          closeProduct();
        }}
        ref={productDialogRef}
      >
        {selectedProduct ? (
          <div className="customer-dialog-content">
            <button
              aria-label="商品選択を閉じる"
              className="customer-dialog-close"
              onClick={closeProduct}
              type="button"
            >
              ×
            </button>
            <p className="customer-dialog-eyebrow">SELECT QUANTITY</p>
            <h2 id="product-dialog-heading">{selectedProduct.productName}</h2>
            <p>{selectedProduct.description}</p>
            <p>1セット {selectedProduct.contentQuantity}個入り</p>
            <strong className="customer-dialog-price">
              {formatTaxIncludedMoney(
                selectedProduct.unitPrice,
                selectedProduct.currency,
              )}
            </strong>
            <fieldset className="customer-dialog-quantity">
              <legend className="sr-only">
                {selectedProduct.productName}の注文セット数
              </legend>
              <button
                aria-label="1セット減らす"
                disabled={draftQuantity === 0}
                onClick={() =>
                  setDraftQuantity((quantity) => Math.max(0, quantity - 1))
                }
                type="button"
              >
                −
              </button>
              <output aria-live="polite">{draftQuantity}セット</output>
              <button
                aria-label="1セット増やす"
                disabled={draftQuantity >= 1_000}
                onClick={() =>
                  setDraftQuantity((quantity) => Math.min(1_000, quantity + 1))
                }
                ref={quantityIncreaseRef}
                type="button"
              >
                ＋
              </button>
            </fieldset>
            <ConsultationNotice
              id="customer-dialog-large-order-guidance"
              message={LARGE_ORDER_ADVISORY_MESSAGE}
              role="status"
              title="まとまった数量のご注文について"
              visible={showDraftLargeOrderAdvisory}
            />
            <div className="customer-dialog-actions">
              <button onClick={closeProduct} type="button">
                キャンセル
              </button>
              <button
                aria-describedby={
                  showDraftLargeOrderAdvisory
                    ? "customer-dialog-large-order-guidance"
                    : undefined
                }
                className="customer-primary-button"
                onClick={confirmProduct}
                type="button"
              >
                {draftQuantity === 0 ? "カートから削除" : "カートに反映"}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>

      {step === "delivery" ? (
        <form
          aria-labelledby="customer-tab-delivery"
          className="customer-step-panel customer-form-panel"
          id="customer-panel-delivery"
          onSubmit={(event) => void requestQuote(event)}
          role="tabpanel"
        >
          <div className="customer-panel-heading">
            <p>DELIVERY</p>
            <h2>お届け先と日時</h2>
            <span>送料と配送可否を確認するために必要な情報です。</span>
          </div>
          {developmentMode ? (
            <aside className="customer-development-helper">
              <div>
                <strong>開発用入力サポート</strong>
                <p>架空住所のマーカーでFake送料と電話相談条件を再現します。</p>
              </div>
              <div className="customer-development-actions">
                <button
                  onClick={() => fillDevelopmentForm("near")}
                  type="button"
                >
                  近距離：¥450（税込）
                </button>
                <button
                  onClick={() => fillDevelopmentForm("standard")}
                  type="button"
                >
                  標準：¥850（税込）
                </button>
                <button
                  onClick={() => fillDevelopmentForm("far")}
                  type="button"
                >
                  遠距離：¥1,350（税込）
                </button>
                <button
                  onClick={() => fillDevelopmentForm("standard", true)}
                  type="button"
                >
                  電話相談（31個）
                </button>
              </div>
            </aside>
          ) : null}
          <div className="customer-form-grid">
            <label>
              郵便番号
              <input
                autoComplete="postal-code"
                inputMode="numeric"
                onChange={(e) => updateAddress("postalCode", e.target.value)}
                pattern="[0-9]{3}-?[0-9]{4}"
                placeholder="583-0000"
                required
                value={address.postalCode}
              />
            </label>
            <label>
              都道府県
              <input
                autoComplete="address-level1"
                onChange={(e) => updateAddress("state", e.target.value)}
                required
                value={address.state}
              />
            </label>
            <label>
              市区町村
              <input
                autoComplete="address-level2"
                onChange={(e) => updateAddress("city", e.target.value)}
                required
                value={address.city}
              />
            </label>
            <label>
              番地
              <input
                autoComplete="address-line1"
                onChange={(e) => updateAddress("address1", e.target.value)}
                required
                value={address.address1}
              />
            </label>
            <label>
              建物名・部屋番号
              <input
                autoComplete="address-line2"
                onChange={(e) => updateAddress("address2", e.target.value)}
                value={address.address2}
              />
            </label>
            <label>
              希望配送日時
              <input
                min={minimumDeliveryTime()}
                onChange={(e) => {
                  setRequestedAt(e.target.value);
                  setQuote(null);
                  checkoutAttempt.current = null;
                }}
                required
                type="datetime-local"
                value={requestedAt}
              />
            </label>
          </div>
          <ConsultationNotice
            id="customer-phone-consultation-required"
            message={PHONE_CONSULTATION_REQUIRED_MESSAGE}
            role="alert"
            title="お電話でご相談ください"
            visible={phoneConsultationRequired}
          />
          <div className="customer-panel-actions">
            <button
              className="customer-secondary-button"
              onClick={() => openStep("products")}
              type="button"
            >
              商品選択へ戻る
            </button>
            <button
              aria-describedby={
                phoneConsultationRequired
                  ? "customer-phone-consultation-required"
                  : undefined
              }
              disabled={quoting || phoneConsultationRequired}
              type="submit"
            >
              {phoneConsultationRequired
                ? "電話相談が必要です"
                : quoting
                  ? "見積もり中…"
                  : "配送可否と送料を確認"}
            </button>
          </div>
        </form>
      ) : null}

      {step === "confirmation" && quote ? (
        <form
          aria-labelledby="customer-tab-confirmation"
          className="customer-step-panel customer-confirmation-panel"
          id="customer-panel-confirmation"
          onSubmit={(event) => void checkout(event)}
          role="tabpanel"
        >
          <div className="customer-panel-heading">
            <p>CONFIRMATION</p>
            <h2>ご注文の確認</h2>
            <span>商品、配送先、金額をご確認のうえ決済へお進みください。</span>
          </div>
          <div className="customer-confirmation-grid">
            <section aria-labelledby="order-summary-heading">
              <h3 id="order-summary-heading">商品と金額</h3>
              <ul className="customer-order-lines">
                {selectedItems.map((item) => (
                  <li key={item.productId}>
                    <span>
                      {item.productName} × {item.quantity}セット（計
                      {item.contentQuantity * item.quantity}個）
                    </span>
                    <strong>
                      {formatTaxIncludedMoney(
                        item.unitPrice * item.quantity,
                        "JPY",
                      )}
                    </strong>
                  </li>
                ))}
                <li>
                  <span>配送料</span>
                  <strong>
                    {formatTaxIncludedMoney(quote.amount, quote.currency)}
                  </strong>
                </li>
                <li className="customer-grand-total">
                  <span>合計</span>
                  <strong>
                    {formatTaxIncludedMoney(
                      subtotal + quote.amount,
                      quote.currency,
                    )}
                  </strong>
                </li>
              </ul>
            </section>
            <section aria-labelledby="delivery-summary-heading">
              <h3 id="delivery-summary-heading">お届け情報</h3>
              <dl className="customer-confirmation-meta">
                <div>
                  <dt>お届け先</dt>
                  <dd>
                    〒{address.postalCode}
                    <br />
                    {address.state}
                    {address.city}
                    {address.address1}
                    {address.address2 ? ` ${address.address2}` : ""}
                  </dd>
                </div>
                <div>
                  <dt>希望配送日時</dt>
                  <dd>
                    {new Intl.DateTimeFormat("ja-JP", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(quote.requestedDeliveryAt))}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
          <section
            aria-labelledby="customer-contact-heading"
            className="customer-contact-section"
          >
            <h3 id="customer-contact-heading">ご連絡先</h3>
            <div className="customer-form-grid">
              <label>
                お名前
                <input
                  autoComplete="name"
                  onChange={(e) => {
                    setCustomer((v) => ({ ...v, name: e.target.value }));
                    checkoutAttempt.current = null;
                  }}
                  required
                  value={customer.name}
                />
              </label>
              <label>
                メールアドレス
                <input
                  autoComplete="email"
                  onChange={(e) => {
                    setCustomer((v) => ({ ...v, email: e.target.value }));
                    checkoutAttempt.current = null;
                  }}
                  required
                  type="email"
                  value={customer.email}
                />
              </label>
              <label>
                電話番号
                <input
                  autoComplete="tel"
                  inputMode="tel"
                  maxLength={20}
                  onChange={(e) => {
                    setCustomer((v) => ({ ...v, phone: e.target.value }));
                    checkoutAttempt.current = null;
                  }}
                  required
                  type="tel"
                  pattern="[0-9+() -]{8,20}"
                  value={customer.phone}
                />
              </label>
            </div>
          </section>
          <div className="customer-security-note">
            <p>カード情報は当サイトで取得せず、安全な決済画面で入力します。</p>
            <p>見積もり有効期限: {formatQuoteExpiry(quote.expiresAt)}</p>
          </div>
          <div className="customer-panel-actions">
            <button
              className="customer-secondary-button"
              onClick={() => openStep("delivery")}
              type="button"
            >
              お届け先を修正
            </button>
            <button disabled={checkingOut} type="submit">
              {checkingOut ? "決済画面を準備中…" : "決済へ進む"}
            </button>
          </div>
        </form>
      ) : null}
    </main>
  );
}

function ConsultationNotice({
  id,
  message,
  role,
  title,
  visible,
}: {
  id: string;
  message: string;
  role: "alert" | "status";
  title: string;
  visible: boolean;
}) {
  return (
    <div
      aria-hidden={!visible}
      className="customer-layout-reveal"
      data-visible={visible}
    >
      <aside className="customer-consultation-notice" id={id} role={role}>
        <strong>{title}</strong>
        <p>{message}</p>
      </aside>
    </div>
  );
}

function minimumDeliveryTime(): string {
  const date = new Date(Date.now() + 60 * 60 * 1_000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function buildPhoneConsultationCart(
  items: readonly PublicMenuItem[],
): CartQuantities | null {
  const ten = items.find((item) => item.contentQuantity === 10);
  const four = items.find((item) => item.contentQuantity === 4);
  const three = items.find((item) => item.contentQuantity === 3);
  if (!ten || !four || !three) return null;
  return {
    [ten.productId]: 2,
    [four.productId]: 2,
    [three.productId]: 1,
  };
}

function developmentDeliveryTime(): string {
  const date = new Date(Date.now() + 2 * 60 * 60 * 1_000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function formatQuoteExpiry(expiresAt: string): string {
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(expiresAt));
}

function formatTaxIncludedMoney(amount: number, currency: string): string {
  return `${new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency,
  }).format(amount)}（税込）`;
}
