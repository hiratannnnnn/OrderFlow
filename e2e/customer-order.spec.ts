import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import {
  customerTestCronSecret,
  customerTestOrigin,
} from "./support/development-runtime.mjs";
import {
  fixture,
  queryLocalSql,
  readLocalSupabaseStatus,
} from "./support/local-supabase.mjs";

const appOrigin = customerTestOrigin;
const cronSecret = customerTestCronSecret;

test.beforeEach(() => {
  resetAdminAuthRateLimit();
});

test("public corporate entry points expose keyboard navigation and current page", async ({
  page,
}) => {
  await page.goto("/");

  const skipLink = page.getByRole("link", { name: "本文へ移動" });
  await page.keyboard.press("Tab");
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main-content$/);
  await expect(page.locator("main#main-content")).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: /OrderFlow/ }).first(),
  ).toHaveAttribute("aria-current", "page");

  await page.getByRole("link", { name: "法人・大口注文" }).first().click();
  await expect(page).toHaveURL(`/business/${fixture.storeSlug}`);
  await expect(page.locator("main#main-content")).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: "法人・大口注文" }).first(),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { level: 1, name: "法人・大口注文のご案内" }),
  ).toBeVisible();
});

test("guest order is paid and prepared by a store administrator", async ({
  page,
}, testInfo) => {
  const customerName = `E2E 顧客 ${testInfo.repeatEachIndex}-${testInfo.retry}`;
  const checkoutRequests: unknown[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith(`/api/stores/${fixture.storeSlug}/checkouts`)
    ) {
      checkoutRequests.push(request.postDataJSON());
    }
  });

  await page.goto("/");
  await page.getByRole("link", { name: "顧客注文を開く" }).click();
  await expect(page).toHaveURL(`/order/${fixture.storeSlug}`);
  await expect(
    page.getByRole("heading", { name: "OrderFlow Demo Store" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "シュークリームA 4個セット" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "シュークリームA 6個セット" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "お試し3個セット" }),
  ).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(9);
  await expect(page.getByRole("tab", { name: /商品を選ぶ/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tab", { name: /注文確認/ })).toBeDisabled();
  const deliveryButton = page.getByRole("button", {
    name: "お届け先の入力へ",
  });
  await expect(deliveryButton).toBeDisabled();
  await expect(deliveryButton).toHaveCSS("cursor", "not-allowed");
  await expect(
    page.getByText("商品を1セット以上選ぶと次へ進めます。"),
  ).toBeVisible();
  await expect(page.locator(".customer-product-media")).toHaveCount(9);
  await expect(page.locator(".customer-product-media").first()).toBeVisible();

  const cancelledProduct = page.getByRole("button", {
    name: "シュークリームA 10個セットの数量を選ぶ",
  });
  await cancelledProduct.click();
  await expect(
    page.getByRole("dialog", { name: "シュークリームA 10個セット" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "1セット増やす" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("1セット", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(cancelledProduct).toBeFocused();
  await expect(cancelledProduct).toHaveText("セット数を選ぶ");

  const firstProduct = page.getByRole("button", {
    name: "シュークリームA 4個セットの数量を選ぶ",
  });
  await firstProduct.focus();
  await page.keyboard.press("Enter");
  const increaseFirstProduct = page.getByRole("button", {
    name: "1セット増やす",
  });
  await expect(increaseFirstProduct).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("1セット", { exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByText("2セット", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "カートに反映" }).click();
  await expect(firstProduct).toBeFocused();
  await expect(firstProduct).toHaveText("2セット選択中");

  const secondProduct = page.getByRole("button", {
    name: "シュークリームA 6個セットの数量を選ぶ",
  });
  await secondProduct.click();
  await page.getByRole("button", { name: "1セット増やす" }).click();
  await page.getByRole("button", { name: "カートに反映" }).click();
  await expect(page.getByText(/3セット（合計14個）・/)).toBeVisible();

  const productsTab = page.getByRole("tab", { name: /商品を選ぶ/ });
  const deliveryTab = page.getByRole("tab", { name: /お届け先/ });
  await productsTab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(deliveryTab).toBeFocused();
  await expect(deliveryTab).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(productsTab).toBeFocused();
  await expect(productsTab).toHaveAttribute("aria-selected", "true");

  await page.getByRole("button", { name: "お届け先の入力へ" }).click();
  await expect(deliveryTab).toHaveAttribute("aria-selected", "true");

  await page.getByRole("button", { name: "配送可否と送料を確認" }).click();
  await expect(page.getByLabel("郵便番号")).toBeFocused();

  await page.getByRole("button", { name: "標準：¥850（税込）" }).click();
  await expect(page.getByLabel("郵便番号")).toHaveValue("583-0000");
  await expect(page.getByLabel("都道府県")).toHaveValue("大阪府");
  await expect(page.getByLabel("市区町村")).toHaveValue("藤井寺市");
  await expect(page.getByLabel("番地")).toHaveValue("まぼろし町2-2");
  await expect(page.getByLabel("建物名・部屋番号")).toHaveValue(
    "標準テスト広場",
  );
  await page.getByRole("button", { name: "配送可否と送料を確認" }).click();

  await expect(page.getByRole("tab", { name: /注文確認/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("heading", { name: "ご注文の確認" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "お届け先と日時" }),
  ).not.toBeVisible();
  await expect(page.getByText("￥850（税込）", { exact: true })).toBeVisible();
  await expect(
    page.getByText("￥5,050（税込）", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/見積もり有効期限:/)).toBeVisible();

  await page.getByLabel("お名前").fill(customerName);
  await expect(page.getByLabel("メールアドレス")).toHaveValue(
    "dev-customer@example.test",
  );
  await expect(page.getByLabel("電話番号")).toHaveValue("090-1234-5678");

  const checkoutButton = page.getByRole("button", { name: "決済へ進む" });
  await checkoutButton.evaluate((button) => {
    const checkout = button as HTMLButtonElement;
    checkout.click();
    checkout.click();
  });
  await expect(page).toHaveURL(/\/orders\/ord_[A-Za-z0-9_-]+\/fake-payment/);
  expect(checkoutRequests).toHaveLength(1);
  expect(checkoutRequests[0]).toMatchObject({
    deliveryQuoteId: expect.any(String),
    items: [
      { productId: fixture.productId, quantity: 2 },
      { productId: fixture.secondProductId, quantity: 1 },
    ],
  });
  expect(checkoutRequests[0]).not.toHaveProperty("subtotal");
  expect(checkoutRequests[0]).not.toHaveProperty("total");
  expect(checkoutRequests[0]).not.toHaveProperty("deliveryFee");

  await page.getByRole("button", { name: "テスト決済を完了する" }).click();
  await expect(
    page.getByRole("heading", { name: "ご注文を承りました" }),
  ).toBeVisible();
  await expect(page.getByText("シュークリームA 4個セット × 2")).toBeVisible();
  await expect(page.getByText("シュークリームA 6個セット × 1")).toBeVisible();
  await expect(
    page.getByText("￥5,050（税込）", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "商品一覧へ戻る" }),
  ).toHaveAttribute("href", `/order/${fixture.storeSlug}`);
  await runConfirmationWorker(page);

  await loginAsAdministrator(page);
  await page.getByRole("link", { name: "注文管理" }).click();
  await expect(page.getByRole("heading", { name: "注文管理" })).toBeVisible();
  await expect(page.getByText("自動更新中", { exact: true })).toBeVisible();
  for (const lane of ["注文受付", "発送可能", "発送済み", "配達済み"]) {
    await expect(page.getByRole("region", { name: lane })).toBeVisible();
  }

  const receivedCard = page
    .getByRole("region", { name: "注文受付" })
    .getByRole("article", { name: `${customerName} 様の注文` });
  await expect(receivedCard).toContainText("14個");
  await expect(receivedCard).toContainText("決済済み");
  await expect(receivedCard).toContainText("未着手");
  const detailLink = receivedCard.getByRole("link", { name: "注文詳細" });
  const detailHref = await detailLink.getAttribute("href");
  const orderId = detailHref?.split("/").at(-1);
  expect(orderId).toMatch(/^[0-9a-f-]{36}$/);

  await receivedCard.getByRole("button", { name: "調理を開始" }).click();
  await expect(receivedCard.getByText("調理中", { exact: true })).toBeVisible();

  // Bypass this page's state to simulate an update made from another terminal.
  const externalReady = await page.request.post(
    `/api/admin/stores/${fixture.storeId}/orders/${orderId}/preparation`,
    {
      data: { targetStatus: "ready" },
      headers: {
        "content-type": "application/json",
        "idempotency-key": crypto.randomUUID(),
        origin: appOrigin,
      },
    },
  );
  expect(externalReady.status()).toBe(200);
  const readyCard = page
    .getByRole("region", { name: "発送可能" })
    .getByRole("article", { name: `${customerName} 様の注文` });
  await expect(readyCard).toBeVisible();
  await expect(
    readyCard.getByText("受け渡し待ち", { exact: true }),
  ).toBeVisible();
  await readyCard.getByRole("button", { name: "発送しました" }).click();
  const shippedCard = page
    .getByRole("region", { name: "発送済み" })
    .getByRole("article", { name: `${customerName} 様の注文` });
  await expect(shippedCard).toBeVisible();
  await expect(
    shippedCard.getByText("集荷済み", { exact: true }),
  ).toBeVisible();
  await shippedCard.getByRole("button", { name: "配達完了にする" }).click();
  const deliveredCard = page
    .getByRole("region", { name: "配達済み" })
    .getByRole("article", { name: `${customerName} 様の注文` });
  await expect(deliveredCard).toBeVisible();
  await expect(
    deliveredCard.getByText("配達完了", { exact: true }),
  ).toBeVisible();
  await expect(deliveredCard.getByText("完了", { exact: true })).toBeVisible();
  await deliveredCard.getByRole("link", { name: "注文詳細" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/admin/stores/${fixture.storeId}/orders/[0-9a-f-]{36}$`),
  );

  await expect(
    page.getByRole("heading", { name: `${customerName} 様の注文` }),
  ).toBeVisible();
  await expect(page.getByText("090-1234-5678", { exact: true })).toBeVisible();
  await expect(
    page.getByText("〒583-0000 大阪府藤井寺市まぼろし町2-2 標準テスト広場", {
      exact: true,
    }),
  ).toBeVisible();

  const resendEndpoint = `/api/admin/stores/${fixture.storeId}/orders/${orderId}/confirmation-resend`;
  const resendRequestPromise = page.waitForRequest(
    (request) =>
      request.method() === "POST" && request.url().endsWith(resendEndpoint),
  );
  const resendResponsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith(resendEndpoint),
  );
  await page.getByRole("button", { name: "注文受付メールを再送" }).click();
  const [resendRequest, resendResponse] = await Promise.all([
    resendRequestPromise,
    resendResponsePromise,
  ]);
  expect(resendResponse.status()).toBe(202);
  expect(await resendResponse.json()).toEqual({ data: { created: true } });
  await expect(
    page.getByText("注文受付メールの再送を受け付けました。"),
  ).toBeVisible();
  const resendRequestId = await resendRequest.headerValue("idempotency-key");
  expect(resendRequestId).toMatch(/^[0-9a-f-]{36}$/);

  const resendReplay = await page.request.post(resendEndpoint, {
    data: {},
    headers: {
      "idempotency-key": resendRequestId as string,
      origin: appOrigin,
    },
  });
  expect(resendReplay.status()).toBe(202);
  expect(await resendReplay.json()).toEqual({ data: { created: false } });
  expect(
    readResendEvidence(orderId as string, resendRequestId as string),
  ).toEqual({
    activeCheckoutTokens: 1,
    activeEmailLinks: 1,
    auditActorUserId: fixture.adminUserId,
    auditCount: 1,
    auditMetadata: {},
    jobCount: 1,
    jobHasCustomerEmail: false,
    jobStatus: "pending",
    revokedEmailLinks: 0,
  });

  await runConfirmationWorker(page);
  await expect
    .poll(() =>
      readResendEvidence(orderId as string, resendRequestId as string),
    )
    .toEqual({
      activeCheckoutTokens: 1,
      activeEmailLinks: 1,
      auditActorUserId: fixture.adminUserId,
      auditCount: 1,
      auditMetadata: {},
      jobCount: 1,
      jobHasCustomerEmail: false,
      jobStatus: "completed",
      revokedEmailLinks: 1,
    });

  const replay = await page.request.post(
    `/api/admin/stores/${fixture.storeId}/orders/${orderId}/preparation`,
    {
      data: { targetStatus: "ready" },
      headers: {
        "content-type": "application/json",
        "idempotency-key": crypto.randomUUID(),
        origin: appOrigin,
      },
    },
  );
  expect(replay.status()).toBe(200);
  expect(await replay.json()).toEqual({
    data: { preparationStatus: "ready" },
  });

  await expect
    .poll(() => readPreparationEvidence(orderId as string))
    .toEqual({
      preparationStatus: "ready",
      transitions: expect.arrayContaining([
        {
          action: "order.preparation_changed",
          actor_user_id: fixture.adminUserId,
          metadata: { from: "not_started", to: "preparing" },
          system_actor: null,
        },
        {
          action: "order.preparation_changed",
          actor_user_id: fixture.adminUserId,
          metadata: { from: "preparing", to: "ready" },
          system_actor: null,
        },
      ]),
      transitionCount: 2,
    });
});

test("product dialog applies and removes a quantity with focus return", async ({
  page,
}) => {
  await page.goto(`/order/${fixture.storeSlug}`);
  const product = page.getByRole("button", {
    name: "シュークリームA 10個セットの数量を選ぶ",
  });

  await product.click();
  await expect(
    page.getByRole("button", { name: "1セット増やす" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "カートに反映" }).click();
  await expect(product).toBeFocused();
  await expect(product).toHaveText("1セット選択中");
  await expect(page.getByText(/1セット（合計10個）・/)).toBeVisible();

  await product.click();
  await page.getByRole("button", { name: "1セット減らす" }).click();
  await page.getByRole("button", { name: "カートから削除" }).click();
  await expect(product).toBeFocused();
  await expect(product).toHaveText("セット数を選ぶ");
  await expect(page.getByText(/0セット（合計0個）・/)).toBeVisible();
});

test("development delivery markers produce three visible Fake fees", async ({
  page,
}) => {
  await openDevelopmentDeliveryStep(page);

  for (const scenario of [
    {
      button: "近距離：¥450（税込）",
      fee: "￥450（税込）",
      street: "まぼろし町1-1",
    },
    {
      button: "標準：¥850（税込）",
      fee: "￥850（税込）",
      street: "まぼろし町2-2",
    },
    {
      button: "遠距離：¥1,350（税込）",
      fee: "￥1,350（税込）",
      street: "おとぎ町3-3",
    },
  ]) {
    await page.getByRole("button", { name: scenario.button }).click();
    await expect(page.getByLabel("番地")).toHaveValue(scenario.street);
    await page.getByRole("button", { name: "配送可否と送料を確認" }).click();
    await expect(page.getByText(scenario.fee, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "お届け先を修正" }).click();
  }
});

test("development phone-consultation pattern is rejected before payment", async ({
  page,
}) => {
  await openDevelopmentDeliveryStep(page);
  await page.getByRole("button", { name: "電話相談（31個）" }).click();
  await page.getByRole("tab", { name: /商品を選ぶ/ }).click();
  await expect(page.getByText(/5セット（合計31個）・/)).toBeVisible();
  await expect(
    page.getByText(
      "まとまった数量のご注文ありがとうございます。ご用意する時間や受け渡し方法の確認が必要な場合があるため、お届け日時によってはお電話でご相談を承ります。まずは数量を減らさず、そのままお届け日時をご指定ください。",
      { exact: true },
    ),
  ).toBeVisible();
  const advisoryReveal = page
    .locator(".customer-layout-reveal")
    .filter({ has: page.locator("#customer-large-order-guidance") });
  await expect(advisoryReveal).toHaveAttribute("data-visible", "true");
  await expect(advisoryReveal).not.toHaveCSS("transition-duration", "0s");
  await page.getByRole("tab", { name: /お届け先/ }).click();
  await expect(
    page.getByText(
      "まとまった数量のご注文は、ご用意する時間や受け渡し方法を確認するため、お電話でご相談を承っています。数量はそのままで、店舗までお気軽にお電話ください。",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "電話相談が必要です" }),
  ).toBeDisabled();
  await expect(page).toHaveURL(`/order/${fixture.storeSlug}`);
});

test("administrator reorders products by drag and drop with a persistent mobile fallback", async ({
  page,
}) => {
  await page.setViewportSize({ height: 900, width: 1200 });
  await loginAsAdministrator(page);
  await page.goto(`/admin/stores/${fixture.storeId}/products`);

  const cards = page.locator(".admin-product-card");
  await expect(cards.nth(0).getByRole("heading")).toHaveText(
    "シュークリームA 4個セット",
  );
  await page
    .getByRole("slider", {
      name: "シュークリームA 4個セットをドラッグして並べ替え",
    })
    .dragTo(
      page.getByRole("article").filter({
        has: page.getByRole("heading", {
          exact: true,
          name: "シュークリームA 6個セット",
        }),
      }),
    );
  await expect(page.getByRole("status")).toHaveText("表示順を保存しました。");
  await expect(cards.nth(0).getByRole("heading")).toHaveText(
    "シュークリームA 6個セット",
  );
  await expect(cards.nth(1).getByRole("heading")).toHaveText(
    "シュークリームA 4個セット",
  );

  await page.reload();
  await expect(cards.nth(0).getByRole("heading")).toHaveText(
    "シュークリームA 6個セット",
  );

  await page.setViewportSize({ height: 844, width: 390 });
  await page
    .getByRole("button", { name: "シュークリームA 4個セットを上へ移動" })
    .click();
  await expect(page.getByRole("status")).toHaveText("表示順を保存しました。");
  await page.reload();
  await expect(cards.nth(0).getByRole("heading")).toHaveText(
    "シュークリームA 4個セット",
  );
});

test("administrator uploads, publishes, replaces, and removes a product image", async ({
  page,
}) => {
  await loginAsAdministrator(page);
  await page.goto(`/admin/stores/${fixture.storeId}/products`);
  const productCard = page.getByRole("article").filter({
    has: page.getByRole("heading", {
      exact: true,
      name: "シュークリームA 4個セット",
    }),
  });
  await productCard.getByRole("link", { name: "編集" }).click();
  await expect(page.getByRole("heading", { name: "商品を編集" })).toBeVisible();

  await page.getByLabel("画像ファイル").setInputFiles({
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
    mimeType: "image/png",
    name: "e2e-product.png",
  });
  await expect(
    page.getByRole("img", { name: "商品画像のプレビュー" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page).toHaveURL(`/admin/stores/${fixture.storeId}/products`);

  const savedProductCard = page.getByRole("article").filter({
    has: page.getByRole("heading", {
      exact: true,
      name: "シュークリームA 4個セット",
    }),
  });
  const adminThumbnail = savedProductCard.locator(
    ".admin-product-thumbnail img",
  );
  await expect(adminThumbnail).toBeVisible();
  await expect
    .poll(() =>
      adminThumbnail.evaluate(
        (element) => (element as HTMLImageElement).naturalWidth,
      ),
    )
    .toBe(1);

  const stored = readProductImageEvidence();
  expect(stored.imagePath).toMatch(
    new RegExp(`^${fixture.storeId}/${fixture.productId}/[0-9a-f-]{36}\\.png$`),
  );
  expect(stored.objectCount).toBe(1);

  await page.goto(
    `/admin/stores/${fixture.storeId}/products/${fixture.productId}`,
  );
  await page.getByLabel("画像ファイル").setInputFiles({
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
    mimeType: "image/png",
    name: "e2e-product-replacement.png",
  });
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page).toHaveURL(`/admin/stores/${fixture.storeId}/products`);
  const replaced = readProductImageEvidence();
  expect(replaced.imagePath).not.toBe(stored.imagePath);
  expect(replaced.objectCount).toBe(1);

  await page.goto(`/order/${fixture.storeSlug}`);
  const customerProduct = page.getByRole("article").filter({
    has: page.getByRole("heading", {
      exact: true,
      name: "シュークリームA 4個セット",
    }),
  });
  const image = customerProduct.locator("img");
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
    )
    .toBe(1);

  await page.goto(
    `/admin/stores/${fixture.storeId}/products/${fixture.productId}`,
  );
  await expect(
    page.getByRole("img", { name: "商品画像のプレビュー" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "画像を削除" }).click();
  await expect(
    page.getByRole("img", { name: "商品画像は未設定です" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page).toHaveURL(`/admin/stores/${fixture.storeId}/products`);
  await expect(
    page
      .getByRole("article")
      .filter({
        has: page.getByRole("heading", {
          exact: true,
          name: "シュークリームA 4個セット",
        }),
      })
      .getByRole("img", { name: "画像未設定" }),
  ).toBeVisible();
  expect(readProductImageEvidence()).toEqual({
    imagePath: null,
    objectCount: 0,
  });
});

test("admin authentication and horizontal authorization fail closed", async ({
  page,
}) => {
  const unauthenticated = await page.request.get(
    `/api/admin/stores/${fixture.storeId}/orders`,
  );
  expect(unauthenticated.status()).toBe(401);
  await expect(unauthenticated.json()).resolves.toMatchObject({
    error: { code: "AUTHENTICATION_REQUIRED" },
  });

  await page.goto("/admin");
  await expect(page).toHaveURL("/admin/login");
  const backToHome = page.getByRole("link", {
    name: "注文・配送システムへ戻る",
  });
  await expect(backToHome).toHaveAttribute("href", "/");
  await backToHome.click();
  await expect(page).toHaveURL("/");
  await loginAsAdministrator(page);

  const forbiddenPage = await page.goto(
    `/admin/stores/${fixture.otherStoreId}/orders`,
  );
  expect(forbiddenPage?.status()).toBe(404);

  const forbiddenApi = await page.request.get(
    `/api/admin/stores/${fixture.otherStoreId}/orders`,
  );
  expect(forbiddenApi.status()).toBe(403);
  const forbiddenBody = await forbiddenApi.json();
  expect(forbiddenBody).toMatchObject({
    error: { code: "STORE_ACCESS_DENIED" },
  });
  expect(JSON.stringify(forbiddenBody)).not.toContain(fixture.storeId);
  expect(JSON.stringify(forbiddenBody)).not.toContain(fixture.tenantId);

  await page.goto("/admin");
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(page).toHaveURL("/admin/login");
  const afterLogout = await page.request.get(
    `/api/admin/stores/${fixture.storeId}/orders`,
  );
  expect(afterLogout.status()).toBe(401);
  await page.goto("/admin");
  await expect(page).toHaveURL("/admin/login");
});

test("unknown administrator email stays indistinguishable and creates no user", async ({
  page,
}, testInfo) => {
  const unknownEmail = `unknown-e2e-admin-${testInfo.repeatEachIndex}-${testInfo.retry}@example.invalid`;
  await expect(authUserExists(unknownEmail)).resolves.toBe(false);

  await page.goto("/admin/login");
  await page.getByLabel("メールアドレス").fill(unknownEmail);
  await page.getByRole("button", { name: "ログインリンクを送信" }).click();
  await expect(
    page.getByText(
      "登録済みのメールアドレスにはログインリンクを送信しました。",
    ),
  ).toBeVisible();

  await expect(authUserExists(unknownEmail)).resolves.toBe(false);
  const protectedApi = await page.request.get(
    `/api/admin/stores/${fixture.storeId}/orders`,
  );
  expect(protectedApi.status()).toBe(401);
});

test("administrator login is rate limited at the public boundary", async ({
  page,
}, testInfo) => {
  const responses = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    responses.push(
      await page.request.post("/api/admin/auth/otp", {
        data: {
          email: `rate-limit-${testInfo.repeatEachIndex}-${testInfo.retry}-${attempt}@example.invalid`,
        },
        headers: { origin: appOrigin },
      }),
    );
  }

  expect(responses.slice(0, 5).map((response) => response.status())).toEqual([
    202, 202, 202, 202, 202,
  ]);
  const limited = responses[5];
  expect(limited?.status()).toBe(429);
  expect(Number(limited?.headers()["retry-after"])).toBeGreaterThan(0);
  const limitedBody = await limited?.json();
  expect(limitedBody).toMatchObject({
    error: { code: "RATE_LIMIT_EXCEEDED" },
  });
  expect(JSON.stringify(limitedBody)).not.toContain("rate-limit-");
});

async function loginAsAdministrator(page: Page): Promise<void> {
  await page.goto("/admin/login");
  await expect(page.getByLabel("メールアドレス")).toHaveValue(
    fixture.adminEmail,
  );
  await expect(page.getByText("開発用管理者を入力済みです")).toBeVisible();
  await page.getByLabel("メールアドレス").fill(fixture.adminEmail);
  await page.getByRole("button", { name: "ログインリンクを送信" }).click();
  await expect(
    page.getByText(
      "登録済みのメールアドレスにはログインリンクを送信しました。",
    ),
  ).toBeVisible();
  await page.goto(await latestMagicLink(fixture.adminEmail));
  await expect(page).toHaveURL("/admin");
}

async function openDevelopmentDeliveryStep(page: Page): Promise<void> {
  await page.goto(`/order/${fixture.storeSlug}`);
  await page
    .getByRole("button", {
      name: "シュークリームA 4個セットの数量を選ぶ",
    })
    .click();
  await page.getByRole("button", { name: "1セット増やす" }).click();
  await page.getByRole("button", { name: "カートに反映" }).click();
  await page.getByRole("button", { name: "お届け先の入力へ" }).click();
}

async function authUserExists(email: string): Promise<boolean> {
  const client = localServiceClient();
  for (let page = 1; ; page += 1) {
    const { data, error } = await client.auth.admin.listUsers({
      page,
      perPage: 100,
    });
    if (error !== null) throw error;
    if (data.users.some((user) => user.email === email)) return true;
    if (data.users.length < 100) return false;
  }
}

async function readPreparationEvidence(orderId: string) {
  const result = queryLocalSql(`
select json_build_object(
  'preparationStatus', orders.preparation_status,
  'transitionCount', (
    select count(*)
    from public.audit_logs
    where tenant_id = '${fixture.tenantId}'
      and store_id = '${fixture.storeId}'
      and resource_id = '${orderId}'
      and action = 'order.preparation_changed'
  ),
  'transitions', coalesce((
    select json_agg(json_build_object(
      'action', action,
      'actor_user_id', actor_user_id,
      'system_actor', system_actor,
      'metadata', metadata
    ))
    from public.audit_logs
    where tenant_id = '${fixture.tenantId}'
      and store_id = '${fixture.storeId}'
      and resource_id = '${orderId}'
      and action = 'order.preparation_changed'
  ), '[]'::json)
)::text
from public.orders
where id = '${orderId}' and store_id = '${fixture.storeId}';
`);
  if (!result) throw new Error(`Order evidence for ${orderId} missing`);
  return JSON.parse(result) as unknown;
}

function readResendEvidence(orderId: string, requestId: string) {
  const result = queryLocalSql(`
select json_build_object(
  'jobCount', (
    select count(*) from public.outbox_jobs
    where store_id = '${fixture.storeId}'
      and payload ->> 'orderId' = '${orderId}'
      and payload ->> 'resendRequestId' = '${requestId}'
  ),
  'jobStatus', (
    select status from public.outbox_jobs
    where store_id = '${fixture.storeId}'
      and payload ->> 'orderId' = '${orderId}'
      and payload ->> 'resendRequestId' = '${requestId}'
  ),
  'jobHasCustomerEmail', exists (
    select 1 from public.outbox_jobs
    where store_id = '${fixture.storeId}'
      and payload ->> 'orderId' = '${orderId}'
      and payload::text like '%dev-customer@example.test%'
  ),
  'auditCount', (
    select count(*) from public.audit_logs
    where store_id = '${fixture.storeId}'
      and resource_id = '${orderId}'
      and request_id = '${requestId}'
      and action = 'order.confirmation_resend_requested'
  ),
  'auditActorUserId', (
    select actor_user_id from public.audit_logs
    where store_id = '${fixture.storeId}'
      and resource_id = '${orderId}'
      and request_id = '${requestId}'
      and action = 'order.confirmation_resend_requested'
  ),
  'auditMetadata', (
    select metadata from public.audit_logs
    where store_id = '${fixture.storeId}'
      and resource_id = '${orderId}'
      and request_id = '${requestId}'
      and action = 'order.confirmation_resend_requested'
  ),
  'activeCheckoutTokens', (
    select count(*) from public.order_access_tokens
    where store_id = '${fixture.storeId}' and order_id = '${orderId}'
      and purpose = 'checkout_session' and revoked_at is null
  ),
  'activeEmailLinks', (
    select count(*) from public.order_access_tokens
    where store_id = '${fixture.storeId}' and order_id = '${orderId}'
      and purpose = 'email_link' and revoked_at is null
  ),
  'revokedEmailLinks', (
    select count(*) from public.order_access_tokens
    where store_id = '${fixture.storeId}' and order_id = '${orderId}'
      and purpose = 'email_link' and revoked_at is not null
  )
)::text;
`);
  if (!result) throw new Error(`Resend evidence for ${orderId} missing`);
  return JSON.parse(result) as unknown;
}

function readProductImageEvidence(): {
  imagePath: string | null;
  objectCount: number;
} {
  const result = queryLocalSql(`
select json_build_object(
  'imagePath', image_path,
  'objectCount', (
    select count(*)
    from storage.objects
    where bucket_id = 'product-images'
      and name like '${fixture.storeId}/${fixture.productId}/%'
  )
)::text
from public.products
where id = '${fixture.productId}' and store_id = '${fixture.storeId}';
`);
  if (!result) throw new Error("Product image evidence missing");
  return JSON.parse(result) as {
    imagePath: string | null;
    objectCount: number;
  };
}

async function runConfirmationWorker(page: Page): Promise<void> {
  const response = await page.request.get("/api/cron/order-confirmations", {
    headers: { authorization: `Bearer ${cronSecret}` },
  });
  const body = await response.json();
  const diagnostic = response.ok()
    ? null
    : queryLocalSql(`
select coalesce(jsonb_agg(jsonb_build_object(
  'attempt_count', attempt_count,
  'id', id,
  'job_type', job_type,
  'locked_until', locked_until,
  'max_attempts', max_attempts,
  'payload', payload,
  'store_id', store_id,
  'tenant_id', tenant_id
)), '[]'::jsonb)::text
from public.outbox_jobs
where store_id = '${fixture.storeId}' and status = 'processing';
`);
  expect(response.status(), JSON.stringify({ body, diagnostic })).toBe(200);
  expect(body).toEqual({
    data: {
      claimed: 1,
      completed: 1,
      failed: 0,
      retryScheduled: 0,
      terminalFailures: 0,
    },
  });
}

function resetAdminAuthRateLimit(): void {
  queryLocalSql(
    "delete from app_private.public_rate_limit_buckets where scope = 'admin_auth';",
  );
}

function localServiceClient() {
  const status = readLocalSupabaseStatus();
  return createClient(status.API_URL, status.SECRET_KEY, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}

async function latestMagicLink(recipient: string): Promise<string> {
  const { MAILPIT_URL } = readLocalSupabaseStatus();
  let magicLink: string | null = null;
  await expect
    .poll(
      async () => {
        const listResponse = await fetch(`${MAILPIT_URL}/api/v1/messages`);
        if (!listResponse.ok) return null;
        const list = (await listResponse.json()) as MailpitMessageList;
        const summary = list.messages.find((message) =>
          message.To.some((address) => address.Address === recipient),
        );
        if (!summary) return null;

        const messageResponse = await fetch(
          `${MAILPIT_URL}/api/v1/message/${summary.ID}`,
        );
        if (!messageResponse.ok) return null;
        const message = (await messageResponse.json()) as MailpitMessage;
        magicLink = extractMagicLink(`${message.Text}\n${message.HTML}`);
        return magicLink;
      },
      { message: `Magic Link for ${recipient}`, timeout: 10_000 },
    )
    .not.toBeNull();

  if (magicLink === null)
    throw new Error(`Magic Link for ${recipient} missing`);
  return magicLink;
}

function extractMagicLink(message: string): string | null {
  const link = message.match(
    /https?:\/\/[^\s"'<>]+\/auth\/v1\/verify\?[^\s"'<>]+/,
  )?.[0];
  return link?.replaceAll("&amp;", "&") ?? null;
}

type MailpitMessageList = {
  messages: Array<{
    ID: string;
    To: Array<{ Address: string }>;
  }>;
};

type MailpitMessage = {
  HTML: string;
  Text: string;
};
