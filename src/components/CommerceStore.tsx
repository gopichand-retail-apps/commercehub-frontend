"use client";

import { useCallback, useDeferredValue, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { z } from "zod";
import { CartPanel, type CartLine } from "@/components/CartPanel";
import { CatalogSection, type CatalogState } from "@/components/CatalogSection";
import { CheckoutDialog, ProductDialog, ReceiptDialog } from "@/components/CommerceDialogs";
import { MerchantOffersPanel } from "@/components/MerchantOffersPanel";
import { SyntheticIdentityPanel } from "@/components/SyntheticIdentityPanel";
import {
  DemoPolicy,
  DemoRibbon,
  HeroBand,
  ShippingRibbon,
  SiteHeader,
  StoreApproach,
  StoreFooter,
} from "@/components/StoreSections";
import { useSyntheticIdentity } from "@/hooks/useSyntheticIdentity";
import {
  CommerceApiError,
  cartItemRequestSchema,
  commerceApi,
  quoteChangedDetailsSchema,
  type CartItemRequest,
  type OrderReceipt,
  type OrderRequest,
  type OrderQuote,
  type Product,
  type QuoteChangedDetails,
} from "@/lib/commerce-api";
import {
  getEmptyCartSnapshot,
  getSavedCartSnapshot,
  parseSavedCart,
  subscribeToCart,
  writeSavedCart,
} from "@/lib/commerce-utils";
import { useContent } from "@/lib/content-context";
import {
  dataString,
  dataStringArray,
  dataStringAt,
  dataStringFrom,
  errorMessage as resolveErrorMessage,
} from "@/lib/content-schema";

type QuoteState = "idle" | "loading" | "ready" | "error";
type CheckoutAttempt = {
  fingerprint: string;
  idempotencyKey: string;
  body: OrderRequest;
  quote: OrderQuote;
  sessionToken: string;
  cartSnapshot: string;
};
type CheckoutOutcome = "unknown" | "pending" | "failed";
type QuoteReviewState = {
  fingerprint: string;
  details: QuoteChangedDetails;
};
type OrderAccess = { sessionToken: string };
type QuoteResult =
  { fingerprint: string; state: "ready"; quote: OrderQuote } | { fingerprint: string; state: "error"; message: string };

const REFRESHABLE_QUOTE_ERROR_CODES = new Set([
  "QUOTE_EXPIRED",
  "QUOTE_ALREADY_USED",
  "QUOTE_NOT_FOUND",
  "QUOTE_MISMATCH",
]);

export function CommerceStore() {
  const { model, t } = useContent();
  const identity = useSyntheticIdentity(model);
  const [products, setProducts] = useState<Product[]>([]);
  const [catalogState, setCatalogState] = useState<CatalogState>("loading");
  const [catalogError, setCatalogError] = useState("");
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("ALL");
  const [sortOrder, setSortOrder] = useState("featured");
  const [quoteResult, setQuoteResult] = useState<QuoteResult | null>(null);
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const [promoDraft, setPromoDraft] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutPending, setCheckoutPending] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [checkoutErrorCode, setCheckoutErrorCode] = useState("");
  const [checkoutAttempt, setCheckoutAttempt] = useState<CheckoutAttempt | null>(null);
  const [checkoutOutcome, setCheckoutOutcome] = useState<CheckoutOutcome | null>(null);
  const inFlightCheckout = useRef<CheckoutAttempt | null>(null);
  const [quoteReview, setQuoteReview] = useState<QuoteReviewState | null>(null);
  const [quoteNonce, setQuoteNonce] = useState(0);
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [latestOrderAccess, setLatestOrderAccess] = useState<OrderAccess | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState("");
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const cartSnapshot = useSyncExternalStore(subscribeToCart, getSavedCartSnapshot, getEmptyCartSnapshot);
  const cart = parseSavedCart(cartSnapshot);
  const checkoutRoleCode = dataString(model, "identity.checkoutRoleCode");
  const canCheckout =
    identity.status === "ready" && identity.selectedRoleCode === checkoutRoleCode && Boolean(identity.session);
  const orderAccessMatchesCurrentSession =
    !latestOrderAccess?.sessionToken || latestOrderAccess.sessionToken === identity.session?.token;
  const currentReceipt = orderAccessMatchesCurrentSession ? receipt : null;
  const currentOrderAccess = orderAccessMatchesCurrentSession ? latestOrderAccess : null;
  const hasLatestOrder = Boolean(currentReceipt && currentOrderAccess?.sessionToken);
  const identityError = identity.error ? resolveErrorMessage(model, t, identity.error) : "";

  const loadProducts = useCallback(
    (signal?: AbortSignal) => {
      commerceApi
        .products(signal)
        .then(({ products: loadedProducts }) => {
          setProducts(loadedProducts);
          setCatalogState("ready");
        })
        .catch((error: unknown) => {
          if (signal?.aborted) return;
          setCatalogError(resolveErrorMessage(model, t, error));
          setCatalogState("error");
        });
    },
    [model, t],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadProducts(controller.signal);
    return () => controller.abort();
  }, [loadProducts]);

  const cartLines: CartLine[] = Object.entries(cart).flatMap(([productId, quantity]) => {
    const product = products.find((candidate) => candidate.id === productId);
    return product ? [{ product, quantity }] : [];
  });
  const cartRequestItems: CartItemRequest[] = cartLines.map(({ product, quantity }) => ({
    productId: product.id,
    quantity,
  }));
  const sessionToken = identity.session?.token ?? null;
  const activeAttempt = checkoutAttempt?.sessionToken === sessionToken ? checkoutAttempt : null;
  const activeOutcome = activeAttempt ? checkoutOutcome : null;
  const checkingOrder = activeOutcome === "unknown" || activeOutcome === "pending";
  const cartRequestJson = JSON.stringify(cartRequestItems);
  const quoteFetchKey = `${cartRequestJson}|${promoCode ?? ""}|${sessionToken ?? ""}|${quoteNonce}`;
  const activeQuoteResult = quoteResult?.fingerprint === quoteFetchKey ? quoteResult : null;
  const quoteState: QuoteState = cartRequestItems.length === 0 ? "idle" : (activeQuoteResult?.state ?? "loading");
  const quote = activeQuoteResult?.state === "ready" ? activeQuoteResult.quote : null;
  const quoteError = activeQuoteResult?.state === "error" ? activeQuoteResult.message : "";
  const checkoutFingerprint = `${quoteFetchKey}|${quote?.quoteId ?? ""}`;
  const activeQuoteReview = quoteReview?.fingerprint === checkoutFingerprint ? quoteReview.details : null;
  const categoryIds = dataStringArray(model, "categoryOrder");
  const categoryOptions = [
    { id: "ALL", label: t("catalog.allGoods") },
    ...categoryIds.map((id) => ({ id, label: dataStringFrom(model, "categoryNames", id) })),
  ];
  const visibleProducts = products
    .filter((product) => {
      const localizedValues = [
        dataStringAt(model, "products", product.slug, "name"),
        dataStringAt(model, "products", product.slug, "subtitle"),
        dataStringAt(model, "products", product.slug, "description"),
        dataStringFrom(model, "categoryNames", product.category),
      ];
      const matchesText = localizedValues.some((value) => value.toLowerCase().includes(deferredQuery));
      const matchesCategory = activeCategory === "ALL" || product.category === activeCategory;
      return matchesText && matchesCategory;
    })
    .sort((left, right) => {
      if (sortOrder === "price-low") return left.priceMinor - right.priceMinor;
      if (sortOrder === "price-high") return right.priceMinor - left.priceMinor;
      if (left.featured !== right.featured) return Number(right.featured) - Number(left.featured);
      return dataStringAt(model, "products", left.slug, "name").localeCompare(
        dataStringAt(model, "products", right.slug, "name"),
      );
    });
  const itemCount = cartLines.reduce((total, line) => total + line.quantity, 0);

  useEffect(() => {
    if (cartRequestJson === "[]") return;
    const controller = new AbortController();
    const payload: unknown = JSON.parse(cartRequestJson);
    const parsedItems = z.array(cartItemRequestSchema).safeParse(payload);
    if (!parsedItems.success) return () => controller.abort();

    const requestBody: OrderRequest = {
      items: parsedItems.data,
      ...(promoCode ? { promoCode } : {}),
    };
    commerceApi
      .quote(requestBody, controller.signal, sessionToken)
      .then(({ quote: serverQuote }) => {
        if (controller.signal.aborted) return;
        setQuoteResult({ fingerprint: quoteFetchKey, state: "ready", quote: serverQuote });
        setCheckoutError("");
        setCheckoutErrorCode("");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setQuoteResult({
          fingerprint: quoteFetchKey,
          state: "error",
          message: resolveErrorMessage(model, t, error),
        });
      });
    return () => controller.abort();
  }, [cartRequestJson, model, promoCode, quoteFetchKey, sessionToken, t]);

  function addToCart(product: Product) {
    if (product.stockQuantity < 1) return;
    writeSavedCart({
      ...cart,
      [product.id]: Math.min((cart[product.id] ?? 0) + 1, product.stockQuantity),
    });
  }

  function clearCheckoutFeedback() {
    setCheckoutError("");
    setCheckoutErrorCode("");
    setQuoteReview(null);
  }

  function changeQuantity(productId: string, quantity: number) {
    const product = products.find((candidate) => candidate.id === productId);
    const nextCart = { ...cart };
    if (!product || quantity <= 0) {
      delete nextCart[productId];
    } else {
      nextCart[productId] = Math.min(quantity, product.stockQuantity);
    }
    writeSavedCart(nextCart);
    clearCheckoutFeedback();
  }

  function applyPromo() {
    const normalized = promoDraft.trim().toUpperCase();
    if (!normalized) return;
    setPromoDraft(normalized);
    setPromoCode(normalized);
    clearCheckoutFeedback();
  }

  function clearPromo() {
    setPromoCode(null);
    setPromoDraft("");
    clearCheckoutFeedback();
  }

  function handleSessionExpired() {
    identity.expireSession();
    clearCheckoutAttempt();
    setLatestOrderAccess(null);
    setReceipt(null);
    setReceiptOpen(false);
    setReceiptError("");
  }

  function acceptUpdatedPrice() {
    if (!activeQuoteReview) return;
    setQuoteResult({ fingerprint: quoteFetchKey, state: "ready", quote: activeQuoteReview.refreshedQuote });
    clearCheckoutAttempt();
    clearCheckoutFeedback();
  }

  function refreshPrices() {
    clearCheckoutAttempt();
    clearCheckoutFeedback();
    setQuoteNonce((current) => current + 1);
  }

  function clearCheckoutAttempt() {
    inFlightCheckout.current = null;
    setCheckoutAttempt(null);
    setCheckoutOutcome(null);
    setCheckoutPending(false);
  }

  async function placeOrder() {
    if (inFlightCheckout.current || !canCheckout) return;
    if (!sessionToken) {
      setCheckoutError(t("errors.requestFailed"));
      return;
    }
    if (!checkingOrder && (!quote || quoteState !== "ready" || !cartRequestItems.length)) return;
    const reusable = activeAttempt && (checkingOrder || activeAttempt.fingerprint === checkoutFingerprint);
    const attempt =
      (reusable && activeAttempt) ||
      (quote && {
        fingerprint: checkoutFingerprint,
        idempotencyKey: crypto.randomUUID(),
        sessionToken,
        cartSnapshot,
        quote,
        body: {
          items: cartRequestItems,
          ...(promoCode ? { promoCode } : {}),
          ...(quote.quoteId ? { quoteId: quote.quoteId } : {}),
        },
      });
    if (!attempt) return;
    inFlightCheckout.current = attempt;
    setCheckoutAttempt(attempt);
    setCheckoutPending(true);
    clearCheckoutFeedback();

    try {
      const result = await commerceApi.createOrder(attempt.body, attempt.idempotencyKey, null, attempt.sessionToken);
      if (inFlightCheckout.current !== attempt) return;
      if (result.order.status !== "CONFIRMED") {
        setCheckoutOutcome(result.order.status === "PENDING_HOLD" ? "pending" : "failed");
        return;
      }
      setReceipt(result.order);
      setLatestOrderAccess({ sessionToken: attempt.sessionToken });
      if (getSavedCartSnapshot() === attempt.cartSnapshot) {
        writeSavedCart({});
        setPromoCode(null);
        setPromoDraft("");
      }
      clearCheckoutAttempt();
      setCheckoutOpen(false);
      setReceiptError("");
      setReceiptOpen(true);
    } catch (error) {
      if (inFlightCheckout.current !== attempt) return;
      setCheckoutOutcome(null);
      if (isSessionExpired(error)) {
        handleSessionExpired();
        setCheckoutOpen(false);
        clearCheckoutFeedback();
      } else if (!(error instanceof CommerceApiError) || error.status >= 500) {
        setCheckoutOutcome("unknown");
      } else if (error.code === "QUOTE_CHANGED") {
        const parsedDetails = quoteChangedDetailsSchema.safeParse(error.details);
        if (parsedDetails.success) {
          setQuoteReview({ fingerprint: checkoutFingerprint, details: parsedDetails.data });
        } else {
          clearCheckoutAttempt();
          setCheckoutErrorCode(error.code);
          setCheckoutError(resolveErrorMessage(model, t, error));
        }
      } else {
        setCheckoutErrorCode(error.code);
        if (REFRESHABLE_QUOTE_ERROR_CODES.has(error.code)) {
          clearCheckoutAttempt();
        }
        setCheckoutError(resolveErrorMessage(model, t, error));
      }
    } finally {
      if (inFlightCheckout.current === attempt) {
        inFlightCheckout.current = null;
        setCheckoutPending(false);
      }
    }
  }

  async function refreshLatestOrder() {
    if (!currentReceipt || !currentOrderAccess) return;
    setReceiptOpen(true);
    setReceiptLoading(true);
    setReceiptError("");
    try {
      const result = await commerceApi.order(currentReceipt.orderId, null, currentOrderAccess.sessionToken);
      setReceipt(result.order);
    } catch (error) {
      if (isSessionExpired(error)) {
        handleSessionExpired();
      } else {
        setReceiptError(resolveErrorMessage(model, t, error));
      }
    } finally {
      setReceiptLoading(false);
    }
  }

  function changeIdentityRole(role: string) {
    setCheckoutError("");
    setReceiptError("");
    if (role !== identity.selectedRoleCode) {
      clearCheckoutAttempt();
      setLatestOrderAccess(null);
      setReceipt(null);
      setReceiptOpen(false);
    }
    void identity.selectRole(role);
  }

  return (
    <main className="store-page" data-mode={identity.isMock ? "mock" : "live"}>
      <DemoRibbon />
      <SyntheticIdentityPanel
        mode={identity.mode}
        roleCodes={identity.roleCodes}
        selectedRoleCode={identity.selectedRoleCode}
        checkoutRoleCode={checkoutRoleCode}
        status={identity.status}
        error={identityError}
        revocationWarning={identity.revocationWarning}
        onSelectRole={changeIdentityRole}
      />
      {identity.status === "ready" && identity.selectedRoleCode === "MERCHANT" && identity.session && (
        <MerchantOffersPanel
          session={identity.session}
          products={products}
          onSessionExpired={handleSessionExpired}
          onCatalogUpdated={() => loadProducts()}
        />
      )}
      <SiteHeader
        itemCount={itemCount}
        hasLatestOrder={hasLatestOrder}
        onOpenBag={() => setMobileCartOpen(true)}
        onViewLatestOrder={() => void refreshLatestOrder()}
      />
      <HeroBand />
      <ShippingRibbon />
      <CatalogSection
        visibleProducts={visibleProducts}
        categories={categoryOptions}
        activeCategory={activeCategory}
        query={query}
        sortOrder={sortOrder}
        catalogState={catalogState}
        catalogError={catalogError}
        quoteUpdating={quoteState === "loading" && itemCount > 0}
        onCategoryChange={setActiveCategory}
        onQueryChange={setQuery}
        onClearQuery={() => setQuery("")}
        onSortChange={setSortOrder}
        onRetry={() => window.location.reload()}
        onResetFilters={() => {
          setQuery("");
          setActiveCategory("ALL");
        }}
        onAdd={addToCart}
        onView={setSelectedProduct}
      />
      <StoreApproach />
      <DemoPolicy />
      <StoreFooter />

      <CartPanel
        lines={cartLines}
        quote={quote}
        quoteState={quoteState}
        quoteError={quoteError}
        promoCode={promoCode ?? ""}
        promoDraft={promoDraft}
        isCheckoutPending={checkoutPending}
        latestOrder={hasLatestOrder}
        canCheckout={canCheckout}
        canRecoverOrder={checkingOrder}
        mobileOpen={mobileCartOpen}
        onQuantityChange={changeQuantity}
        onPromoDraftChange={setPromoDraft}
        onApplyPromo={applyPromo}
        onClearPromo={clearPromo}
        onCheckout={() => {
          clearCheckoutFeedback();
          setMobileCartOpen(false);
          setCheckoutOpen(true);
        }}
        onViewOrder={() => void refreshLatestOrder()}
        onCloseMobile={() => setMobileCartOpen(false)}
      />

      <ProductDialog
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAdd={(product) => {
          addToCart(product);
          setSelectedProduct(null);
        }}
      />
      <CheckoutDialog
        open={checkoutOpen}
        quote={checkingOrder ? (activeAttempt?.quote ?? null) : quote}
        quoteReview={activeQuoteReview}
        error={checkoutError}
        canRefreshPrices={REFRESHABLE_QUOTE_ERROR_CODES.has(checkoutErrorCode) || activeOutcome === "failed"}
        outcome={activeOutcome}
        quoteRefreshing={quoteState === "loading"}
        pending={checkoutPending}
        onClose={() => setCheckoutOpen(false)}
        onPlaceOrder={() => void placeOrder()}
        onAcceptUpdatedPrice={acceptUpdatedPrice}
        onRefreshPrices={refreshPrices}
      />
      <ReceiptDialog
        open={receiptOpen && Boolean(currentReceipt)}
        receipt={currentReceipt}
        loading={receiptLoading}
        error={receiptError}
        onClose={() => setReceiptOpen(false)}
      />
    </main>
  );
}

function isSessionExpired(error: unknown): boolean {
  return error instanceof CommerceApiError && error.status === 401;
}
