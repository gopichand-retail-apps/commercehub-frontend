import { z } from "zod";

const productSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  subtitle: z.string(),
  description: z.string(),
  category: z.string(),
  priceMinor: z.number().int().nonnegative(),
  stockQuantity: z.number().int().nonnegative(),
  imageUrl: z.string(),
  featured: z.boolean(),
});

const productListSchema = z.object({ products: z.array(productSchema) });

const priceVersionSchema = z.object({
  id: z.string().uuid(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  unitPriceMinor: z.number().int().nonnegative(),
  effectiveFrom: z.string(),
  effectiveTo: z.string().nullable(),
});

const merchantOfferSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  productId: z.string().uuid().nullable(),
  sku: z.string(),
  title: z.string(),
  state: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  version: z.number().int().positive(),
  priceVersions: z.array(priceVersionSchema),
});

const merchantOfferListSchema = z.object({
  offers: z.array(merchantOfferSchema),
});

const publishedOfferSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  productId: z.string().uuid().nullable(),
  sku: z.string(),
  title: z.string(),
  state: z.literal("PUBLISHED"),
  version: z.number().int().positive(),
  priceVersionId: z.string().uuid(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  unitPriceMinor: z.number().int().nonnegative(),
  effectiveFrom: z.string(),
  effectiveTo: z.string().nullable(),
  stockQuantity: z.number().int().nonnegative().nullable(),
});

const publishedOfferListSchema = z.object({
  offers: z.array(publishedOfferSchema),
});

const businessSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  stockAuthority: z.enum(["LOCAL", "EXTERNAL"]),
});

const businessListSchema = z.object({
  businesses: z.array(businessSchema),
});

const quoteLineSchema = z.object({
  productId: z.string().uuid(),
  offerId: z.string().uuid().nullable().optional(),
  priceVersionId: z.string().uuid().nullable().optional(),
  slug: z.string(),
  name: z.string(),
  imageUrl: z.string(),
  quantity: z.number().int().positive(),
  unitPriceMinor: z.number().int().nonnegative(),
  subtotalMinor: z.number().int().nonnegative(),
  discountMinor: z.number().int().nonnegative(),
  taxMinor: z.number().int().nonnegative(),
  totalMinor: z.number().int().nonnegative(),
});

const quoteSchema = z.object({
  quoteId: z.string().uuid().nullable().optional(),
  businessId: z.string().uuid().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  lines: z.array(quoteLineSchema),
  subtotalMinor: z.number().int().nonnegative(),
  discountMinor: z.number().int().nonnegative(),
  shippingMinor: z.number().int().nonnegative(),
  taxMinor: z.number().int().nonnegative(),
  totalMinor: z.number().int().nonnegative(),
  taxBasisPoints: z.number().int().min(0).max(10_000),
  promoCode: z.string().nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

const orderLineSchema = z.object({
  productId: z.string().uuid(),
  name: z.string(),
  imageUrl: z.string(),
  quantity: z.number().int().positive(),
  unitPriceMinor: z.number().int().nonnegative(),
  discountMinor: z.number().int().nonnegative(),
  taxMinor: z.number().int().nonnegative(),
  totalMinor: z.number().int().nonnegative(),
});

const orderReceiptSchema = z.object({
  orderId: z.string().uuid(),
  quoteId: z.string().uuid().nullable().optional(),
  status: z.enum(["CONFIRMED", "PENDING_HOLD", "HOLD_FAILED"]),
  pendingReason: z.string().nullable().optional(),
  subtotalMinor: z.number().int().nonnegative(),
  discountMinor: z.number().int().nonnegative(),
  shippingMinor: z.number().int().nonnegative(),
  taxMinor: z.number().int().nonnegative(),
  totalMinor: z.number().int().nonnegative(),
  taxBasisPoints: z.number().int().min(0).max(10_000),
  promoCode: z.string().nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  items: z.array(orderLineSchema),
  createdAt: z.string(),
});

const orderResponseSchema = z.object({
  order: orderReceiptSchema,
  duplicate: z.boolean(),
});

const roleListSchema = z.object({
  roles: z.array(z.string().regex(/^[A-Z][A-Z_]{0,31}$/)).min(1),
});

const syntheticSessionSchema = z.object({
  session: z.object({
    id: z.string().uuid(),
    role: z.string().regex(/^[A-Z][A-Z_]{0,31}$/),
    businessId: z.string().uuid().nullable().optional(),
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    expiresAt: z.string().datetime(),
  }),
});

const currentSyntheticSessionSchema = z.object({
  session: z.object({
    id: z.string().uuid(),
    role: z.string().regex(/^[A-Z][A-Z_]{0,31}$/),
    businessId: z.string().uuid().nullable().optional(),
    expiresAt: z.string().datetime(),
  }),
});

const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  requestId: z.string().nullable().optional(),
  details: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const quoteChangedLineSchema = z.object({
  productId: z.string().uuid(),
  previousUnitPriceMinor: z.number().int().nonnegative(),
  currentUnitPriceMinor: z.number().int().nonnegative(),
  previousPriceVersionId: z.string().uuid().optional(),
  currentPriceVersionId: z.string().uuid().optional(),
});

export const quoteChangedDetailsSchema = z.object({
  changedLines: z.array(quoteChangedLineSchema).min(1),
  refreshedQuote: quoteSchema,
});

export const cartItemRequestSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(20),
});

export type Product = z.infer<typeof productSchema>;
export type Business = z.infer<typeof businessSchema>;
export type PriceVersion = z.infer<typeof priceVersionSchema>;
export type MerchantOffer = z.infer<typeof merchantOfferSchema>;
export type PublishedOffer = z.infer<typeof publishedOfferSchema>;
export type CartItemRequest = z.infer<typeof cartItemRequestSchema>;
export type OrderQuote = z.infer<typeof quoteSchema>;
export type QuoteChangedLine = z.infer<typeof quoteChangedLineSchema>;
export type QuoteChangedDetails = z.infer<typeof quoteChangedDetailsSchema>;
export type OrderReceipt = z.infer<typeof orderReceiptSchema>;
export type SyntheticSession = z.infer<typeof syntheticSessionSchema>["session"];
export type CurrentSyntheticSession = z.infer<typeof currentSyntheticSessionSchema>["session"];
export type OrderRequest = {
  businessId?: string | null;
  quoteId?: string | null;
  items: CartItemRequest[];
  promoCode?: string;
};
export type UpsertOfferRequest = {
  sku: string;
  title: string;
  productId?: string | null;
  currency: string;
  unitPriceMinor: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
};
export type PublishOfferRequest = {
  currency?: string;
  unitPriceMinor?: number;
  effectiveFrom?: string;
  effectiveTo?: string | null;
};

export class CommerceApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown> | null;

  constructor(message: string, status: number, code: string, details: Record<string, unknown> | null = null) {
    super(message);
    this.name = "CommerceApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T extends z.ZodType>(path: string, schema: T, init: RequestInit = {}): Promise<z.output<T>> {
  const headers = new Headers(init.headers);
  headers.set("X-Request-ID", crypto.randomUUID());
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
  });
  const payload: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const parsedError = apiErrorSchema.safeParse(payload);
    const errorData = parsedError.success ? parsedError.data : null;
    throw new CommerceApiError(
      errorData?.message ?? "The request could not be completed",
      response.status,
      errorData?.code ?? "REQUEST_FAILED",
      errorData?.details ?? null,
    );
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new CommerceApiError("The server returned an invalid response", 502, "INVALID_RESPONSE");
  }

  return parsed.data;
}

export const commerceApi = {
  products: (signal?: AbortSignal) => request("/api/v1/products", productListSchema, { signal }),
  businesses: (signal?: AbortSignal) => request("/api/v2/businesses", businessListSchema, { signal }),
  publishedOffers: (businessId?: string, signal?: AbortSignal) => {
    const query = businessId ? `?businessId=${encodeURIComponent(businessId)}` : "";
    return request(`/api/v2/offers${query}`, publishedOfferListSchema, { cache: "no-store", signal });
  },
  merchantOffers: (token: string, signal?: AbortSignal) =>
    request("/api/v2/merchant/offers", merchantOfferListSchema, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal,
    }),
  upsertOffer: (
    offerId: string,
    ifMatch: string | null,
    token: string,
    body: UpsertOfferRequest,
    signal?: AbortSignal,
  ) =>
    request(`/api/v2/offers/${encodeURIComponent(offerId)}`, merchantOfferSchema, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(ifMatch ? { "If-Match": ifMatch } : {}),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal,
    }),
  publishOffer: (
    offerId: string,
    ifMatch: string | null,
    token: string,
    body?: PublishOfferRequest,
    signal?: AbortSignal,
  ) =>
    request(`/api/v2/offers/${encodeURIComponent(offerId)}/publish`, merchantOfferSchema, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(ifMatch ? { "If-Match": ifMatch } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      signal,
    }),
  closePriceVersion: (
    offerId: string,
    priceVersionId: string,
    ifMatch: string | null,
    token: string,
    effectiveTo: string,
    signal?: AbortSignal,
  ) =>
    request(
      `/api/v2/offers/${encodeURIComponent(offerId)}/price-versions/${encodeURIComponent(priceVersionId)}/close`,
      merchantOfferSchema,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          ...(ifMatch ? { "If-Match": ifMatch } : {}),
        },
        body: JSON.stringify({ effectiveTo }),
        cache: "no-store",
        signal,
      },
    ),
  syntheticRoles: (signal?: AbortSignal) =>
    request("/api/v1/sessions/roles", roleListSchema, { cache: "no-store", signal }),
  createSyntheticSession: async (role: string, signal?: AbortSignal) => {
    const response = await request("/api/v1/sessions", syntheticSessionSchema, {
      method: "POST",
      body: JSON.stringify({ role }),
      cache: "no-store",
      signal,
    });
    return response.session;
  },
  currentSyntheticSession: async (token: string, signal?: AbortSignal) => {
    const response = await request("/api/v1/sessions/current", currentSyntheticSessionSchema, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal,
    });
    return response.session;
  },
  revokeSyntheticSession: (token: string, signal?: AbortSignal) =>
    requestVoid("/api/v1/sessions/current", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal,
    }),
  quote: (body: OrderRequest, signal?: AbortSignal, sessionToken?: string | null) =>
    request("/api/v1/orders/quote", z.object({ quote: quoteSchema }), {
      method: "POST",
      headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : undefined,
      body: JSON.stringify(body),
      cache: "no-store",
      signal,
    }),
  createOrder: (
    body: OrderRequest,
    idempotencyKey: string,
    accessKey: string | null,
    sessionToken: string | null,
    signal?: AbortSignal,
  ) =>
    request("/api/v1/orders", orderResponseSchema, {
      method: "POST",
      headers: orderHeaders(idempotencyKey, accessKey, sessionToken),
      body: JSON.stringify(body),
      cache: "no-store",
      signal,
    }),
  order: (orderId: string, accessKey: string | null, sessionToken: string | null, signal?: AbortSignal) =>
    request(`/api/v1/orders/${encodeURIComponent(orderId)}`, orderResponseSchema, {
      headers: orderHeaders(null, accessKey, sessionToken),
      cache: "no-store",
      signal,
    }),
};

function orderHeaders(
  idempotencyKey: string | null,
  accessKey: string | null,
  sessionToken: string | null,
): HeadersInit {
  return {
    ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    ...(accessKey ? { "X-Order-Access-Key": accessKey } : {}),
    ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
  };
}

async function requestVoid(path: string, init: RequestInit = {}): Promise<void> {
  const headers = new Headers(init.headers);
  headers.set("X-Request-ID", crypto.randomUUID());
  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
  });
  if (response.ok) return;

  const payload: unknown = await response.json().catch(() => undefined);
  const parsedError = apiErrorSchema.safeParse(payload);
  throw new CommerceApiError(
    parsedError.success ? parsedError.data.message : "The request could not be completed",
    response.status,
    parsedError.success ? parsedError.data.code : "REQUEST_FAILED",
    parsedError.success ? (parsedError.data.details ?? null) : null,
  );
}
