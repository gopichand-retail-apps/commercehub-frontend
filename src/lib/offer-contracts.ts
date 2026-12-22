import { z } from "zod";

const priceVersionSchema = z.object({
  id: z.string().uuid(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  unitPriceMinor: z.number().int().nonnegative(),
  effectiveFrom: z.string(),
  effectiveTo: z.string().nullable(),
});

export const merchantOfferSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  productId: z.string().uuid().nullable(),
  sku: z.string(),
  title: z.string(),
  state: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  version: z.number().int().positive(),
  priceVersions: z.array(priceVersionSchema),
});

export const merchantOfferListSchema = z.object({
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

export const publishedOfferListSchema = z.object({
  offers: z.array(publishedOfferSchema),
});

const businessSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  stockAuthority: z.enum(["LOCAL", "EXTERNAL"]),
});

export const businessListSchema = z.object({
  businesses: z.array(businessSchema),
});

export type Business = z.infer<typeof businessSchema>;
export type PriceVersion = z.infer<typeof priceVersionSchema>;
export type MerchantOffer = z.infer<typeof merchantOfferSchema>;
export type PublishedOffer = z.infer<typeof publishedOfferSchema>;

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
