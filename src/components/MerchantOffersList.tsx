import type { MerchantOffer } from "@/lib/commerce-api";
import { formatMoney } from "@/lib/commerce-utils";
import { useContent } from "@/lib/content-context";

interface MerchantOffersListProps {
  offers: MerchantOffer[];
  loadState: "loading" | "ready" | "error";
  loadError: string;
  submitting: boolean;
  onReload: () => void;
  onEdit: (offer: MerchantOffer) => void;
  onPublish: (offer: MerchantOffer) => void;
  onCloseInterval: (offer: MerchantOffer, priceVersionId: string) => void;
}

export function MerchantOffersList({
  offers,
  loadState,
  loadError,
  submitting,
  onReload,
  onEdit,
  onPublish,
  onCloseInterval,
}: MerchantOffersListProps) {
  const { model, t } = useContent();
  return (
    <div className="merchant-offers-list">
      {loadState === "loading" && <p className="quote-status">{t("offers.loading")}</p>}
      {loadState === "error" && (
        <div className="merchant-offers-error" role="alert">
          <p>{loadError || t("errors.requestFailed")}</p>
          <button type="button" className="outline-button" onClick={onReload}>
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
                <button type="button" className="outline-button" onClick={() => onEdit(offer)}>
                  {t("offers.editAction")}
                </button>
                {offer.state === "DRAFT" && (
                  <button type="button" className="solid-button" disabled={submitting} onClick={() => onPublish(offer)}>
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
                      onClick={() => onCloseInterval(offer, pv.id)}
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
  );
}
