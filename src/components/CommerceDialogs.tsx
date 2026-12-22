"use client";

import Image from "next/image";
import { useEffect, useRef, type RefObject } from "react";
import { ArrowRight, Check, CircleCheck, ShieldCheck, ShoppingBag, X } from "lucide-react";
import { StoreDialog } from "@/components/StoreDialog";
import type { OrderQuote, OrderReceipt, Product, QuoteChangedDetails, QuoteChangedLine } from "@/lib/commerce-api";
import { useContent } from "@/lib/content-context";
import { dataString, dataStringAt, dataStringFrom } from "@/lib/content-schema";
import { cartLimit, formatMoney } from "@/lib/commerce-utils";

interface ProductDialogProps {
  product: Product | null;
  onClose: () => void;
  quantity?: number;
  onAdd: (product: Product) => void;
}

interface CheckoutDialogProps {
  open: boolean;
  quote: OrderQuote | null;
  quoteReview?: QuoteChangedDetails | null;
  error: string;
  canRefreshPrices?: boolean;
  quoteRefreshing?: boolean;
  pending: boolean;
  outcome?: "unknown" | "pending" | "failed" | null;
  onClose: () => void;
  onPlaceOrder: () => void;
  onAcceptUpdatedPrice?: () => void;
  onRefreshPrices?: () => void;
}

interface ReceiptDialogProps {
  open: boolean;
  receipt: OrderReceipt | null;
  loading: boolean;
  error: string;
  onClose: () => void;
}

export function ProductDialog({ quantity = 0, product, onClose, onAdd }: ProductDialogProps) {
  const { model, t } = useContent();
  const currency = dataString(model, "currency.code");
  return (
    <StoreDialog open={Boolean(product)} labelledBy="quick-view-title" className="quick-view-dialog" onClose={onClose}>
      {product && (
        <div className="quick-view-layout">
          <div className="quick-view-image">
            <Image
              src={product.imageUrl}
              alt={dataStringAt(model, "products", product.slug, "imageAlt")}
              fill
              sizes="(max-width: 700px) 100vw, 48vw"
            />
          </div>
          <div className="quick-view-copy">
            <button
              className="dialog-close"
              type="button"
              onClick={onClose}
              autoFocus
              aria-label={t("dialog.closeProduct")}
            >
              <X size={19} aria-hidden="true" />
            </button>
            <p className="eyebrow">{dataStringFrom(model, "categoryNames", product.category)}</p>
            <h2 id="quick-view-title">{dataStringAt(model, "products", product.slug, "name")}</h2>
            <p className="quick-view-subtitle">{dataStringAt(model, "products", product.slug, "subtitle")}</p>
            <p className="quick-view-description">{dataStringAt(model, "products", product.slug, "description")}</p>
            <div className="quick-view-price">
              <strong>{formatMoney(product.priceMinor, currency, model.locale)}</strong>
              <span>
                {!product.stockQuantity
                  ? t("cart.unavailable")
                  : quantity >= cartLimit(product.stockQuantity)
                    ? t("cart.limit", { count: quantity })
                    : product.stockQuantity <= 5
                      ? t("dialog.quickFewLeft")
                      : t("dialog.quickAvailable")}
              </span>
            </div>
            <button
              type="button"
              className="solid-button quick-add-button"
              onClick={() => onAdd(product)}
              disabled={quantity >= cartLimit(product.stockQuantity)}
            >
              <ShoppingBag size={17} aria-hidden="true" /> {t("dialog.addToBag")}
            </button>
            <p className="small-demo-copy">{t("dialog.fictionalItem")}</p>
          </div>
        </div>
      )}
    </StoreDialog>
  );
}

export function CheckoutDialog({
  open,
  quote,
  quoteReview = null,
  error,
  canRefreshPrices = false,
  quoteRefreshing = false,
  pending,
  outcome,
  onClose,
  onPlaceOrder,
  onAcceptUpdatedPrice,
  onRefreshPrices,
}: CheckoutDialogProps) {
  const { t } = useContent();
  const actionRef = useRef<HTMLButtonElement>(null);
  const refreshRef = useRef<HTMLButtonElement>(null);
  const changedLineRef = useRef<HTMLDivElement>(null);
  const displayQuote = quoteReview ? quoteReview.refreshedQuote : quote;

  useEffect(() => {
    if (!open || pending) return;
    if (quoteReview) changedLineRef.current?.focus();
    else if (outcome === "failed") refreshRef.current?.focus();
    else if (outcome) actionRef.current?.focus();
  }, [open, outcome, pending, quoteReview]);

  const checkingOrder = outcome === "unknown" || outcome === "pending";
  const announcement = quoteReview
    ? t("checkout.priceChangedAnnouncement")
    : outcome
      ? t(`checkout.outcome.${outcome}`)
      : pending
        ? t("checkout.pending")
        : "";

  return (
    <StoreDialog open={open} labelledBy="checkout-title" className="checkout-dialog" onClose={onClose}>
      <div className="dialog-content">
        <button className="dialog-close" type="button" onClick={onClose} autoFocus aria-label={t("checkout.close")}>
          <X size={19} aria-hidden="true" />
        </button>
        <p className="eyebrow">{t("checkout.eyebrow")}</p>
        <h2 id="checkout-title">{t("checkout.title")}</h2>
        <p className="dialog-lede">{t("checkout.description")}</p>
        {quoteReview && (
          <div className="quote-change-banner">
            <h3>{t("checkout.reviewUpdatedPrice")}</h3>
          </div>
        )}
        {displayQuote && (
          <CheckoutSummary
            quote={displayQuote}
            changedLines={quoteReview ? quoteReview.changedLines : []}
            changedLineRef={changedLineRef}
          />
        )}
        <div className="simulated-payment" aria-label={t("checkout.paymentMethod")}>
          <span className="simulation-check">
            <Check size={14} aria-hidden="true" />
          </span>
          <span>
            <strong>{t("checkout.sandboxPayment")}</strong>
            <small>{t("checkout.sandboxDescription")}</small>
          </span>
          <span className="simulation-label">{t("checkout.simulatedTag")}</span>
        </div>
        <p role="status" aria-live="polite" className={announcement ? "quote-status" : "sr-only"}>
          {announcement}
        </p>
        {error && (
          <p className="checkout-error" role="alert">
            {error}
          </p>
        )}
        {canRefreshPrices && !quoteReview && (
          <button
            type="button"
            className="refresh-prices-button"
            ref={refreshRef}
            onClick={onRefreshPrices}
            disabled={quoteRefreshing}
          >
            {t("checkout.refreshPrices")}
          </button>
        )}
        {quoteReview ? (
          <button
            type="button"
            className="solid-button place-order-button"
            onClick={() => {
              onAcceptUpdatedPrice?.();
              requestAnimationFrame(() => actionRef.current?.focus());
            }}
          >
            {t("checkout.acceptUpdatedPrice")}
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        ) : (
          outcome !== "failed" && (
            <button
              type="button"
              className="solid-button place-order-button"
              ref={actionRef}
              onClick={onPlaceOrder}
              disabled={!quote || pending}
            >
              {pending
                ? t("checkout.pending")
                : checkingOrder
                  ? t("checkout.checkOrderStatus")
                  : t("checkout.placeOrder")}
              {!pending && <ArrowRight size={17} aria-hidden="true" />}
            </button>
          )
        )}
        <p className="small-demo-copy">
          <ShieldCheck size={14} aria-hidden="true" /> {t("checkout.safety")}
        </p>
      </div>
    </StoreDialog>
  );
}

function CheckoutSummary({
  quote,
  changedLines,
  changedLineRef,
}: {
  quote: OrderQuote;
  changedLines: QuoteChangedLine[];
  changedLineRef: RefObject<HTMLDivElement | null>;
}) {
  const { model, t } = useContent();
  const changedByProductId = new Map(changedLines.map((line) => [line.productId, line]));
  const firstChangedId = changedLines[0]?.productId ?? null;

  return (
    <div className="checkout-summary">
      {quote.lines.map((line) => {
        const change = changedByProductId.get(line.productId);
        const isFirstChanged = change !== undefined && line.productId === firstChangedId;
        return (
          <div
            className="checkout-summary-item"
            key={line.productId}
            data-changed={change ? "true" : undefined}
            tabIndex={isFirstChanged ? -1 : undefined}
            ref={isFirstChanged ? changedLineRef : undefined}
          >
            <span>
              {line.quantity} × {dataStringAt(model, "products", line.slug, "name")}
              {change && (
                <del className="price-was">
                  {" "}
                  {t("checkout.priceUpdatedFrom", {
                    previous: formatMoney(change.previousUnitPriceMinor, quote.currency, model.locale),
                  })}
                </del>
              )}
            </span>
            <strong>{formatMoney(line.totalMinor, quote.currency, model.locale)}</strong>
          </div>
        );
      })}
      <div>
        <span>{t("checkout.receiptSubtotal")}</span>
        <strong>{formatMoney(quote.subtotalMinor, quote.currency, model.locale)}</strong>
      </div>
      {quote.discountMinor > 0 && (
        <div>
          <span>{t("checkout.receiptDiscount")}</span>
          <strong>−{formatMoney(quote.discountMinor, quote.currency, model.locale)}</strong>
        </div>
      )}
      <div>
        <span>{t("checkout.receiptShipping")}</span>
        <strong>
          {quote.shippingMinor === 0
            ? t("cart.complimentary")
            : formatMoney(quote.shippingMinor, quote.currency, model.locale)}
        </strong>
      </div>
      <div>
        <span>{t("checkout.receiptTax")}</span>
        <strong>{formatMoney(quote.taxMinor, quote.currency, model.locale)}</strong>
      </div>
      <div className="checkout-summary-total">
        <span>{t("checkout.receiptTotal")}</span>
        <strong>{formatMoney(quote.totalMinor, quote.currency, model.locale)}</strong>
      </div>
    </div>
  );
}

export function ReceiptDialog({ open, receipt, loading, error, onClose }: ReceiptDialogProps) {
  const { model, t } = useContent();
  return (
    <StoreDialog open={open} labelledBy="receipt-title" className="receipt-dialog" onClose={onClose}>
      {receipt && (
        <div className="receipt-content">
          <button className="dialog-close" type="button" onClick={onClose} autoFocus aria-label={t("receipt.close")}>
            <X size={19} aria-hidden="true" />
          </button>
          <span className="receipt-icon">
            <CircleCheck size={28} aria-hidden="true" />
          </span>
          <p className="eyebrow">{t("receipt.eyebrow")}</p>
          <h2 id="receipt-title">{t("receipt.title")}</h2>
          <p className="dialog-lede">{t("receipt.description")}</p>
          <div className="receipt-reference">
            <span>{t("receipt.reference")}</span>
            <strong>{receipt.orderId.slice(0, 8).toUpperCase()}</strong>
            <span className="receipt-status">
              <Check size={13} aria-hidden="true" /> {t(`status.${receipt.status}`)}
            </span>
          </div>
          <div className="receipt-items">
            {receipt.items.map((item) => (
              <div key={item.productId}>
                <span>
                  {item.quantity} ×{" "}
                  {dataStringAt(model, "products", dataStringFrom(model, "productSlugsById", item.productId), "name")}
                </span>
                <strong>{formatMoney(item.totalMinor, receipt.currency, model.locale)}</strong>
              </div>
            ))}
            <div className="receipt-total">
              <span>{t("receipt.orderTotal")}</span>
              <strong>{formatMoney(receipt.totalMinor, receipt.currency, model.locale)}</strong>
            </div>
          </div>
          {loading && (
            <p className="quote-status" role="status">
              {t("receipt.loading")}
            </p>
          )}
          {error && (
            <p className="checkout-error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="outline-button receipt-close-button" onClick={onClose}>
            {t("receipt.backToShop")}
          </button>
          <p className="small-demo-copy">{t("receipt.synthetic")}</p>
        </div>
      )}
    </StoreDialog>
  );
}
