import { Router } from "express";
import { cartItemInputSchema, updateCartItemSchema } from "@greennest/shared";
import { BadRequestError, ConflictError, NotFoundError } from "../lib/errors.js";
import { requireParam } from "../lib/params.js";
import { prisma } from "../lib/prisma.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import {
  clearGuestCartCookie,
  getGuestTokenHash,
  issueGuestCartCookie,
} from "../middleware/guest-cart.js";
import { validateBody } from "../middleware/validate.js";

export const cartRouter = Router();

function computeCartTotals(
  items: Array<{
    id: string;
    productId: string;
    variantId: string | null;
    quantity: number;
    product: {
      id: string;
      name: string;
      slug: string;
      pricePaisa: number;
      discountPricePaisa: number | null;
      stock: number;
      reservedStock: number;
      hasVariants: boolean;
      images: Array<{ url: string; altText: string | null }>;
    };
    variant: {
      id: string;
      label: string;
      pricePaisa: number;
      discountPricePaisa: number | null;
      stock: number;
      reservedStock: number;
    } | null;
  }>,
) {
  let subtotalPaisa = 0;
  let discountTotalPaisa = 0;

  const formattedItems = items.map((item) => {
    const unitPricePaisa = item.variant
      ? item.variant.pricePaisa
      : item.product.pricePaisa;
    const effectiveUnitPaisa = item.variant
      ? (item.variant.discountPricePaisa ?? item.variant.pricePaisa)
      : (item.product.discountPricePaisa ?? item.product.pricePaisa);
    const unitDiscountPaisa = Math.max(0, unitPricePaisa - effectiveUnitPaisa);
    const availableStock = item.variant
      ? Math.max(0, item.variant.stock - item.variant.reservedStock)
      : Math.max(0, item.product.stock - item.product.reservedStock);

    subtotalPaisa += unitPricePaisa * item.quantity;
    discountTotalPaisa += unitDiscountPaisa * item.quantity;

    return {
      id: item.id,
      productId: item.productId,
      variantId: item.variantId,
      quantity: item.quantity,
      name: item.product.name,
      slug: item.product.slug,
      variantLabel: item.variant?.label ?? null,
      imageUrl: item.product.images[0]?.url ?? null,
      unitPricePaisa,
      effectiveUnitPaisa,
      lineTotalPaisa: effectiveUnitPaisa * item.quantity,
      availableStock,
    };
  });

  return {
    items: formattedItems,
    itemCount: formattedItems.reduce((acc, i) => acc + i.quantity, 0),
    subtotalPaisa,
    discountTotalPaisa,
    netSubtotalPaisa: subtotalPaisa - discountTotalPaisa,
  };
}

async function findActiveCart(userId: string | null, guestTokenHash: string | null) {
  if (userId) {
    return prisma.cart.findUnique({
      where: { userId },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            product: {
              include: {
                images: {
                  orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                  take: 1,
                },
              },
            },
            variant: true,
          },
        },
      },
    });
  }

  if (guestTokenHash) {
    return prisma.cart.findUnique({
      where: { guestTokenHash },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            product: {
              include: {
                images: {
                  orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                  take: 1,
                },
              },
            },
            variant: true,
          },
        },
      },
    });
  }

  return null;
}

cartRouter.get("/", optionalAuth, async (req, res) => {
  const userId = req.authUser?.id ?? null;
  const guestTokenHash = getGuestTokenHash(req);
  const cart = await findActiveCart(userId, guestTokenHash);

  res.json({
    success: true,
    data: computeCartTotals(cart?.items ?? []),
  });
});

cartRouter.post(
  "/items",
  optionalAuth,
  validateBody(cartItemInputSchema),
  async (req, res) => {
    const { productId, variantId, quantity } = req.body as ReturnType<
      typeof cartItemInputSchema.parse
    >;
    const userId = req.authUser?.id ?? null;

    const product = await prisma.product.findFirst({
      where: { id: productId, isPublished: true },
      include: { variants: { where: { isActive: true } } },
    });
    if (!product) {
      throw new NotFoundError("Product not found.");
    }

    let availableStock = Math.max(0, product.stock - product.reservedStock);
    let resolvedVariantId: string | null = null;

    if (product.hasVariants) {
      if (!variantId) {
        throw new BadRequestError("Please select a product variant.");
      }
      const variant = product.variants.find((v) => v.id === variantId);
      if (!variant) {
        throw new NotFoundError("Selected variant not found.");
      }
      resolvedVariantId = variant.id;
      availableStock = Math.max(0, variant.stock - variant.reservedStock);
    }

    if (availableStock <= 0) {
      throw new ConflictError("This item is currently out of stock.", "OUT_OF_STOCK");
    }

    let guestTokenHash = getGuestTokenHash(req);
    let cartId: string;

    if (userId) {
      const cart = await prisma.cart.upsert({
        where: { userId },
        update: {},
        create: { userId },
      });
      cartId = cart.id;
    } else {
      if (!guestTokenHash) {
        guestTokenHash = issueGuestCartCookie(res);
      }
      const cart = await prisma.cart.upsert({
        where: { guestTokenHash },
        update: { expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
        create: {
          guestTokenHash,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      cartId = cart.id;
    }

    const existingItem = await prisma.cartItem.findFirst({
      where: {
        cartId,
        productId,
        variantId: resolvedVariantId,
      },
    });

    const nextQuantity = Math.min(availableStock, (existingItem?.quantity ?? 0) + quantity);
    if (nextQuantity <= 0) {
      throw new ConflictError("Insufficient stock available.");
    }

    if (existingItem) {
      await prisma.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: nextQuantity },
      });
    } else {
      await prisma.cartItem.create({
        data: {
          cartId,
          productId,
          variantId: resolvedVariantId,
          quantity: nextQuantity,
        },
      });
    }

    const updated = await findActiveCart(userId, guestTokenHash);
    res.status(201).json({
      success: true,
      data: computeCartTotals(updated?.items ?? []),
    });
  },
);

cartRouter.patch(
  "/items/:itemId",
  optionalAuth,
  validateBody(updateCartItemSchema),
  async (req, res) => {
    const { quantity } = req.body as ReturnType<typeof updateCartItemSchema.parse>;
    const userId = req.authUser?.id ?? null;
    const guestTokenHash = getGuestTokenHash(req);

    const cart = await findActiveCart(userId, guestTokenHash);
    if (!cart) {
      throw new NotFoundError("Cart not found.");
    }

    const itemId = requireParam(req, "itemId");
  const item = cart.items.find((i) => i.id === itemId);
    if (!item) {
      throw new NotFoundError("Cart item not found.");
    }

    if (quantity === 0) {
      await prisma.cartItem.delete({ where: { id: item.id } });
    } else {
      const available = item.variant
        ? Math.max(0, item.variant.stock - item.variant.reservedStock)
        : Math.max(0, item.product.stock - item.product.reservedStock);

      if (available <= 0) {
        await prisma.cartItem.delete({ where: { id: item.id } });
        throw new ConflictError("Item is out of stock and was removed from your cart.");
      }

      await prisma.cartItem.update({
        where: { id: item.id },
        data: { quantity: Math.min(quantity, available) },
      });
    }

    const updated = await findActiveCart(userId, guestTokenHash);
    res.json({
      success: true,
      data: computeCartTotals(updated?.items ?? []),
    });
  },
);

cartRouter.delete("/items/:itemId", optionalAuth, async (req, res) => {
  const userId = req.authUser?.id ?? null;
  const guestTokenHash = getGuestTokenHash(req);
  const cart = await findActiveCart(userId, guestTokenHash);
  if (!cart) {
    throw new NotFoundError("Cart not found.");
  }

  const itemId = requireParam(req, "itemId");
  const item = cart.items.find((i) => i.id === itemId);
  if (!item) {
    throw new NotFoundError("Cart item not found.");
  }

  await prisma.cartItem.delete({ where: { id: item.id } });

  const updated = await findActiveCart(userId, guestTokenHash);
  res.json({
    success: true,
    data: computeCartTotals(updated?.items ?? []),
  });
});

cartRouter.post("/merge", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;
  const guestTokenHash = getGuestTokenHash(req);

  if (!guestTokenHash) {
    const existing = await findActiveCart(userId, null);
    res.json({
      success: true,
      data: computeCartTotals(existing?.items ?? []),
    });
    return;
  }

  await prisma.$transaction(async (tx) => {
    const guestCart = await tx.cart.findUnique({
      where: { guestTokenHash },
      include: {
        items: {
          include: { product: true, variant: true },
        },
      },
    });

    if (!guestCart || guestCart.items.length === 0) {
      if (guestCart) {
        await tx.cart.delete({ where: { id: guestCart.id } });
      }
      return;
    }

    const userCart = await tx.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });

    for (const guestItem of guestCart.items) {
      const available = guestItem.variant
        ? Math.max(0, guestItem.variant.stock - guestItem.variant.reservedStock)
        : Math.max(0, guestItem.product.stock - guestItem.product.reservedStock);

      if (available <= 0 || !guestItem.product.isPublished) {
        continue;
      }

      const existing = await tx.cartItem.findFirst({
        where: {
          cartId: userCart.id,
          productId: guestItem.productId,
          variantId: guestItem.variantId,
        },
      });

      const mergedQty = Math.min(
        available,
        (existing?.quantity ?? 0) + guestItem.quantity,
      );

      if (existing) {
        await tx.cartItem.update({
          where: { id: existing.id },
          data: { quantity: mergedQty },
        });
      } else {
        await tx.cartItem.create({
          data: {
            cartId: userCart.id,
            productId: guestItem.productId,
            variantId: guestItem.variantId,
            quantity: mergedQty,
          },
        });
      }
    }

    await tx.cart.delete({ where: { id: guestCart.id } });
  });

  clearGuestCartCookie(res);
  const merged = await findActiveCart(userId, null);
  res.json({
    success: true,
    data: computeCartTotals(merged?.items ?? []),
  });
});
