import { z } from "zod";
import { paisaSchema, positivePaisaSchema, slugSchema } from "./common.js";

export const productQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(12),
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  minPricePaisa: z.coerce.number().int().nonnegative().optional(),
  maxPricePaisa: z.coerce.number().int().nonnegative().optional(),
  inStock: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  featured: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  sort: z
    .enum(["newest", "price_asc", "price_desc", "bestselling"])
    .default("newest"),
});

export const categoryInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slugSchema,
  description: z.string().trim().max(600).optional().nullable(),
  imageUrl: z.string().url().optional().nullable(),
  imagePublicId: z.string().trim().max(255).optional().nullable(),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

export const productVariantInputSchema = z.object({
  id: z.string().cuid().optional(),
  sku: z.string().trim().min(2).max(64),
  label: z.string().trim().min(1).max(120),
  plantSize: z.string().trim().max(60).optional().nullable(),
  height: z.string().trim().max(60).optional().nullable(),
  potSize: z.string().trim().max(60).optional().nullable(),
  potMaterial: z.string().trim().max(60).optional().nullable(),
  pricePaisa: positivePaisaSchema,
  discountPricePaisa: positivePaisaSchema.optional().nullable(),
  stock: z.number().int().nonnegative().default(0),
  isActive: z.boolean().default(true),
});

export const productImageInputSchema = z.object({
  url: z.string().url(),
  publicId: z.string().trim().min(1).max(255),
  altText: z.string().trim().max(200).optional().nullable(),
  sortOrder: z.number().int().nonnegative().default(0),
  isPrimary: z.boolean().default(false),
});

export const productInputSchema = z
  .object({
    categoryId: z.string().min(1),
    name: z.string().trim().min(2).max(160),
    slug: slugSchema,
    sku: z.string().trim().min(2).max(64),
    description: z.string().trim().min(10).max(8000),
    pricePaisa: positivePaisaSchema,
    discountPricePaisa: positivePaisaSchema.optional().nullable(),
    stock: paisaSchema.default(0),
    hasVariants: z.boolean().default(false),
    isPublished: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
    isLivePlant: z.boolean().default(true),
    botanicalName: z.string().trim().max(160).optional().nullable(),
    sunlight: z.string().trim().max(200).optional().nullable(),
    watering: z.string().trim().max(400).optional().nullable(),
    soilType: z.string().trim().max(300).optional().nullable(),
    fertilizer: z.string().trim().max(400).optional().nullable(),
    careInstructions: z.string().trim().max(4000).optional().nullable(),
    images: z.array(productImageInputSchema).max(10).default([]),
    variants: z.array(productVariantInputSchema).max(30).default([]),
  })
  .refine(
    (data) =>
      data.discountPricePaisa == null ||
      data.discountPricePaisa < data.pricePaisa,
    {
      message: "Discount price must be lower than the regular price.",
      path: ["discountPricePaisa"],
    },
  );
