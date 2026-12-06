import { fireEvent, screen, waitFor } from "@testing-library/react";
import { CommerceStore } from "@/components/CommerceStore";
import { CommerceApiError, commerceApi, type OrderQuote, type OrderReceipt } from "@/lib/commerce-api";
import { useSyntheticIdentity } from "@/hooks/useSyntheticIdentity";
import { model, products, renderWithContent, syntheticSession, translate } from "./test-utils";

jest.mock("@/hooks/useSyntheticIdentity", () => ({
  useSyntheticIdentity: jest.fn(),
}));

const mockUseSyntheticIdentity = jest.mocked(useSyntheticIdentity);

const BUSINESS_ID = "11111111-1111-4111-8111-111111111101";
const QUOTE_ID_1 = "71111111-1111-4111-8111-111111111101";
const QUOTE_ID_2 = "72222222-2222-4222-8222-222222222202";
const PV_ID_1 = "81111111-1111-4111-8111-111111111101";
const PV_ID_2 = "82222222-2222-4222-8222-222222222202";
const OFFER_ID = products[1].id;

function mugQuote(quoteId: string, priceVersionId: string, unitPriceMinor: number): OrderQuote {
  return {
    quoteId,
    businessId: BUSINESS_ID,
    expiresAt: "2026-12-06T12:15:00Z",
    lines: [
      {
        productId: products[1].id,
        offerId: OFFER_ID,
        priceVersionId,
        slug: products[1].slug,
        name: products[1].name,
        imageUrl: products[1].imageUrl,
        quantity: 1,
        unitPriceMinor,
        subtotalMinor: unitPriceMinor,
        discountMinor: 0,
        taxMinor: 0,
        totalMinor: unitPriceMinor,
      },
    ],
    subtotalMinor: unitPriceMinor,
    discountMinor: 0,
    shippingMinor: 495,
    taxMinor: 0,
    totalMinor: unitPriceMinor + 495,
    taxBasisPoints: 0,
    promoCode: null,
    currency: "USD",
  };
}

function receiptForQuote(q: OrderQuote): OrderReceipt {
  return {
    orderId: "40a43d73-13de-4e15-9483-46f2a0a9ef71",
    quoteId: q.quoteId ?? null,
    status: "CONFIRMED",
    pendingReason: null,
    subtotalMinor: q.subtotalMinor,
    discountMinor: q.discountMinor,
    shippingMinor: q.shippingMinor,
    taxMinor: q.taxMinor,
    totalMinor: q.totalMinor,
    taxBasisPoints: q.taxBasisPoints,
    promoCode: q.promoCode,
    currency: q.currency,
    items: q.lines.map((line) => ({
      productId: line.productId,
      name: line.name,
      imageUrl: line.imageUrl,
      quantity: line.quantity,
      unitPriceMinor: line.unitPriceMinor,
      discountMinor: line.discountMinor,
      taxMinor: line.taxMinor,
      totalMinor: line.totalMinor,
    })),
    createdAt: "2026-12-06T12:01:00Z",
  };
}

async function openCheckoutForMug() {
  renderWithContent(<CommerceStore />);
  await screen.findByRole("heading", { name: products[1].name });
  await waitFor(() => expect(screen.getByLabelText(translate("identity.roleLabel"))).toHaveValue("CUSTOMER"));
  fireEvent.click(screen.getByRole("button", { name: translate("product.addToBag", { name: products[1].name }) }));
  fireEvent.click(screen.getByRole("button", { name: translate("header.bagCount", { count: "1" }) }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: new RegExp(translate("cart.checkout")) })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: new RegExp(translate("cart.checkout")) }));
  expect(screen.getByRole("dialog", { name: translate("checkout.title") })).toHaveAttribute("open");
}

describe("CH-02 Quote Review UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    mockUseSyntheticIdentity.mockReset();
    mockUseSyntheticIdentity.mockReturnValue({
      error: null,
      expireSession: jest.fn(),
      isMock: false,
      mode: "server",
      revocationWarning: false,
      roleCodes: ["CUSTOMER", "MERCHANT"],
      selectedRoleCode: "CUSTOMER",
      selectRole: jest.fn(),
      session: syntheticSession("CUSTOMER"),
      status: "ready",
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  test("focuses changed line on 409 QUOTE_CHANGED, announces once, swaps refreshedQuote with new key", async () => {
    const initialQuote = mugQuote(QUOTE_ID_1, PV_ID_1, 2800);
    const refreshedQuote = mugQuote(QUOTE_ID_2, PV_ID_2, 3100);
    const finalReceipt = receiptForQuote(refreshedQuote);

    jest.spyOn(commerceApi, "products").mockResolvedValue({ products });
    const quoteSpy = jest.spyOn(commerceApi, "quote").mockResolvedValue({ quote: initialQuote });
    const createOrderSpy = jest
      .spyOn(commerceApi, "createOrder")
      .mockRejectedValueOnce(
        new CommerceApiError("Prices changed since your quote was created", 409, "QUOTE_CHANGED", {
          changedLines: [
            {
              productId: products[1].id,
              previousUnitPriceMinor: 2800,
              currentUnitPriceMinor: 3100,
              previousPriceVersionId: PV_ID_1,
              currentPriceVersionId: PV_ID_2,
            },
          ],
          refreshedQuote,
        }),
      )
      .mockResolvedValueOnce({ order: finalReceipt, duplicate: false });

    await openCheckoutForMug();
    expect(quoteSpy).toHaveBeenCalledWith(
      { items: [{ productId: products[1].id, quantity: 1 }] },
      expect.any(AbortSignal),
      syntheticSession("CUSTOMER").token,
    );

    fireEvent.click(screen.getByRole("button", { name: translate("checkout.placeOrder") }));

    await screen.findByText(translate("checkout.reviewUpdatedPrice"));
    const announcements = screen.getAllByRole("status");
    expect(
      announcements.filter((node) => node.textContent?.includes(translate("checkout.priceChangedAnnouncement"))),
    ).toHaveLength(1);

    const changedLine = document.querySelector('[data-changed="true"]');
    expect(changedLine).not.toBeNull();
    expect(changedLine).toHaveFocus();
    expect(changedLine?.textContent).toContain("$28.00");
    expect(changedLine?.textContent).toContain("$31.00");

    const firstKey = createOrderSpy.mock.calls[0]?.[1];
    expect(createOrderSpy.mock.calls[0]?.[0]).toEqual({
      items: [{ productId: products[1].id, quantity: 1 }],
      quoteId: QUOTE_ID_1,
    });
    expect(quoteSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: translate("checkout.acceptUpdatedPrice") }));
    await waitFor(() => expect(screen.getByRole("button", { name: translate("checkout.placeOrder") })).toBeEnabled());
    expect(quoteSpy).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText("$35.95").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: translate("checkout.placeOrder") }));
    await screen.findByRole("heading", { name: translate("receipt.title") });

    const secondKey = createOrderSpy.mock.calls[1]?.[1];
    expect(secondKey).toBeTruthy();
    expect(secondKey).not.toBe(firstKey);
    expect(createOrderSpy.mock.calls[1]?.[0]).toEqual({
      items: [{ productId: products[1].id, quantity: 1 }],
      quoteId: QUOTE_ID_2,
    });
    expect(quoteSpy).toHaveBeenCalledTimes(1);
  });

  test("handles 409 QUOTE_EXPIRED with refresh prices action and keeps existing key on transient retry", async () => {
    const initialQuote = mugQuote(QUOTE_ID_1, PV_ID_1, 2800);
    const refreshedQuote = mugQuote(QUOTE_ID_2, PV_ID_1, 2800);

    jest.spyOn(commerceApi, "products").mockResolvedValue({ products });
    const quoteSpy = jest
      .spyOn(commerceApi, "quote")
      .mockResolvedValueOnce({ quote: initialQuote })
      .mockResolvedValueOnce({ quote: refreshedQuote });
    const createOrderSpy = jest
      .spyOn(commerceApi, "createOrder")
      .mockRejectedValueOnce(new CommerceApiError("Temporary failure", 503, "SERVICE_UNAVAILABLE"))
      .mockRejectedValueOnce(new CommerceApiError("Expired quote", 409, "QUOTE_EXPIRED"))
      .mockResolvedValueOnce({ order: receiptForQuote(refreshedQuote), duplicate: false });

    await openCheckoutForMug();

    fireEvent.click(screen.getByRole("button", { name: translate("checkout.placeOrder") }));
    await screen.findByText(translate("checkout.outcome.unknown"));
    const firstKey = createOrderSpy.mock.calls[0]?.[1];
    expect(quoteSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: translate("checkout.checkOrderStatus") }));
    expect(createOrderSpy.mock.calls[1]?.[1]).toBe(firstKey);
    await screen.findByText(model.messages["errors.QUOTE_EXPIRED"]);
    expect(quoteSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: translate("checkout.refreshPrices") }));
    await waitFor(() => expect(quoteSpy).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole("button", { name: translate("checkout.placeOrder") }));
    await screen.findByRole("heading", { name: translate("receipt.title") });
    expect(createOrderSpy.mock.calls[2]?.[1]).not.toBe(firstKey);
    expect(createOrderSpy.mock.calls[2]?.[0]).toEqual({
      items: [{ productId: products[1].id, quantity: 1 }],
      quoteId: QUOTE_ID_2,
    });
  });

  test("checks a lost reply and pending hold with the original checkout request", async () => {
    const quote = mugQuote(QUOTE_ID_1, PV_ID_1, 2800);
    const confirmed = receiptForQuote(quote);
    jest.spyOn(commerceApi, "products").mockResolvedValue({ products });
    jest.spyOn(commerceApi, "quote").mockResolvedValue({ quote });
    const submit = jest
      .spyOn(commerceApi, "createOrder")
      .mockRejectedValueOnce(new TypeError("Connection lost"))
      .mockResolvedValueOnce({ order: { ...confirmed, status: "PENDING_HOLD" }, duplicate: true })
      .mockResolvedValueOnce({ order: confirmed, duplicate: true });

    await openCheckoutForMug();
    fireEvent.click(screen.getByRole("button", { name: translate("checkout.placeOrder") }));
    await screen.findByText("We could not confirm your order");
    const statusButton = screen.getByRole("button", { name: "Check order status" });
    expect(statusButton).toHaveFocus();
    fireEvent.click(statusButton);
    const waiting = await screen.findByText("Awaiting confirmation");
    expect(waiting).toHaveAttribute("role", "status");
    expect(screen.queryByRole("heading", { name: translate("receipt.title") })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check order status" }));
    await screen.findByRole("heading", { name: translate("receipt.title") });
    expect(submit.mock.calls).toHaveLength(3);
    expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0]);
    expect(submit.mock.calls[2]).toEqual(submit.mock.calls[0]);
  });

  test("surfaces 422 MIXED_CURRENCY error in bag and disables checkout", async () => {
    jest.spyOn(commerceApi, "products").mockResolvedValue({ products });
    jest.spyOn(commerceApi, "quote").mockRejectedValue(new CommerceApiError("Mixed currency", 422, "MIXED_CURRENCY"));

    renderWithContent(<CommerceStore />);
    await screen.findByRole("heading", { name: products[1].name });
    fireEvent.click(screen.getByRole("button", { name: translate("product.addToBag", { name: products[1].name }) }));
    fireEvent.click(screen.getByRole("button", { name: translate("header.bagCount", { count: "1" }) }));

    await screen.findByText(model.messages["errors.MIXED_CURRENCY"]);
    expect(screen.getByRole("button", { name: new RegExp(translate("cart.checkout")) })).toBeDisabled();
  });

  test("falls back to alert message when QUOTE_CHANGED lacks valid refreshed details", async () => {
    const initialQuote = mugQuote(QUOTE_ID_1, PV_ID_1, 2800);
    jest.spyOn(commerceApi, "products").mockResolvedValue({ products });
    jest.spyOn(commerceApi, "quote").mockResolvedValue({ quote: initialQuote });
    jest
      .spyOn(commerceApi, "createOrder")
      .mockRejectedValueOnce(new CommerceApiError("Changed", 409, "QUOTE_CHANGED", null));

    await openCheckoutForMug();
    fireEvent.click(screen.getByRole("button", { name: translate("checkout.placeOrder") }));
    await screen.findByText(model.messages["errors.QUOTE_CHANGED"]);
  });
});
