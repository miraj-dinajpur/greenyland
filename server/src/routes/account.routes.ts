import { Router } from "express";
import { z } from "zod";
import {
  addressInputSchema,
  bdPhoneSchema,
  reviewInputSchema,
} from "@greennest/shared";
import { ConflictError, NotFoundError } from "../lib/errors.js";
import { requireParam } from "../lib/params.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";

export const accountRouter = Router();

accountRouter.use(requireAuth);

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: bdPhoneSchema.optional().nullable(),
  image: z.string().url().optional().nullable(),
});

accountRouter.get("/profile", async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.authUser!.id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      image: true,
      role: true,
      createdAt: true,
    },
  });
  if (!user) throw new NotFoundError("User not found.");
  res.json({ success: true, data: user });
});

accountRouter.patch(
  "/profile",
  validateBody(profileUpdateSchema),
  async (req, res) => {
    const body = req.body as ReturnType<typeof profileUpdateSchema.parse>;
    const updated = await prisma.user.update({
      where: { id: req.authUser!.id },
      data: {
        name: body.name,
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.image !== undefined ? { image: body.image } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        image: true,
        role: true,
      },
    });
    res.json({ success: true, data: updated });
  },
);

accountRouter.get("/addresses", async (req, res) => {
  const addresses = await prisma.address.findMany({
    where: { userId: req.authUser!.id },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
  res.json({ success: true, data: addresses });
});

accountRouter.post(
  "/addresses",
  validateBody(addressInputSchema),
  async (req, res) => {
    const data = req.body as ReturnType<typeof addressInputSchema.parse>;
    const userId = req.authUser!.id;

    const address = await prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.address.updateMany({
          where: { userId },
          data: { isDefault: false },
        });
      }
      const existingCount = await tx.address.count({ where: { userId } });
      return tx.address.create({
        data: {
          ...data,
          userId,
          isDefault: data.isDefault || existingCount === 0,
        },
      });
    });

    res.status(201).json({ success: true, data: address });
  },
);

accountRouter.patch(
  "/addresses/:id",
  validateBody(addressInputSchema),
  async (req, res) => {
    const data = req.body as ReturnType<typeof addressInputSchema.parse>;
    const userId = req.authUser!.id;
    const addressId = requireParam(req, "id");

    const existing = await prisma.address.findFirst({
      where: { id: addressId, userId },
    });
    if (!existing) throw new NotFoundError("Address not found.");

    const updated = await prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.address.updateMany({
          where: { userId },
          data: { isDefault: false },
        });
      }
      return tx.address.update({
        where: { id: existing.id },
        data,
      });
    });

    res.json({ success: true, data: updated });
  },
);

accountRouter.delete("/addresses/:id", async (req, res) => {
  const addressId = requireParam(req, "id");
  const existing = await prisma.address.findFirst({
    where: { id: addressId, userId: req.authUser!.id },
  });
  if (!existing) throw new NotFoundError("Address not found.");
  await prisma.address.delete({ where: { id: existing.id } });
  res.json({ success: true, data: { deleted: true } });
});

accountRouter.get("/wishlist", async (req, res) => {
  const items = await prisma.wishlistItem.findMany({
    where: { userId: req.authUser!.id },
    orderBy: { createdAt: "desc" },
    include: {
      product: {
        include: {
          category: { select: { name: true, slug: true } },
          images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
          variants: { where: { isActive: true }, orderBy: { pricePaisa: "asc" } },
        },
      },
    },
  });
  res.json({ success: true, data: items });
});

accountRouter.post("/wishlist/:productId", async (req, res) => {
  const productId = requireParam(req, "productId");
  const product = await prisma.product.findFirst({
    where: { id: productId, isPublished: true },
  });
  if (!product) throw new NotFoundError("Product not found.");

  const item = await prisma.wishlistItem.upsert({
    where: {
      userId_productId: {
        userId: req.authUser!.id,
        productId: product.id,
      },
    },
    update: {},
    create: {
      userId: req.authUser!.id,
      productId: product.id,
    },
  });
  res.status(201).json({ success: true, data: item });
});

accountRouter.delete("/wishlist/:productId", async (req, res) => {
  const productId = requireParam(req, "productId");
  await prisma.wishlistItem.deleteMany({
    where: {
      userId: req.authUser!.id,
      productId,
    },
  });
  res.json({ success: true, data: { removed: true } });
});

accountRouter.post(
  "/reviews",
  validateBody(reviewInputSchema),
  async (req, res) => {
    const { productId, rating, comment } = req.body as ReturnType<
      typeof reviewInputSchema.parse
    >;
    const userId = req.authUser!.id;

    // Only allow verified purchasers whose order was delivered
    const deliveredOrder = await prisma.order.findFirst({
      where: {
        userId,
        status: "DELIVERED",
        items: { some: { productId } },
      },
      orderBy: { placedAt: "desc" },
    });

    if (!deliveredOrder) {
      throw new ConflictError(
        "Only customers who have received this product in a delivered order can submit a review.",
      );
    }

    const existing = await prisma.review.findUnique({
      where: { productId_userId: { productId, userId } },
    });
    if (existing) {
      throw new ConflictError("You have already reviewed this product.");
    }

    const review = await prisma.review.create({
      data: {
        productId,
        userId,
        orderId: deliveredOrder.id,
        rating,
        comment,
        isApproved: true,
      },
    });

    res.status(201).json({ success: true, data: review });
  },
);
