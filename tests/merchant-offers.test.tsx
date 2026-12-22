import { fireEvent, screen, waitFor } from "@testing-library/react";
import { MerchantOffersPanel } from "@/components/MerchantOffersPanel";
import { CommerceApiError, commerceApi, type MerchantOffer } from "@/lib/commerce-api";
import { products, renderWithContent, syntheticSession, translate } from "./test-utils";

const sampleOffer: MerchantOffer = {
  id: "11111111-1111-4111-8111-111111111111",
  businessId: "11111111-1111-4111-8111-111111111101",
  productId: products[0].id,
  sku: "daybreak-coffee",
  title: "Daybreak Coffee Roaster Special",
  state: "DRAFT",
  version: 2,
  priceVersions: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      currency: "USD",
      unitPriceMinor: 1800,
      effectiveFrom: "2026-01-01T00:00:00Z",
      effectiveTo: null,
    },
  ],
};

describe("MerchantOffersPanel", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("renders loading, load failure retry, and empty states", async () => {
    const listSpy = jest
      .spyOn(commerceApi, "merchantOffers")
      .mockRejectedValueOnce(new CommerceApiError("Down", 503, "REQUEST_FAILED"))
      .mockResolvedValueOnce({ offers: [] });

    renderWithContent(
      <MerchantOffersPanel session={syntheticSession("MERCHANT")} products={products} onSessionExpired={jest.fn()} />,
    );

    expect(screen.getByText(translate("offers.loading"))).toBeInTheDocument();
    await screen.findByText(translate("errors.requestFailed"));

    fireEvent.click(screen.getByRole("button", { name: translate("offers.retry") }));
    await screen.findByText(translate("offers.emptyTitle"));
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  test("validates form inputs, saves draft with If-Match, and publishes", async () => {
    jest.spyOn(commerceApi, "merchantOffers").mockResolvedValue({ offers: [sampleOffer] });
    const upsertSpy = jest.spyOn(commerceApi, "upsertOffer").mockResolvedValue({
      ...sampleOffer,
      version: 3,
    });
    const publishSpy = jest.spyOn(commerceApi, "publishOffer").mockResolvedValue({
      ...sampleOffer,
      state: "PUBLISHED",
      version: 4,
    });

    renderWithContent(
      <MerchantOffersPanel session={syntheticSession("MERCHANT")} products={products} onSessionExpired={jest.fn()} />,
    );

    await screen.findByText("Daybreak Coffee Roaster Special");

    fireEvent.click(screen.getByRole("button", { name: translate("offers.saveDraft") }));
    await screen.findByText(translate("offers.validation.requiredFields"));
    expect(upsertSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: translate("offers.editAction") }));
    fireEvent.change(screen.getByLabelText(translate("offers.field.currency")), { target: { value: "US" } });
    fireEvent.click(screen.getByRole("button", { name: translate("offers.saveDraft") }));
    await screen.findByText(translate("offers.validation.currency"));

    fireEvent.change(screen.getByLabelText(translate("offers.field.currency")), { target: { value: "USD" } });
    fireEvent.change(screen.getByLabelText(translate("offers.field.effectiveFrom")), {
      target: { value: "2026-06-01T00:00:00Z" },
    });
    fireEvent.change(screen.getByLabelText(translate("offers.field.effectiveTo")), {
      target: { value: "2026-05-01T00:00:00Z" },
    });
    fireEvent.click(screen.getByRole("button", { name: translate("offers.saveDraft") }));
    await screen.findByText(translate("offers.validation.intervalOrder"));

    fireEvent.change(screen.getByLabelText(translate("offers.field.effectiveTo")), {
      target: { value: "2026-12-01T00:00:00Z" },
    });
    fireEvent.click(screen.getByRole("button", { name: translate("offers.saveDraft") }));

    await waitFor(() => expect(upsertSpy).toHaveBeenCalledTimes(1));
    expect(upsertSpy.mock.calls[0]?.[1]).toBe('"2"');
    await screen.findByText(translate("offers.savedAnnouncement", { title: sampleOffer.title }));

    fireEvent.click(screen.getByRole("button", { name: translate("offers.publishRowAction") }));
    await waitFor(() => expect(publishSpy).toHaveBeenCalledTimes(1));
    await screen.findByText(translate("offers.publishedAnnouncement", { title: sampleOffer.title }));
  });

  test("displays overlap conflict details and stale version reload", async () => {
    const listSpy = jest.spyOn(commerceApi, "merchantOffers").mockResolvedValue({ offers: [sampleOffer] });
    jest
      .spyOn(commerceApi, "upsertOffer")
      .mockRejectedValueOnce(
        new CommerceApiError("Overlap", 409, "PRICE_INTERVAL_OVERLAP", {
          conflictingInterval: {
            currency: "USD",
            effectiveFrom: "2026-01-01T00:00:00Z",
            effectiveTo: null,
          },
        }),
      )
      .mockRejectedValueOnce(new CommerceApiError("Stale", 412, "STALE_OFFER_VERSION"));

    renderWithContent(
      <MerchantOffersPanel session={syntheticSession("MERCHANT")} products={products} onSessionExpired={jest.fn()} />,
    );

    await screen.findByText(sampleOffer.title);
    fireEvent.click(screen.getByRole("button", { name: translate("offers.editAction") }));
    fireEvent.change(screen.getByLabelText(translate("offers.field.effectiveFrom")), {
      target: { value: "2026-02-01T00:00:00Z" },
    });
    fireEvent.click(screen.getByRole("button", { name: translate("offers.saveDraft") }));

    const conflictAlert = await screen.findByRole("alert");
    expect(conflictAlert).toHaveTextContent("2026-01-01T00:00:00Z");

    fireEvent.click(screen.getByRole("button", { name: translate("offers.saveDraft") }));
    await screen.findByText(translate("errors.STALE_OFFER_VERSION"));
    fireEvent.click(screen.getByRole("button", { name: translate("offers.reloadAction") }));
    await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(2));
  });

  test("handles closing open interval, invalid price/dates, save-and-publish, and session expiry", async () => {
    const onSessionExpired = jest.fn();
    jest.spyOn(commerceApi, "merchantOffers").mockResolvedValue({ offers: [sampleOffer] });
    const closeSpy = jest.spyOn(commerceApi, "closePriceVersion").mockResolvedValue({
      ...sampleOffer,
      version: 3,
      priceVersions: [{ ...sampleOffer.priceVersions[0], effectiveTo: "2026-12-06T00:00:00Z" }],
    });
    const upsertSpy = jest.spyOn(commerceApi, "upsertOffer").mockResolvedValue({
      ...sampleOffer,
      version: 4,
    });
    const publishSpy = jest.spyOn(commerceApi, "publishOffer").mockResolvedValue({
      ...sampleOffer,
      state: "PUBLISHED",
      version: 5,
    });

    renderWithContent(
      <MerchantOffersPanel
        session={syntheticSession("MERCHANT")}
        products={products}
        onSessionExpired={onSessionExpired}
      />,
    );

    await screen.findByText(sampleOffer.title);
    fireEvent.click(screen.getByRole("button", { name: translate("offers.closeIntervalAction") }));
    await waitFor(() => expect(closeSpy).toHaveBeenCalledTimes(1));
    await screen.findByText(translate("offers.closedAnnouncement", { title: sampleOffer.title }));

    fireEvent.click(screen.getByRole("button", { name: translate("offers.newOffer") }));
    fireEvent.change(screen.getByLabelText(translate("offers.field.sku")), { target: { value: "new-sku" } });
    fireEvent.change(screen.getByLabelText(translate("offers.field.title")), { target: { value: "New Title" } });
    fireEvent.change(screen.getByLabelText(translate("offers.field.priceMinor")), { target: { value: "-5" } });
    fireEvent.click(screen.getByRole("button", { name: translate("offers.saveDraft") }));
    await screen.findByText(translate("offers.validation.priceMinor"));

    fireEvent.change(screen.getByLabelText(translate("offers.field.priceMinor")), { target: { value: "1500" } });
    fireEvent.change(screen.getByLabelText(translate("offers.field.effectiveFrom")), { target: { value: "bad" } });
    fireEvent.click(screen.getByRole("button", { name: translate("offers.saveDraft") }));
    await screen.findByText(translate("offers.validation.invalidDates"));

    fireEvent.change(screen.getByLabelText(translate("offers.field.effectiveFrom")), {
      target: { value: "2026-01-01T00:00:00Z" },
    });
    fireEvent.change(screen.getByLabelText(translate("offers.field.effectiveTo")), { target: { value: "bad-to" } });
    fireEvent.click(screen.getByRole("button", { name: translate("offers.saveDraft") }));
    await screen.findByText(translate("offers.validation.invalidDates"));

    fireEvent.change(screen.getByLabelText(translate("offers.field.effectiveTo")), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: translate("offers.publishAction") }));
    await waitFor(() => expect(upsertSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(publishSpy).toHaveBeenCalledTimes(1));

    publishSpy.mockRejectedValueOnce(new CommerceApiError("Expired", 401, "SESSION_INVALID"));
    fireEvent.click(screen.getByRole("button", { name: translate("offers.publishRowAction") }));
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
  });

  test("handles initial 401 expiry and product selection updates", async () => {
    const onSessionExpired = jest.fn();
    const onCatalogUpdated = jest.fn();
    jest
      .spyOn(commerceApi, "merchantOffers")
      .mockRejectedValueOnce(new CommerceApiError("Expired", 401, "SESSION_INVALID"))
      .mockResolvedValue({ offers: [] });

    const { rerender } = renderWithContent(
      <MerchantOffersPanel
        session={syntheticSession("MERCHANT")}
        products={products}
        onSessionExpired={onSessionExpired}
        onCatalogUpdated={onCatalogUpdated}
      />,
    );
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));

    const upsertSpy = jest.spyOn(commerceApi, "upsertOffer").mockResolvedValue({
      ...sampleOffer,
      version: 1,
    });
    rerender(
      <MerchantOffersPanel
        session={{ ...syntheticSession("MERCHANT"), token: "B".repeat(43) }}
        products={products}
        onSessionExpired={onSessionExpired}
        onCatalogUpdated={onCatalogUpdated}
      />,
    );
    await screen.findByText(translate("offers.emptyTitle"));
    fireEvent.change(screen.getByLabelText(translate("offers.field.sku")), { target: { value: "prod-sku" } });
    fireEvent.change(screen.getByLabelText(translate("offers.field.title")), { target: { value: "Prod Offer" } });
    fireEvent.change(screen.getByLabelText(translate("offers.field.product")), {
      target: { value: products[0].id },
    });
    fireEvent.click(screen.getByRole("button", { name: translate("offers.saveDraft") }));
    await waitFor(() => expect(upsertSpy).toHaveBeenCalledTimes(1));
    expect(onCatalogUpdated).toHaveBeenCalledTimes(1);
  });
});
