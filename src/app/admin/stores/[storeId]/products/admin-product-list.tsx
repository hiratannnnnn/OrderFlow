"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DragEvent, KeyboardEvent } from "react";
import {
  AdminApiError,
  formatAdminTaxIncludedMoney,
  readAdminApiData,
} from "@/app/admin/admin-order-view";
import type {
  AdminProduct,
  AdminProductCatalog,
  ProductAvailabilityStatus,
  ProductPublicationStatus,
} from "@/server/admin-products/admin-product-repository";
import { productImagePublicPath } from "@/server/product-images/product-image";
import { moveAdminProduct } from "./admin-product-order";

export function AdminProductList({ storeId }: { storeId: string }) {
  const [catalog, setCatalog] = useState<AdminProductCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [orderMessage, setOrderMessage] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [draggedProductId, setDraggedProductId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const draggedProductIdRef = useRef<string | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/stores/${storeId}/products`, {
        cache: "no-store",
      });
      setCatalog(await readAdminApiData<AdminProductCatalog>(response));
    } catch (cause) {
      if (cause instanceof AdminApiError && cause.status === 401) {
        window.location.assign("/admin/login");
        return;
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "商品一覧を取得できませんでした。",
      );
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  async function reorder(sourceId: string, targetId: string): Promise<void> {
    if (!catalog || ordering) return;
    const previousProducts = catalog.products;
    const products = moveAdminProduct(previousProducts, sourceId, targetId);
    if (products === previousProducts) return;

    setCatalog({ ...catalog, products });
    setOrderError(null);
    setOrderMessage(null);
    setOrdering(true);
    try {
      const response = await fetch(
        `/api/admin/stores/${storeId}/products/order`,
        {
          body: JSON.stringify({
            productIds: products.map((product) => product.id),
          }),
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          method: "PATCH",
        },
      );
      await readAdminApiData(response);
      setOrderMessage("表示順を保存しました。");
    } catch (cause) {
      setCatalog((current) =>
        current ? { ...current, products: previousProducts } : current,
      );
      if (cause instanceof AdminApiError && cause.status === 401) {
        window.location.assign("/admin/login");
        return;
      }
      setOrderError(
        cause instanceof Error
          ? cause.message
          : "表示順を保存できませんでした。",
      );
    } finally {
      setOrdering(false);
    }
  }

  function finishDrag(): void {
    draggedProductIdRef.current = null;
    setDraggedProductId(null);
    setDropTargetId(null);
  }

  function drop(event: DragEvent<HTMLElement>, targetId: string): void {
    event.preventDefault();
    const sourceId =
      draggedProductIdRef.current || event.dataTransfer.getData("text/plain");
    finishDrag();
    if (sourceId) void reorder(sourceId, targetId);
  }

  if (loading) {
    return <p className="admin-muted">商品を読み込んでいます…</p>;
  }

  if (error) {
    return (
      <div className="admin-alert" role="alert">
        <p>{error}</p>
        <button onClick={() => void loadCatalog()} type="button">
          再読み込み
        </button>
      </div>
    );
  }

  if (!catalog || catalog.products.length === 0) {
    return (
      <div className="admin-empty">
        <h2>商品がまだありません</h2>
        <p>最初の商品を登録して、公開メニューを準備しましょう。</p>
        <Link
          className="admin-primary-link"
          href={`/admin/stores/${storeId}/products/new`}
        >
          商品を追加
        </Link>
      </div>
    );
  }

  return (
    <section aria-label="商品一覧">
      {catalog.taxRules.length === 0 ? (
        <div className="admin-alert" role="alert">
          有効な税率設定がありません。商品価格を保存するには税率設定が必要です。
        </div>
      ) : null}
      <div className="admin-product-order-help">
        <div>
          <strong>表示順を並べ替える</strong>
          <p>つまみをドラッグするか、上下ボタンで移動すると自動保存します。</p>
        </div>
        {ordering ? <span aria-live="polite">保存中…</span> : null}
      </div>
      {orderError ? (
        <div className="admin-alert" role="alert">
          {orderError}
        </div>
      ) : null}
      {orderMessage ? (
        <p className="admin-product-order-message" role="status">
          {orderMessage}
        </p>
      ) : null}
      <div className="admin-product-grid">
        {catalog.products.map((product, index) => (
          <ProductCard
            dragged={draggedProductId === product.id}
            dropTarget={dropTargetId === product.id}
            index={index}
            key={product.id}
            onDragEnd={finishDrag}
            onDragOver={(event) => {
              const sourceId = draggedProductIdRef.current;
              if (!sourceId || sourceId === product.id) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setDropTargetId(product.id);
            }}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", product.id);
              draggedProductIdRef.current = product.id;
              setDraggedProductId(product.id);
            }}
            onDrop={(event) => drop(event, product.id)}
            onMove={(targetIndex) => {
              const target = catalog.products[targetIndex];
              if (target) void reorder(product.id, target.id);
            }}
            ordering={ordering}
            product={product}
            storeId={storeId}
            total={catalog.products.length}
          />
        ))}
      </div>
    </section>
  );
}

function ProductCard({
  dragged,
  dropTarget,
  index,
  onDragEnd,
  onDragOver,
  onDragStart,
  onDrop,
  onMove,
  ordering,
  product,
  storeId,
  total,
}: {
  dragged: boolean;
  dropTarget: boolean;
  index: number;
  onDragEnd(): void;
  onDragOver(event: DragEvent<HTMLElement>): void;
  onDragStart(event: DragEvent<HTMLDivElement>): void;
  onDrop(event: DragEvent<HTMLElement>): void;
  onMove(targetIndex: number): void;
  ordering: boolean;
  product: AdminProduct;
  storeId: string;
  total: number;
}) {
  return (
    <article
      className="admin-product-card"
      data-dragging={dragged}
      data-drop-target={dropTarget}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className="admin-product-order-controls">
        <div
          aria-disabled={ordering}
          aria-label={`${product.name}をドラッグして並べ替え`}
          aria-valuemax={total}
          aria-valuemin={1}
          aria-valuenow={index + 1}
          aria-valuetext={`${index + 1}番目`}
          className="admin-product-drag-handle"
          draggable={!ordering}
          onDragEnd={onDragEnd}
          onDragStart={onDragStart}
          onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
            if (ordering) return;
            if (event.key === "ArrowUp" && index > 0) {
              event.preventDefault();
              onMove(index - 1);
            }
            if (event.key === "ArrowDown" && index < total - 1) {
              event.preventDefault();
              onMove(index + 1);
            }
          }}
          role="slider"
          tabIndex={0}
          title="ドラッグして表示順を変更"
        >
          ⠿
        </div>
        <span>{index + 1}番目</span>
        <div className="admin-product-order-buttons">
          <button
            aria-label={`${product.name}を上へ移動`}
            disabled={ordering || index === 0}
            onClick={() => onMove(index - 1)}
            type="button"
          >
            ↑
          </button>
          <button
            aria-label={`${product.name}を下へ移動`}
            disabled={ordering || index === total - 1}
            onClick={() => onMove(index + 1)}
            type="button"
          >
            ↓
          </button>
        </div>
      </div>
      <div className="admin-product-card-main">
        <div className="admin-product-card-content">
          <div className="admin-product-card-heading">
            <div>
              <h2>{product.name}</h2>
              <small>1セット {product.contentQuantity}個</small>
            </div>
            <Link
              className="admin-row-link"
              href={`/admin/stores/${storeId}/products/${product.id}`}
            >
              編集
            </Link>
          </div>
          <p className="admin-product-description">
            {product.description || "説明は未設定です。"}
          </p>
        </div>
        <div
          aria-label={
            product.imagePath ? `${product.name}の商品画像` : "画像未設定"
          }
          className="admin-product-thumbnail"
          role="img"
        >
          {product.imagePath ? (
            <Image
              alt=""
              fill
              sizes="(max-width: 768px) 6rem, 7rem"
              src={productImagePublicPath(product.imagePath)}
            />
          ) : (
            <span>画像未設定</span>
          )}
        </div>
      </div>
      <div className="admin-product-price">
        {product.currentPrice
          ? formatAdminTaxIncludedMoney(
              product.currentPrice.amount,
              product.currentPrice.currency,
            )
          : "有効な価格なし"}
        {product.currentPrice ? (
          <small>
            税率 {(product.currentPrice.taxRateBasisPoints / 100).toFixed(0)}%
          </small>
        ) : null}
      </div>
      <div className="admin-product-statuses">
        <ProductStatus
          label={publicationLabel(product.publicationStatus)}
          tone={
            product.publicationStatus === "published" ? "success" : "neutral"
          }
        />
        <ProductStatus
          label={availabilityLabel(product.availabilityStatus)}
          tone={
            product.availabilityStatus === "available" ? "success" : "danger"
          }
        />
      </div>
    </article>
  );
}

function ProductStatus({
  label,
  tone,
}: {
  label: string;
  tone: "danger" | "neutral" | "success";
}) {
  return (
    <span className="admin-status" data-tone={tone}>
      {label}
    </span>
  );
}

function publicationLabel(status: ProductPublicationStatus): string {
  return {
    archived: "アーカイブ",
    draft: "下書き",
    published: "公開中",
  }[status];
}

function availabilityLabel(status: ProductAvailabilityStatus): string {
  return {
    available: "販売可能",
    sold_out: "売り切れ",
    suspended: "販売停止",
  }[status];
}
