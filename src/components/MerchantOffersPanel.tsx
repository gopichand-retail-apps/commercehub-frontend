"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { z } from "zod";
import {
  CommerceApiError,
  commerceApi,
  type MerchantOffer,
  type Product,
  type SyntheticSession,
} from "@/lib/commerce-api";
import { formatMoney } from "@/lib/commerce-utils";
import { useContent } from "@/lib/content-context";
import { errorMessage as resolveErrorMessage } from "@/lib/content-schema";

interface MerchantOffersPanelProps {
  session: SyntheticSession;
  products: Product[];
  onSessionExpired: () => void;
  onCatalogUpdated?: () => void;
}

const conflictIntervalSchema = z.object({
  conflictingInterval: z.object({
    currency: z.string(),
    effectiveFrom: z.string(),
    effectiveTo: z.string().nullable(),
  }),
});

export function MerchantOffersPanel({
  session,
  products,
  onSessionExpired,
  onCatalogUpdated,
}: MerchantOffersPanelProps) {
  const { model, t } = useContent();
  const [offers, setOffers] = useState<MerchantOffer[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [editingOfferId, setEditingOfferId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | null>(null);
  const [sku, setSku] = useState("");
  const [title, setTitle] = useState("");
  const [productId, setProductId] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [unitPriceMinor, setUnitPriceMinor] = useState("1800");
  const [effectiveFrom, setEffectiveFrom] = useState("2026-01-01T00:00:00Z");
  const [effectiveTo, setEffectiveTo] = useState("");
  const [formError, setFormError] = useState("");
  const [conflictText, setConflictText] = useState("");
  const [staleVersion, setStaleVersion] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const skuInputId = useId();
  const titleInputId = useId();
  const productSelectId = useId();
  const currencyInputId = useId();
  const priceInputId = useId();
  const fromInputId = useId();
  const toInputId = useId();

  const applyOffersError = useCallback(
    (error: unknown) => {
      if (error instanceof CommerceApiError && error.status === 401) {
        onSessionExpired();
        return;
      }
      setLoadError(resolveErrorMessage(model, t, error));
      setLoadState("error");
    },
    [model, onSessionExpired, t],
  );

  const reloadOffers = useCallback(async () => {
    setLoadState("loading");
    setLoadError("");
    try {
      const result = await commerceApi.merchantOffers(session.token);
      setOffers(result.offers);
      setLoadState("ready");
    } catch (error: unknown) {
      applyOffersError(error);
    }
  }, [applyOffersError, session.token]);

  useEffect(() => {
    const controller = new AbortController();
    commerceApi
      .merchantOffers(session.token, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setOffers(result.offers);
        setLoadState("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        applyOffersError(error);
      });
    return () => controller.abort();
  }, [applyOffersError, session.token]);

  function resetForm() {
    setEditingOfferId(null);
    setEditingVersion(null);
    setSku("");
    setTitle("");
    setProductId("");
    setCurrency("USD");
    setUnitPriceMinor("1800");
    setEffectiveFrom("2026-01-01T00:00:00Z");
    setEffectiveTo("");
    setFormError("");
    setConflictText("");
    setStaleVersion(false);
  }

  function startEditing(offer: MerchantOffer) {
    setEditingOfferId(offer.id);
    setEditingVersion(offer.version);
    setSku(offer.sku);
    setTitle(offer.title);
    setProductId(offer.productId ?? "");
    const latestPrice = offer.priceVersions.at(-1);
    setCurrency(latestPrice?.currency ?? "USD");
    setUnitPriceMinor(String(latestPrice?.unitPriceMinor ?? 1800));
    setEffectiveFrom(latestPrice?.effectiveFrom ?? "2026-01-01T00:00:00Z");
    setEffectiveTo(latestPrice?.effectiveTo ?? "");
    setFormError("");
    setConflictText("");
    setStaleVersion(false);
  }

  function validateForm(): {
    sku: string;
    title: string;
    currency: string;
    unitPriceMinor: number;
    effectiveFrom: string;
    effectiveTo: string | null;
  } | null {
    const cleanSku = sku.trim();
    const cleanTitle = title.trim();
    const cleanFrom = effectiveFrom.trim();
    const cleanTo = effectiveTo.trim();
    const cleanCurrency = currency.trim().toUpperCase();
    if (!cleanSku || !cleanTitle || !cleanFrom) {
      setFormError(t("offers.validation.requiredFields"));
      return null;
    }
    if (!/^[A-Z]{3}$/.test(cleanCurrency)) {
      setFormError(t("offers.validation.currency"));
      return null;
    }
    const parsedPrice = Number(unitPriceMinor);
    if (!Number.isInteger(parsedPrice) || parsedPrice < 0) {
      setFormError(t("offers.validation.priceMinor"));
      return null;
    }
    const fromTime = Date.parse(cleanFrom);
    if (Number.isNaN(fromTime)) {
      setFormError(t("offers.validation.invalidDates"));
      return null;
    }
    if (cleanTo) {
      const toTime = Date.parse(cleanTo);
      if (Number.isNaN(toTime)) {
        setFormError(t("offers.validation.invalidDates"));
        return null;
      }
      if (toTime <= fromTime) {
        setFormError(t("offers.validation.intervalOrder"));
        return null;
      }
    }
    return {
      sku: cleanSku,
      title: cleanTitle,
      currency: cleanCurrency,
      unitPriceMinor: parsedPrice,
      effectiveFrom: cleanFrom,
      effectiveTo: cleanTo || null,
    };
  }

  function handleMutationError(error: unknown) {
    if (error instanceof CommerceApiError && error.status === 401) {
      onSessionExpired();
      return;
    }
    if (error instanceof CommerceApiError && error.code === "PRICE_INTERVAL_OVERLAP") {
      const parsedConflict = conflictIntervalSchema.safeParse(error.details);
      if (parsedConflict.success) {
        const { currency: ccy, effectiveFrom: cFrom, effectiveTo: cTo } = parsedConflict.data.conflictingInterval;
        setConflictText(
          t("offers.conflictInterval", {
            currency: ccy,
            from: cFrom,
            to: cTo ?? t("offers.openEnded"),
          }),
        );
      }
    }
    if (error instanceof CommerceApiError && error.code === "STALE_OFFER_VERSION") {
      setStaleVersion(true);
    }
    setFormError(resolveErrorMessage(model, t, error));
  }

  async function saveDraft(andPublish: boolean) {
    setFormError("");
    setConflictText("");
    setStaleVersion(false);
    const validated = validateForm();
    if (!validated) return;

    const targetId = editingOfferId ?? crypto.randomUUID();
    const ifMatch = editingVersion !== null ? `"${editingVersion}"` : null;
    setSubmitting(true);
    try {
      let saved = await commerceApi.upsertOffer(targetId, ifMatch, session.token, {
        ...validated,
        productId: productId || null,
      });
      if (andPublish) {
        saved = await commerceApi.publishOffer(saved.id, `"${saved.version}"`, session.token);
      }
      setEditingOfferId(saved.id);
      setEditingVersion(saved.version);
      setAnnouncement(
        andPublish
          ? t("offers.publishedAnnouncement", { title: saved.title })
          : t("offers.savedAnnouncement", { title: saved.title }),
      );
      await reloadOffers();
      onCatalogUpdated?.();
    } catch (error: unknown) {
      handleMutationError(error);
    } finally {
      setSubmitting(false);
    }
  }

  async function publishExisting(offer: MerchantOffer) {
    setFormError("");
    setConflictText("");
    setStaleVersion(false);
    setSubmitting(true);
    try {
      const published = await commerceApi.publishOffer(offer.id, `"${offer.version}"`, session.token);
      setAnnouncement(t("offers.publishedAnnouncement", { title: published.title }));
      await reloadOffers();
      onCatalogUpdated?.();
    } catch (error: unknown) {
      handleMutationError(error);
    } finally {
      setSubmitting(false);
    }
  }

  async function closeOpenInterval(offer: MerchantOffer, priceVersionId: string) {
    setFormError("");
    setConflictText("");
    setStaleVersion(false);
    setSubmitting(true);
    try {
      const updated = await commerceApi.closePriceVersion(
        offer.id,
        priceVersionId,
        `"${offer.version}"`,
        session.token,
        new Date().toISOString(),
      );
      setAnnouncement(t("offers.closedAnnouncement", { title: updated.title }));
      await reloadOffers();
      onCatalogUpdated?.();
    } catch (error: unknown) {
      handleMutationError(error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="merchant-offers-panel" aria-labelledby="merchant-offers-title">
      <div className="merchant-offers-header">
        <div>
          <p className="eyebrow">{t("offers.eyebrow")}</p>
          <h2 id="merchant-offers-title">{t("offers.title")}</h2>
          <p className="merchant-offers-description">{t("offers.description")}</p>
        </div>
        <div className="merchant-offers-toolbar">
          <button type="button" className="outline-button" onClick={resetForm}>
            {t("offers.newOffer")}
          </button>
          <button type="button" className="outline-button" onClick={() => void reloadOffers()}>
            {t("offers.refresh")}
          </button>
        </div>
      </div>

      <p className="merchant-offers-status" role="status" aria-live="polite">
        {announcement}
      </p>

      <div className="merchant-offers-grid">
        <div className="merchant-offers-list">
          {loadState === "loading" && <p className="quote-status">{t("offers.loading")}</p>}
          {loadState === "error" && (
            <div className="merchant-offers-error" role="alert">
              <p>{loadError || t("errors.requestFailed")}</p>
              <button type="button" className="outline-button" onClick={() => void reloadOffers()}>
                {t("offers.retry")}
              </button>
            </div>
          )}
          {loadState === "ready" && offers.length === 0 && (
            <div className="merchant-offers-empty">
              <h3>{t("offers.emptyTitle")}</h3>
              <p>{t("offers.emptyDescription")}</p>
            </div>
          )}
          {loadState === "ready" &&
            offers.map((offer) => (
              <article className="merchant-offer-card" key={offer.id}>
                <div className="merchant-offer-top">
                  <div>
                    <h3>{offer.title}</h3>
                    <p className="merchant-offer-meta">
                      {offer.sku} · {t(`offers.state.${offer.state}`)} ·{" "}
                      {t("offers.versionLabel", { version: offer.version })}
                    </p>
                  </div>
                  <div className="merchant-offer-actions">
                    <button type="button" className="outline-button" onClick={() => startEditing(offer)}>
                      {t("offers.editAction")}
                    </button>
                    {offer.state === "DRAFT" && (
                      <button
                        type="button"
                        className="solid-button"
                        disabled={submitting}
                        onClick={() => void publishExisting(offer)}
                      >
                        {t("offers.publishRowAction")}
                      </button>
                    )}
                  </div>
                </div>
                <ul className="merchant-offer-prices">
                  {offer.priceVersions.map((pv) => (
                    <li key={pv.id}>
                      <span>
                        {formatMoney(pv.unitPriceMinor, pv.currency, model.locale)} ({pv.currency}) —{" "}
                        {t("offers.intervalRange", {
                          from: pv.effectiveFrom,
                          to: pv.effectiveTo ?? t("offers.openEnded"),
                        })}
                      </span>
                      {pv.effectiveTo === null && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={submitting}
                          onClick={() => void closeOpenInterval(offer, pv.id)}
                        >
                          {t("offers.closeIntervalAction")}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
        </div>

        <form
          className="merchant-offer-form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveDraft(false);
          }}
          noValidate
        >
          <div className="merchant-field">
            <label htmlFor={skuInputId}>{t("offers.field.sku")}</label>
            <input id={skuInputId} value={sku} onChange={(event) => setSku(event.target.value)} maxLength={120} />
          </div>
          <div className="merchant-field">
            <label htmlFor={titleInputId}>{t("offers.field.title")}</label>
            <input id={titleInputId} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} />
          </div>
          <div className="merchant-field">
            <label htmlFor={productSelectId}>{t("offers.field.product")}</label>
            <select id={productSelectId} value={productId} onChange={(event) => setProductId(event.target.value)}>
              <option value="">{t("offers.field.productNone")}</option>
              {products.map((product) => (
                <option value={product.id} key={product.id}>
                  {product.name} ({product.slug})
                </option>
              ))}
            </select>
          </div>
          <div className="merchant-field-row">
            <div className="merchant-field">
              <label htmlFor={currencyInputId}>{t("offers.field.currency")}</label>
              <input
                id={currencyInputId}
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
                maxLength={3}
              />
            </div>
            <div className="merchant-field">
              <label htmlFor={priceInputId}>{t("offers.field.priceMinor")}</label>
              <input
                id={priceInputId}
                type="number"
                min={0}
                step={1}
                value={unitPriceMinor}
                onChange={(event) => setUnitPriceMinor(event.target.value)}
              />
            </div>
          </div>
          <div className="merchant-field">
            <label htmlFor={fromInputId}>{t("offers.field.effectiveFrom")}</label>
            <input id={fromInputId} value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} />
          </div>
          <div className="merchant-field">
            <label htmlFor={toInputId}>{t("offers.field.effectiveTo")}</label>
            <input id={toInputId} value={effectiveTo} onChange={(event) => setEffectiveTo(event.target.value)} />
          </div>

          {formError && (
            <div className="merchant-offers-error" role="alert">
              <p>{formError}</p>
              {conflictText && <p>{conflictText}</p>}
              {staleVersion && (
                <button type="button" className="outline-button" onClick={() => void reloadOffers()}>
                  {t("offers.reloadAction")}
                </button>
              )}
            </div>
          )}

          <div className="merchant-form-actions">
            <button type="submit" className="outline-button" disabled={submitting}>
              {submitting ? t("offers.saving") : t("offers.saveDraft")}
            </button>
            <button type="button" className="solid-button" disabled={submitting} onClick={() => void saveDraft(true)}>
              {submitting ? t("offers.saving") : t("offers.publishAction")}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
