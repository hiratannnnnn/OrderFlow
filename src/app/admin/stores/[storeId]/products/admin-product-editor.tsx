"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AdminApiError, readAdminApiData } from "@/app/admin/admin-order-view";
import type {
  AdminProduct,
  AdminProductCatalog,
  AdminTaxRule,
  ProductAvailabilityStatus,
  ProductPublicationStatus,
} from "@/server/admin-products/admin-product-repository";
import {
  PRODUCT_IMAGE_ACCEPT,
  PRODUCT_IMAGE_MAX_BYTES,
  productImagePublicPath,
} from "@/server/product-images/product-image";

type ProductForm = {
  amount: string;
  availabilityStatus: ProductAvailabilityStatus;
  contentQuantity: string;
  description: string;
  displayOrder: string;
  name: string;
  publicationStatus: ProductPublicationStatus;
  taxRuleId: string;
};

const emptyForm: ProductForm = {
  amount: "",
  availabilityStatus: "available",
  contentQuantity: "1",
  description: "",
  displayOrder: "0",
  name: "",
  publicationStatus: "draft",
  taxRuleId: "",
};

export function AdminProductEditor({
  productId,
  storeId,
}: {
  productId: string | null;
  storeId: string;
}) {
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [taxRules, setTaxRules] = useState<readonly AdminTaxRule[]>([]);
  const [resolvedProductId, setResolvedProductId] = useState(productId);
  const [currentImagePath, setCurrentImagePath] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const listHref = `/admin/stores/${storeId}/products`;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/stores/${storeId}/products`, {
        cache: "no-store",
      });
      const catalog = await readAdminApiData<AdminProductCatalog>(response);
      setTaxRules(catalog.taxRules);

      if (productId) {
        const product = catalog.products.find(
          (candidate) => candidate.id === productId,
        );
        if (!product) {
          setError("商品が見つかりません。");
          return;
        }
        setForm(toForm(product, catalog.taxRules));
        setCurrentImagePath(product.imagePath);
      } else {
        setForm({
          ...emptyForm,
          taxRuleId: catalog.taxRules[0]?.id ?? "",
        });
      }
    } catch (cause) {
      if (cause instanceof AdminApiError && cause.status === 401) {
        window.location.assign("/admin/login");
        return;
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "商品情報を取得できませんでした。",
      );
    } finally {
      setLoading(false);
    }
  }, [productId, storeId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (imageFile === null) {
      setImagePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    let productDetailsSaved = false;
    try {
      const existingProductId = resolvedProductId;
      const response = await fetch(
        existingProductId
          ? `/api/admin/stores/${storeId}/products/${existingProductId}`
          : `/api/admin/stores/${storeId}/products`,
        {
          method: existingProductId ? "PATCH" : "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            amount: Number(form.amount),
            availabilityStatus: form.availabilityStatus,
            contentQuantity: Number(form.contentQuantity),
            description: form.description,
            displayOrder: Number(form.displayOrder),
            name: form.name,
            publicationStatus: form.publicationStatus,
            taxRuleId: form.taxRuleId,
          }),
        },
      );
      const savedProduct = await readAdminApiData<AdminProduct>(response);
      productDetailsSaved = true;
      if (existingProductId === null) {
        setResolvedProductId(savedProduct.id);
        window.history.replaceState(
          null,
          "",
          `/admin/stores/${storeId}/products/${savedProduct.id}`,
        );
      }

      const imageEndpoint = `/api/admin/stores/${storeId}/products/${savedProduct.id}/image`;
      if (imageFile !== null) {
        const imageData = new FormData();
        imageData.set("image", imageFile);
        const imageResponse = await fetch(imageEndpoint, {
          body: imageData,
          method: "POST",
        });
        await readAdminApiData<{ imagePath: string }>(imageResponse);
      } else if (removeImage && savedProduct.imagePath !== null) {
        const imageResponse = await fetch(imageEndpoint, { method: "DELETE" });
        await readAdminApiData<{ imagePath: null }>(imageResponse);
      }
      window.location.assign(listHref);
    } catch (cause) {
      if (cause instanceof AdminApiError && cause.status === 401) {
        window.location.assign("/admin/login");
        return;
      }
      const message =
        cause instanceof Error ? cause.message : "商品を保存できませんでした。";
      setError(
        productDetailsSaved
          ? `商品情報は保存されましたが、画像を保存できませんでした。${message}`
          : message,
      );
      setSaving(false);
    }
  }

  function selectImage(file: File | null): void {
    setImageError(null);
    if (file === null) {
      setImageFile(null);
      return;
    }
    const extension = file.name.split(".").pop()?.toLowerCase();
    const validExtension = ["jpg", "jpeg", "png", "webp"].includes(
      extension ?? "",
    );
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      !validExtension
    ) {
      setImageError("JPEG、PNG、WebP形式の画像を選択してください。");
      if (imageInputRef.current) imageInputRef.current.value = "";
      return;
    }
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
      setImageError("商品画像は5MB以下にしてください。");
      if (imageInputRef.current) imageInputRef.current.value = "";
      return;
    }
    setImageFile(file);
    setRemoveImage(false);
  }

  function clearImage(): void {
    setImageFile(null);
    setCurrentImagePath(null);
    setRemoveImage(true);
    setImageError(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
  }

  if (loading) {
    return <p className="admin-muted">商品情報を読み込んでいます…</p>;
  }

  return (
    <>
      <Link className="admin-back-link" href={listHref}>
        ← 商品一覧へ
      </Link>
      <header className="admin-page-header">
        <div>
          <p className="admin-eyebrow">PRODUCT EDITOR</p>
          <h1>{resolvedProductId ? "商品を編集" : "商品を追加"}</h1>
          <p className="admin-muted">
            公開メニューに反映する内容と現在価格を設定します。
          </p>
        </div>
      </header>

      {error ? (
        <div className="admin-alert" role="alert">
          {error}
        </div>
      ) : null}

      <form className="admin-product-form" onSubmit={save}>
        <section className="admin-card">
          <h2>基本情報</h2>
          <label>
            商品名
            <input
              maxLength={200}
              onChange={(event) =>
                setForm((current) => ({ ...current, name: event.target.value }))
              }
              required
              value={form.name}
            />
          </label>
          <label>
            説明
            <textarea
              maxLength={5000}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              rows={6}
              value={form.description}
            />
          </label>
          <label>
            表示順
            <input
              max={1_000_000}
              min={0}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  displayOrder: event.target.value,
                }))
              }
              required
              type="number"
              value={form.displayOrder}
            />
          </label>
          <label>
            1セットの内容個数
            <input
              max={10_000}
              min={1}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  contentQuantity: event.target.value,
                }))
              }
              required
              type="number"
              value={form.contentQuantity}
            />
          </label>
          <p className="admin-form-note">
            受注上限の30個・80個は、この個数を基準に判定します。
          </p>
        </section>

        <section className="admin-card">
          <h2>商品画像</h2>
          <div className="admin-product-image-editor">
            <div
              aria-label={
                imagePreviewUrl || currentImagePath
                  ? "商品画像のプレビュー"
                  : "商品画像は未設定です"
              }
              className="admin-product-image-preview"
              role="img"
              style={
                imagePreviewUrl || currentImagePath
                  ? {
                      backgroundImage: `url("${
                        imagePreviewUrl ??
                        productImagePublicPath(currentImagePath ?? "")
                      }")`,
                    }
                  : undefined
              }
            >
              {!imagePreviewUrl && !currentImagePath ? (
                <span>画像未設定</span>
              ) : null}
            </div>
            <div className="admin-product-image-controls">
              <label>
                画像ファイル
                <input
                  accept={PRODUCT_IMAGE_ACCEPT}
                  onChange={(event) =>
                    selectImage(event.target.files?.[0] ?? null)
                  }
                  ref={imageInputRef}
                  type="file"
                />
              </label>
              <p className="admin-form-note">
                JPEG・PNG・WebP、5MB以下。縦横比は公開画面で自動調整されます。
              </p>
              {imageError ? (
                <p className="admin-field-error" role="alert">
                  {imageError}
                </p>
              ) : null}
              {imagePreviewUrl || currentImagePath ? (
                <button
                  className="admin-image-remove"
                  disabled={saving}
                  onClick={clearImage}
                  type="button"
                >
                  画像を削除
                </button>
              ) : null}
            </div>
          </div>
        </section>

        <section className="admin-card">
          <h2>価格・税率</h2>
          <label>
            税込価格（円）
            <input
              max={100_000_000}
              min={0}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  amount: event.target.value,
                }))
              }
              required
              type="number"
              value={form.amount}
            />
          </label>
          <label>
            税率
            <select
              disabled={taxRules.length === 0}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  taxRuleId: event.target.value,
                }))
              }
              required
              value={form.taxRuleId}
            >
              {taxRules.length === 0 ? (
                <option value="">有効な税率がありません</option>
              ) : null}
              {taxRules.map((taxRule) => (
                <option key={taxRule.id} value={taxRule.id}>
                  {taxRule.code}（{taxRule.rateBasisPoints / 100}%）
                </option>
              ))}
            </select>
          </label>
          <p className="admin-form-note">
            価格変更は履歴を残し、保存時点から新しい価格を有効にします。
          </p>
        </section>

        <section className="admin-card">
          <h2>公開・販売設定</h2>
          <label>
            公開状態
            <select
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  publicationStatus: event.target
                    .value as ProductPublicationStatus,
                }))
              }
              value={form.publicationStatus}
            >
              <option value="draft">下書き</option>
              <option value="published">公開</option>
              <option value="archived">アーカイブ</option>
            </select>
          </label>
          <label>
            販売状態
            <select
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  availabilityStatus: event.target
                    .value as ProductAvailabilityStatus,
                }))
              }
              value={form.availabilityStatus}
            >
              <option value="available">販売可能</option>
              <option value="sold_out">売り切れ</option>
              <option value="suspended">販売停止</option>
            </select>
          </label>
        </section>

        <div className="admin-form-actions">
          <Link className="admin-secondary-link" href={listHref}>
            キャンセル
          </Link>
          <button disabled={saving || taxRules.length === 0} type="submit">
            {saving ? "保存中…" : "保存する"}
          </button>
        </div>
      </form>
    </>
  );
}

function toForm(
  product: AdminProduct,
  taxRules: readonly AdminTaxRule[],
): ProductForm {
  return {
    amount: product.currentPrice?.amount.toString() ?? "",
    availabilityStatus: product.availabilityStatus,
    contentQuantity: product.contentQuantity.toString(),
    description: product.description,
    displayOrder: product.displayOrder.toString(),
    name: product.name,
    publicationStatus: product.publicationStatus,
    taxRuleId: product.currentPrice?.taxRuleId ?? taxRules[0]?.id ?? "",
  };
}
