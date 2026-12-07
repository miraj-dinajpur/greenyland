import { Router } from "express";
import { productQuerySchema } from "@greennest/shared";
import { NotFoundError } from "../lib/errors.js";
import { requireParam } from "../lib/params.js";
import { prisma } from "../lib/prisma.js";
import { validateQuery } from "../middleware/validate.js";

export const catalogRouter = Router();

catalogRouter.get("/store-config", async (_req, res) => {
  const [settings, shippingZones] = await Promise.all([
    prisma.storeSettings.findUnique({
      where: { id: "default" },
      select: {
        brandName: true,
        supportEmail: true,
        supportPhone: true,
        businessAddress: true,
        bkashNumber: true,
        bkashInstructions: true,
        nagadNumber: true,
        nagadInstructions: true,
        isBkashEnabled: true,
        isNagadEnabled: true,
        isCodEnabled: true,
      },
    }),
    prisma.shippingZone.findMany({
      where: { isActive: true },
      orderBy: { chargePaisa: "asc" },
    }),
  ]);

  res.json({
    success: true,
    data: { settings, shippingZones },
  });
});

catalogRouter.get("/categories", async (_req, res) => {
  const categories = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      _count: {
        select: {
          products: {
            where: { isPublished: true },
          },
        },
      },
    },
  });

  res.json({ success: true, data: categories });
});

catalogRouter.get(
  "/products",
  validateQuery(productQuerySchema),
  async (_req, res) => {
    const q = res.locals.validatedQuery as ReturnType<typeof productQuerySchema.parse>;

    const where: Record<string, unknown> = {
      isPublished: true,
    };

    if (q.search) {
      where.OR = [
        { name: { contains: q.search, mode: "insensitive" } },
        { botanicalName: { contains: q.search, mode: "insensitive" } },
        { description: { contains: q.search, mode: "insensitive" } },
      ];
    }

    if (q.category) {
      where.category = { slug: q.category, isActive: true };
    }

    if (q.featured !== undefined) {
      where.isFeatured = q.featured;
    }

    if (q.minPricePaisa !== undefined || q.maxPricePaisa !== undefined) {
      where.pricePaisa = {
        ...(q.minPricePaisa !== undefined ? { gte: q.minPricePaisa } : {}),
        ...(q.maxPricePaisa !== undefined ? { lte: q.maxPricePaisa } : {}),
      };
    }

    if (q.inStock) {
      where.OR = [
        { hasVariants: false, stock: { gt: 0 } },
        { hasVariants: true, variants: { some: { isActive: true, stock: { gt: 0 } } } },
      ];
    }

    const orderBy =
      q.sort === "price_asc"
        ? [{ pricePaisa: "asc" as const }]
        : q.sort === "price_desc"
          ? [{ pricePaisa: "desc" as const }]
          : q.sort === "bestselling"
            ? [{ orderItems: { _count: "desc" as const } }, { createdAt: "desc" as const }]
            : [{ createdAt: "desc" as const }];

    const skip = (q.page - 1) * q.limit;

    const [total, items] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy,
        skip,
        take: q.limit,
        include: {
          category: { select: { id: true, name: true, slug: true } },
          images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
          variants: {
            where: { isActive: true },
            orderBy: { pricePaisa: "asc" },
          },
          _count: {
            select: {
              reviews: { where: { isApproved: true } },
              orderItems: true,
            },
          },
        },
      }),
    ]);

    res.json({
      success: true,
      data: {
        items,
        pagination: {
          page: q.page,
          limit: q.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / q.limit)),
        },
      },
    });
  },
);

catalogRouter.get("/products/:slug", async (req, res) => {
  const slug = requireParam(req, "slug");
  const product = await prisma.product.findFirst({
    where: {
      slug,
      isPublished: true,
    },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
      variants: {
        where: { isActive: true },
        orderBy: { pricePaisa: "asc" },
      },
      reviews: {
        where: { isApproved: true },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: {
          user: { select: { id: true, name: true, image: true } },
        },
      },
    },
  });

  if (!product) {
    throw new NotFoundError("Product not found.");
  }

  const salesCount = await prisma.orderItem.count({
    where: {
      productId: product.id,
      order: { status: { in: ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"] } },
    },
  });

  res.json({
    success: true,
    data: {
      ...product,
      realSalesCount: salesCount,
    },
  });
});

catalogRouter.get("/reviews/recent", async (_req, res) => {
  const reviews = await prisma.review.findMany({
    where: { isApproved: true },
    orderBy: { createdAt: "desc" },
    take: 6,
    include: {
      user: { select: { name: true, image: true } },
      product: { select: { name: true, slug: true } },
    },
  });

  res.json({ success: true, data: reviews });
});
