interface OfferDraft {
  sku: string;
  title: string;
  currency: string;
  unitPriceMinor: string;
  effectiveFrom: string;
  effectiveTo: string;
}

export function validateOfferDraft({ sku, title, currency, unitPriceMinor, effectiveFrom, effectiveTo }: OfferDraft) {
  const cleanSku = sku.trim();
  const cleanTitle = title.trim();
  const cleanFrom = effectiveFrom.trim();
  const cleanTo = effectiveTo.trim();
  const cleanCurrency = currency.trim().toUpperCase();
  if (!cleanSku || !cleanTitle || !cleanFrom) {
    return "offers.validation.requiredFields";
  }
  if (!/^[A-Z]{3}$/.test(cleanCurrency)) {
    return "offers.validation.currency";
  }
  const parsedPrice = Number(unitPriceMinor);
  if (!Number.isInteger(parsedPrice) || parsedPrice < 0) {
    return "offers.validation.priceMinor";
  }
  const fromTime = Date.parse(cleanFrom);
  if (Number.isNaN(fromTime)) {
    return "offers.validation.invalidDates";
  }
  if (cleanTo) {
    const toTime = Date.parse(cleanTo);
    if (Number.isNaN(toTime)) {
      return "offers.validation.invalidDates";
    }
    if (toTime <= fromTime) {
      return "offers.validation.intervalOrder";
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
