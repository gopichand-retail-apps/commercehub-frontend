"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { CartPanel, type CartLine } from "@/components/CartPanel";
import { CatalogSection } from "@/components/CatalogSection";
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
import { useOrderReceipt } from "@/hooks/useOrderReceipt";
import { useOrderQuote } from "@/hooks/useOrderQuote";
import { useStoreCatalog } from "@/hooks/useStoreCatalog";
import { useSyntheticIdentity } from "@/hooks/useSyntheticIdentity";
import {
  CommerceApiError,
  commerceApi,
  quoteChangedDetailsSchema,
  type CartItemRequest,
  type OrderRequest,
  type OrderQuote,
  type Product,
  type QuoteChangedDetails,
} from "@/lib/commerce-api";
import {
  getEmptyCartSnapshot,
  getSavedCartSnapshot,
  recoverCart,
  cartLimit,
  subscribeToCart,
  writeSavedCart,
} from "@/lib/commerce-utils";
import { useContent } from "@/lib/content-context";
import { dataString, errorMessage as resolveErrorMessage } from "@/lib/content-schema";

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
const REFRESHABLE_QUOTE_ERROR_CODES = new Set([
  "QUOTE_EXPIRED",
  "QUOTE_ALREADY_USED",
  "QUOTE_NOT_FOUND",
  "QUOTE_MISMATCH",
]);

export function CommerceStore() {
  const { model, t } = useContent();
  const identity = useSyntheticIdentity(model);
  const {
    products,
    catalogState,
    catalogError,
    query,
    setQuery,
    activeCategory,
    setActiveCategory,
    sortOrder,
    setSortOrder,
    categoryOptions,
    visibleProducts,
    loadProducts,
  } = useStoreCatalog();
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
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const cartSnapshot = useSyncExternalStore(subscribeToCart, getSavedCartSnapshot, getEmptyCartSnapshot);
  const { cart, corrected } = recoverCart(cartSnapshot, products);
  const reviewBag = catalogState === "ready" && corrected;
  const [saveFailed, setSaveFailed] = useState(false);
  function saveCart(next: Record<string, number>) {
    if (getSavedCartSnapshot() === cartSnapshot) setSaveFailed(!writeSavedCart(next));
  }
  const checkoutRoleCode = dataString(model, "identity.checkoutRoleCode");
  const canCheckout =
    identity.status === "ready" && identity.selectedRoleCode === checkoutRoleCode && Boolean(identity.session);
  const identityError = identity.error ? resolveErrorMessage(model, t, identity.error) : "";

  const cartLines: CartLine[] = Object.entries(cart).flatMap(([productId, quantity]) => {
    const product = products.find((candidate) => candidate.id === productId);
    return product ? [{ product, quantity }] : [];
  });
  const cartRequestItems: CartItemRequest[] = cartLines.map(({ product, quantity }) => ({
    productId: product.id,
    quantity,
  }));
  const sessionToken = identity.session?.token ?? null;
  const receipt = useOrderReceipt(sessionToken, handleSessionExpired);
  const activeAttempt = checkoutAttempt?.sessionToken === sessionToken ? checkoutAttempt : null;
  const activeOutcome = activeAttempt ? checkoutOutcome : null;
  const checkingOrder = activeOutcome === "unknown" || activeOutcome === "pending";
  const clearQuoteErrors = useCallback(() => {
    setCheckoutError("");
    setCheckoutErrorCode("");
  }, []);
  const { quote, quoteState, quoteError, quoteFetchKey, replaceQuote, refetchQuote } = useOrderQuote({
    cartRequestItems: reviewBag ? [] : cartRequestItems,
    promoCode,
    sessionToken,
    clearQuoteErrors,
  });
  const checkoutFingerprint = `${quoteFetchKey}|${quote?.quoteId ?? ""}`;
  const activeQuoteReview = quoteReview?.fingerprint === checkoutFingerprint ? quoteReview.details : null;
  const itemCount = cartLines.reduce((total, line) => total + line.quantity, 0);

  function addToCart(product: Product) {
    if (reviewBag) {
      setMobileCartOpen(true);
      return;
    }
    if ((cart[product.id] ?? 0) >= cartLimit(product.stockQuantity)) return;
    saveCart({
      ...cart,
      [product.id]: Math.min((cart[product.id] ?? 0) + 1, cartLimit(product.stockQuantity)),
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
    if (!product || !product.stockQuantity || quantity <= 0) {
      delete nextCart[productId];
    } else {
      nextCart[productId] = Math.min(quantity, cartLimit(product.stockQuantity));
    }
    saveCart(nextCart);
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
    receipt.clear();
    receipt.clearError();
  }

  function acceptUpdatedPrice() {
    if (!activeQuoteReview) return;
    replaceQuote(activeQuoteReview.refreshedQuote);
    clearCheckoutAttempt();
    clearCheckoutFeedback();
  }

  function refreshPrices() {
    clearCheckoutAttempt();
    clearCheckoutFeedback();
    refetchQuote();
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
    if (
      !checkingOrder &&
      (reviewBag ||
        getSavedCartSnapshot() !== cartSnapshot ||
        !quote ||
        quoteState !== "ready" ||
        !cartRequestItems.length)
    )
      return;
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
      receipt.show(result.order, attempt.sessionToken);
      if (getSavedCartSnapshot() === attempt.cartSnapshot) {
        writeSavedCart({});
        setPromoCode(null);
        setPromoDraft("");
      }
      clearCheckoutAttempt();
      setCheckoutOpen(false);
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

  function changeIdentityRole(role: string) {
    setCheckoutError("");
    receipt.clearError();
    if (role !== identity.selectedRoleCode) {
      clearCheckoutAttempt();
      receipt.clear();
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
        hasLatestOrder={receipt.available}
        onOpenBag={() => setMobileCartOpen(true)}
        onViewLatestOrder={() => void receipt.refresh()}
      />
      <HeroBand />
      <ShippingRibbon />
      {reviewBag && <p role="alert">{t("cart.corrected")}</p>}
      <CatalogSection
        cart={cart}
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
        onConfirmChanges={reviewBag ? () => saveCart(cart) : undefined}
        saveFailed={saveFailed}
        lines={cartLines}
        quote={quote}
        quoteState={quoteState}
        quoteError={quoteError}
        promoCode={promoCode ?? ""}
        promoDraft={promoDraft}
        isCheckoutPending={checkoutPending}
        latestOrder={receipt.available}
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
        onViewOrder={() => void receipt.refresh()}
        onCloseMobile={() => setMobileCartOpen(false)}
      />

      <ProductDialog
        quantity={selectedProduct ? (cart[selectedProduct.id] ?? 0) : 0}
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
        open={receipt.open}
        receipt={receipt.current}
        loading={receipt.loading}
        error={receipt.error}
        onClose={receipt.close}
      />
    </main>
  );
}

function isSessionExpired(error: unknown): boolean {
  return error instanceof CommerceApiError && error.status === 401;
}
