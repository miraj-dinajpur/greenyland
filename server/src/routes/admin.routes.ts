import { Router } from "express";
import {
  adminCancelOrderSchema,
  adminCollectCodPaymentSchema,
  adminRejectPaymentSchema,
  adminRefundPaymentSchema,
  adminUpdateOrderStatusSchema,
  adminVerifyMfsPaymentSchema,
  categoryInputSchema,
  createReturnSchema,
  productInputSchema,
  shippingZoneInputSchema,
  stockAdjustmentSchema,
  storeSettingsInputSchema,
} from "@greennest/shared";
import { BadRequestError, ConflictError, NotFoundError } from "../lib/errors.js";
import { requireParam } from "../lib/params.js";
import { prisma } from "../lib/prisma.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import {
  deleteCloudinaryImage,
  imageUploadMiddleware,
  uploadImageBuffer,
} from "../services/cloudinary.service.js";
import { sendOrderStatusEmail, sendPaymentStatusEmail } from "../services/email.service.js";
import {
  commitReservedStockTx,
  releaseReservedStockTx,
  restoreCommittedStockTx,
} from "../services/inventory.service.js";
import {
  collectCodPayment,
  refundPayment,
  rejectMfsPayment,
  verifyMfsPaymentAndConfirmOrder,
} from "../services/payment.service.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get("/dashboard", async (_req, res) => {
  const settings = await prisma.storeSettings.findUnique({
    where: { id: "default" },
  });
  const threshold = settings?.lowStockThreshold ?? 5;

  const [
    totalOrders,
    totalProducts,
    totalCustomers,
    pendingOrdersCount,
    pendingVerificationCount,
    revenueRows,
    lowStockProducts,
    recentOrders,
  ] = await Promise.all([
    prisma.order.count(),
    prisma.product.count(),
    prisma.user.count({ where: { role: "CUSTOMER" } }),
    prisma.order.count({ where: { status: "PENDING" } }),
    prisma.payment.count({ where: { status: "PENDING_VERIFICATION" } }),
    prisma.$queryRaw<
      Array<{
        gross_verified_paisa: bigint | number | null;
        total_refunds_paisa: bigint | number | null;
      }>
    >`
      SELECT
        COALESCE(SUM(CASE WHEN "verifiedAt" IS NOT NULL THEN COALESCE("receivedAmountPaisa", 0) ELSE 0 END), 0) AS gross_verified_paisa,
        COALESCE(SUM("refundedAmountPaisa"), 0) AS total_refunds_paisa
      FROM "Payment"
    `,
    prisma.product.findMany({
      where: {
        OR: [
          { hasVariants: false, stock: { lte: threshold } },
          { hasVariants: true, variants: { some: { isActive: true, stock: { lte: threshold } } } },
        ],
      },
      select: {
        id: true,
        name: true,
        slug: true,
        sku: true,
        stock: true,
        reservedStock: true,
        hasVariants: true,
        variants: {
          where: { isActive: true, stock: { lte: threshold } },
          select: { id: true, label: true, sku: true, stock: true, reservedStock: true },
        },
      },
      take: 15,
    }),
    prisma.order.findMany({
      orderBy: { placedAt: "desc" },
      take: 8,
      include: {
        user: { select: { name: true, email: true } },
        payments: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
  ]);

  const grossVerifiedCollectionsPaisa = Number(revenueRows[0]?.gross_verified_paisa ?? 0);
  const totalRefundsPaisa = Number(revenueRows[0]?.total_refunds_paisa ?? 0);
  const netCollectedRevenuePaisa = grossVerifiedCollectionsPaisa - totalRefundsPaisa;

  res.json({
    success: true,
    data: {
      totalOrders,
      totalProducts,
      totalCustomers,
      pendingOrdersCount,
      pendingVerificationCount,
      revenue: {
        grossVerifiedCollectionsPaisa,
        totalRefundsPaisa,
        netCollectedRevenuePaisa,
      },
      lowStockThreshold: threshold,
      lowStockProducts,
      recentOrders,
    },
  });
});

// ---------------------------------------------------------------------------
// Categories CRUD
// ---------------------------------------------------------------------------
adminRouter.get("/categories", async (_req, res) => {
  const categories = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { products: true } } },
  });
  res.json({ success: true, data: categories });
});

adminRouter.post(
  "/categories",
  validateBody(categoryInputSchema),
  async (req, res) => {
    const data = req.body as ReturnType<typeof categoryInputSchema.parse>;
    const created = await prisma.category.create({ data });
    await prisma.auditLog.create({
      data: {
        actorId: req.authUser!.id,
        action: "CATEGORY_CREATED",
        entityType: "Category",
        entityId: created.id,
        metadata: { name: created.name, slug: created.slug },
      },
    });
    res.status(201).json({ success: true, data: created });
  },
);

adminRouter.patch(
  "/categories/:id",
  validateBody(categoryInputSchema.partial()),
  async (req, res) => {
    const categoryId = requireParam(req, "id");
    const data = req.body as Partial<ReturnType<typeof categoryInputSchema.parse>>;
    const updated = await prisma.category.update({
      where: { id: categoryId },
      data,
    });
    res.json({ success: true, data: updated });
  },
);

adminRouter.delete("/categories/:id", async (req, res) => {
  const categoryId = requireParam(req, "id");
  const count = await prisma.product.count({
    where: { categoryId },
  });
  if (count > 0) {
    throw new ConflictError("Cannot delete a category that still has products.");
  }
  await prisma.category.delete({ where: { id: categoryId } });
  res.json({ success: true, data: { deleted: true } });
});

// ---------------------------------------------------------------------------
// Cloudinary Image Upload
// ---------------------------------------------------------------------------
adminRouter.post(
  "/uploads/image",
  imageUploadMiddleware.single("file"),
  async (req, res) => {
    if (!req.file) {
      throw new BadRequestError("Image file is required.");
    }
    const uploaded = await uploadImageBuffer(req.file.buffer);
    res.status(201).json({ success: true, data: uploaded });
  },
);

adminRouter.delete("/uploads/image", async (req, res) => {
  const publicId = typeof req.body?.publicId === "string" ? req.body.publicId : "";
  if (!publicId) throw new BadRequestError("publicId is required.");
  await deleteCloudinaryImage(publicId);
  res.json({ success: true, data: { deleted: true } });
});

// ---------------------------------------------------------------------------
// Products & Variants CRUD
// ---------------------------------------------------------------------------
adminRouter.get("/products", async (_req, res) => {
  const products = await prisma.product.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      category: { select: { id: true, name: true } },
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
      variants: { orderBy: { pricePaisa: "asc" } },
    },
  });
  res.json({ success: true, data: products });
});

adminRouter.post(
  "/products",
  validateBody(productInputSchema),
  async (req, res) => {
    const body = req.body as ReturnType<typeof productInputSchema.parse>;
    const created = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          categoryId: body.categoryId,
          name: body.name,
          slug: body.slug,
          sku: body.sku,
          description: body.description,
          pricePaisa: body.pricePaisa,
          discountPricePaisa: body.discountPricePaisa ?? null,
          stock: body.hasVariants ? 0 : body.stock,
          hasVariants: body.hasVariants,
          isPublished: body.isPublished,
          isFeatured: body.isFeatured,
          isLivePlant: body.isLivePlant,
          botanicalName: body.botanicalName ?? null,
          sunlight: body.sunlight ?? null,
          watering: body.watering ?? null,
          soilType: body.soilType ?? null,
          fertilizer: body.fertilizer ?? null,
          careInstructions: body.careInstructions ?? null,
          images: {
            create: body.images.map((img, idx) => ({
              url: img.url,
              publicId: img.publicId,
              altText: img.altText ?? body.name,
              sortOrder: img.sortOrder ?? idx,
              isPrimary: idx === 0 ? true : img.isPrimary,
            })),
          },
          variants: body.hasVariants
            ? {
                create: body.variants.map((v) => ({
                  sku: v.sku,
                  label: v.label,
                  plantSize: v.plantSize ?? null,
                  height: v.height ?? null,
                  potSize: v.potSize ?? null,
                  potMaterial: v.potMaterial ?? null,
                  pricePaisa: v.pricePaisa,
                  discountPricePaisa: v.discountPricePaisa ?? null,
                  stock: v.stock,
                  isActive: v.isActive,
                })),
              }
            : undefined,
        },
        include: { images: true, variants: true },
      });

      await tx.auditLog.create({
        data: {
          actorId: req.authUser!.id,
          action: "PRODUCT_CREATED",
          entityType: "Product",
          entityId: product.id,
          metadata: { name: product.name, sku: product.sku },
        },
      });

      return product;
    });

    res.status(201).json({ success: true, data: created });
  },
);

adminRouter.patch(
  "/products/:id",
  validateBody(productInputSchema),
  async (req, res) => {
    const productId = requireParam(req, "id");
    const body = req.body as ReturnType<typeof productInputSchema.parse>;

    const existing = await prisma.product.findUnique({
      where: { id: productId },
      include: { images: true, variants: true },
    });
    if (!existing) throw new NotFoundError("Product not found.");

    const updated = await prisma.$transaction(async (tx) => {
      await tx.productImage.deleteMany({ where: { productId } });

      // Update variants safely without deleting variants referenced by active carts/orders unless inactive
      const incomingIds = new Set(body.variants.map((v) => v.id).filter(Boolean));
      for (const oldVariant of existing.variants) {
        if (!incomingIds.has(oldVariant.id)) {
          await tx.productVariant.update({
            where: { id: oldVariant.id },
            data: { isActive: false },
          });
        }
      }

      for (const v of body.variants) {
        if (v.id) {
          await tx.productVariant.update({
            where: { id: v.id },
            data: {
              sku: v.sku,
              label: v.label,
              plantSize: v.plantSize ?? null,
              height: v.height ?? null,
              potSize: v.potSize ?? null,
              potMaterial: v.potMaterial ?? null,
              pricePaisa: v.pricePaisa,
              discountPricePaisa: v.discountPricePaisa ?? null,
              stock: v.stock,
              isActive: v.isActive,
            },
          });
        } else {
          await tx.productVariant.create({
            data: {
              productId,
              sku: v.sku,
              label: v.label,
              plantSize: v.plantSize ?? null,
              height: v.height ?? null,
              potSize: v.potSize ?? null,
              potMaterial: v.potMaterial ?? null,
              pricePaisa: v.pricePaisa,
              discountPricePaisa: v.discountPricePaisa ?? null,
              stock: v.stock,
              isActive: v.isActive,
            },
          });
        }
      }

      const product = await tx.product.update({
        where: { id: productId },
        data: {
          categoryId: body.categoryId,
          name: body.name,
          slug: body.slug,
          sku: body.sku,
          description: body.description,
          pricePaisa: body.pricePaisa,
          discountPricePaisa: body.discountPricePaisa ?? null,
          stock: body.hasVariants ? 0 : body.stock,
          hasVariants: body.hasVariants,
          isPublished: body.isPublished,
          isFeatured: body.isFeatured,
          isLivePlant: body.isLivePlant,
          botanicalName: body.botanicalName ?? null,
          sunlight: body.sunlight ?? null,
          watering: body.watering ?? null,
          soilType: body.soilType ?? null,
          fertilizer: body.fertilizer ?? null,
          careInstructions: body.careInstructions ?? null,
          images: {
            create: body.images.map((img, idx) => ({
              url: img.url,
              publicId: img.publicId,
              altText: img.altText ?? body.name,
              sortOrder: img.sortOrder ?? idx,
              isPrimary: idx === 0 ? true : img.isPrimary,
            })),
          },
        },
        include: { images: true, variants: true },
      });

      await tx.auditLog.create({
        data: {
          actorId: req.authUser!.id,
          action: "PRODUCT_UPDATED",
          entityType: "Product",
          entityId: product.id,
          metadata: { name: product.name, sku: product.sku },
        },
      });

      return product;
    });

    res.json({ success: true, data: updated });
  },
);

adminRouter.delete("/products/:id", async (req, res) => {
  const productId = requireParam(req, "id");

  const orderCount = await prisma.orderItem.count({ where: { productId } });
  if (orderCount > 0) {
    // Unpublish instead of hard-deleting if historical orders exist
    await prisma.product.update({
      where: { id: productId },
      data: { isPublished: false },
    });
    res.json({
      success: true,
      data: { archived: true, message: "Product unpublished to preserve historical orders." },
    });
    return;
  }

  const product = await prisma.product.findUnique({
    where: { id: productId },
    include: { images: true },
  });
  if (!product) throw new NotFoundError("Product not found.");

  await prisma.product.delete({ where: { id: productId } });
  for (const img of product.images) {
    await deleteCloudinaryImage(img.publicId);
  }
  res.json({ success: true, data: { deleted: true } });
});

// ---------------------------------------------------------------------------
// Inventory Adjustments & Ledger
// ---------------------------------------------------------------------------
adminRouter.get("/inventory/movements", async (_req, res) => {
  const movements = await prisma.stockMovement.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      product: { select: { name: true, sku: true } },
      variant: { select: { label: true, sku: true } },
      performedBy: { select: { name: true, email: true } },
    },
  });
  res.json({ success: true, data: movements });
});

adminRouter.post(
  "/inventory/adjust",
  validateBody(stockAdjustmentSchema),
  async (req, res) => {
    const body = req.body as ReturnType<typeof stockAdjustmentSchema.parse>;

    const result = await prisma.$transaction(async (tx) => {
      if (body.variantId) {
        const variant = await tx.productVariant.findFirst({
          where: { id: body.variantId, productId: body.productId },
        });
        if (!variant) throw new NotFoundError("Variant not found.");
        const nextStock = variant.stock + body.onHandDelta;
        if (nextStock < variant.reservedStock) {
          throw new BadRequestError(
            `Cannot reduce stock below active reserved units (${variant.reservedStock}).`,
          );
        }
        await tx.productVariant.update({
          where: { id: variant.id },
          data: { stock: nextStock },
        });
      } else {
        const product = await tx.product.findUnique({ where: { id: body.productId } });
        if (!product) throw new NotFoundError("Product not found.");
        const nextStock = product.stock + body.onHandDelta;
        if (nextStock < product.reservedStock) {
          throw new BadRequestError(
            `Cannot reduce stock below active reserved units (${product.reservedStock}).`,
          );
        }
        await tx.product.update({
          where: { id: product.id },
          data: { stock: nextStock },
        });
      }

      const movement = await tx.stockMovement.create({
        data: {
          productId: body.productId,
          variantId: body.variantId ?? null,
          onHandDelta: body.onHandDelta,
          reservedDelta: 0,
          reason: body.reason,
          note: body.note,
          performedById: req.authUser!.id,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: req.authUser!.id,
          action: "STOCK_ADJUSTED",
          entityType: body.variantId ? "ProductVariant" : "Product",
          entityId: body.variantId ?? body.productId,
          metadata: {
            onHandDelta: body.onHandDelta,
            reason: body.reason,
            note: body.note,
          },
        },
      });

      return movement;
    });

    res.status(201).json({ success: true, data: result });
  },
);

// ---------------------------------------------------------------------------
// Orders & Payments Management
// ---------------------------------------------------------------------------
adminRouter.get("/orders", async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

  const orders = await prisma.order.findMany({
    where: {
      ...(status ? { status: status as never } : {}),
      ...(search
        ? {
            OR: [
              { orderNumber: { contains: search, mode: "insensitive" } },
              { shippingName: { contains: search, mode: "insensitive" } },
              { shippingPhone: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { placedAt: "desc" },
    take: 100,
    include: {
      user: { select: { id: true, name: true, email: true } },
      items: true,
      payments: { orderBy: { createdAt: "desc" } },
      returns: { include: { items: true } },
    },
  });

  res.json({ success: true, data: orders });
});

adminRouter.patch(
  "/orders/:id/status",
  validateBody(adminUpdateOrderStatusSchema),
  async (req, res) => {
    const orderId = requireParam(req, "id");
    const body = req.body as ReturnType<typeof adminUpdateOrderStatusSchema.parse>;

    const allowed: Record<string, string[]> = {
      PENDING: ["CONFIRMED"],
      CONFIRMED: ["PROCESSING"],
      PROCESSING: ["SHIPPED"],
      SHIPPED: ["DELIVERED"],
    };

    const updatedOrder = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, payments: true, user: { select: { email: true, name: true } } },
      });
      if (!order) throw new NotFoundError("Order not found.");

      const nextAllowed = allowed[order.status] ?? [];
      if (!nextAllowed.includes(body.status)) {
        throw new ConflictError(`Cannot transition order from ${order.status} to ${body.status}.`);
      }

      // If transitioning PENDING -> CONFIRMED, allow here ONLY for COD (MFS must use atomic verify endpoint)
      if (order.status === "PENDING" && body.status === "CONFIRMED") {
        const hasCod = order.payments.some((p) => p.method === "COD" && p.status === "PENDING");
        const hasVerifiedMfs = order.payments.some((p) => p.status === "VERIFIED");
        if (!hasCod && !hasVerifiedMfs) {
          throw new ConflictError(
            "Manual bKash/Nagad orders must be confirmed atomically via payment verification.",
          );
        }

        if (order.stockCommittedAt === null) {
          if (
            order.reservationExpiresAt === null ||
            order.reservationExpiresAt.getTime() <= Date.now()
          ) {
            throw new ConflictError("Order reservation has expired.");
          }
          await commitReservedStockTx(
            tx,
            order.id,
            order.items.map((item) => ({
              productId: item.productId,
              variantId: item.variantId,
              quantity: item.quantity,
            })),
            req.authUser!.id,
          );
        }
      }

      const next = await tx.order.update({
        where: { id: order.id },
        data: {
          status: body.status,
          ...(body.status === "CONFIRMED" && order.stockCommittedAt === null
            ? { stockCommittedAt: new Date(), reservationExpiresAt: null }
            : {}),
          ...(body.adminNote ? { adminNote: body.adminNote } : {}),
        },
        include: { user: { select: { email: true, name: true } } },
      });

      await tx.auditLog.create({
        data: {
          actorId: req.authUser!.id,
          action: "ORDER_STATUS_UPDATED",
          entityType: "Order",
          entityId: order.id,
          ipAddress: req.ip ?? null,
          metadata: {
            orderNumber: order.orderNumber,
            previousStatus: order.status,
            newStatus: body.status,
            adminNote: body.adminNote ?? null,
          },
        },
      });

      return next;
    });

    await sendOrderStatusEmail({
      to: updatedOrder.user.email,
      customerName: updatedOrder.user.name,
      orderNumber: updatedOrder.orderNumber,
      status: updatedOrder.status,
    });

    res.json({ success: true, data: updatedOrder });
  },
);

adminRouter.post(
  "/orders/:id/cancel",
  validateBody(adminCancelOrderSchema),
  async (req, res) => {
    const orderId = requireParam(req, "id");
    const body = req.body as ReturnType<typeof adminCancelOrderSchema.parse>;

    const cancelled = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          orderNumber: string;
          status: string;
          stockCommittedAt: Date | null;
          reservationReleasedAt: Date | null;
          stockRestockedAt: Date | null;
        }>
      >`
        SELECT "id", "orderNumber", "status", "stockCommittedAt", "reservationReleasedAt", "stockRestockedAt"
        FROM "Order"
        WHERE "id" = ${orderId}
        FOR UPDATE
      `;

      const order = locked[0];
      if (!order) throw new NotFoundError("Order not found.");

      if (order.status === "SHIPPED" || order.status === "DELIVERED" || order.status === "RETURNED") {
        throw new ConflictError(
          "Dispatched or delivered orders cannot be cancelled. Use the Return & Restocking workflow instead.",
        );
      }
      if (order.status === "CANCELLED") {
        throw new ConflictError("Order is already cancelled.");
      }

      const items = await tx.orderItem.findMany({ where: { orderId: order.id } });
      const stockItems = items.map((i) => ({
        productId: i.productId,
        variantId: i.variantId,
        quantity: i.quantity,
      }));

      const now = new Date();
      let setReservationReleased = false;
      let setStockRestocked = false;

      if (order.stockCommittedAt === null && order.reservationReleasedAt === null) {
        await releaseReservedStockTx(
          tx,
          order.id,
          stockItems,
          req.authUser!.id,
          `Admin cancelled pending order: ${body.cancellationReason}`,
        );
        setReservationReleased = true;
      } else if (order.stockCommittedAt !== null && order.stockRestockedAt === null) {
        if (!body.restockPhysicalItems) {
          throw new BadRequestError(
            "Explicit Admin confirmation (restockPhysicalItems=true) that physical items are available and salable is required before cancelling a committed order.",
          );
        }
        await restoreCommittedStockTx(
          tx,
          order.id,
          stockItems,
          req.authUser!.id,
          `Admin cancelled committed pre-dispatch order: ${body.cancellationReason}`,
        );
        setStockRestocked = true;
      }

      const updated = await tx.order.update({
        where: { id: order.id },
        data: {
          status: "CANCELLED",
          cancellationReason: body.cancellationReason,
          ...(setReservationReleased ? { reservationReleasedAt: now } : {}),
          ...(setStockRestocked ? { stockRestockedAt: now } : {}),
        },
      });

      await tx.payment.updateMany({
        where: {
          orderId: order.id,
          status: { in: ["PENDING", "PENDING_VERIFICATION"] },
        },
        data: { status: "FAILED" },
      });

      await tx.auditLog.create({
        data: {
          actorId: req.authUser!.id,
          action: "ORDER_CANCELLED_BY_ADMIN",
          entityType: "Order",
          entityId: order.id,
          ipAddress: req.ip ?? null,
          metadata: {
            orderNumber: order.orderNumber,
            reason: body.cancellationReason,
            restockedPhysicalItems: setStockRestocked,
          },
        },
      });

      return updated;
    });

    res.json({ success: true, data: cancelled });
  },
);

adminRouter.post(
  "/orders/:id/returns",
  validateBody(createReturnSchema),
  async (req, res) => {
    const orderId = requireParam(req, "id");
    const body = req.body as ReturnType<typeof createReturnSchema.parse>;

    const createdReturn = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          items: { include: { returnItems: true } },
        },
      });
      if (!order) throw new NotFoundError("Order not found.");
      if (order.status !== "SHIPPED" && order.status !== "DELIVERED" && order.status !== "RETURNED") {
        throw new ConflictError("Returns can only be recorded for shipped or delivered orders.");
      }

      for (const reqItem of body.items) {
        const orderItem = order.items.find((oi) => oi.id === reqItem.orderItemId);
        if (!orderItem) {
          throw new BadRequestError(`Order item ${reqItem.orderItemId} does not belong to this order.`);
        }
        const alreadyReturned = orderItem.returnItems.reduce(
          (sum, ri) => sum + ri.quantityReturned,
          0,
        );
        if (alreadyReturned + reqItem.quantityReturned > orderItem.quantity) {
          throw new ConflictError(
            `Cumulative returned quantity exceeds ordered quantity for ${orderItem.productName}.`,
          );
        }
      }

      const record = await tx.return.create({
        data: {
          orderId: order.id,
          reason: body.reason,
          note: body.note ?? null,
          createdById: req.authUser!.id,
          items: {
            create: body.items.map((item) => ({
              orderItemId: item.orderItemId,
              quantityReturned: item.quantityReturned,
              condition: item.condition,
              note: item.note ?? null,
            })),
          },
        },
        include: { items: true },
      });

      if (order.status !== "RETURNED") {
        await tx.order.update({
          where: { id: order.id },
          data: { status: "RETURNED" },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: req.authUser!.id,
          action: "RETURN_RECORDED",
          entityType: "Return",
          entityId: record.id,
          ipAddress: req.ip ?? null,
          metadata: { orderId: order.id, reason: body.reason, itemCount: record.items.length },
        },
      });

      return record;
    });

    res.status(201).json({ success: true, data: createdReturn });
  },
);

adminRouter.post(
  "/returns/:returnId/items/:returnItemId/restock",
  async (req, res) => {
    const returnId = requireParam(req, "returnId");
    const returnItemId = requireParam(req, "returnItemId");

    const updatedItem = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          returnId: string;
          orderItemId: string;
          quantityReturned: number;
          condition: string;
          restockedAt: Date | null;
        }>
      >`
        SELECT "id", "returnId", "orderItemId", "quantityReturned", "condition", "restockedAt"
        FROM "ReturnItem"
        WHERE "id" = ${returnItemId} AND "returnId" = ${returnId}
        FOR UPDATE
      `;
      const returnItem = locked[0];
      if (!returnItem) throw new NotFoundError("Return item not found.");
      if (returnItem.restockedAt !== null) {
        throw new ConflictError("This return item has already been processed.");
      }

      const orderItem = await tx.orderItem.findUnique({
        where: { id: returnItem.orderItemId },
      });
      if (!orderItem) throw new NotFoundError("Order item not found.");

      const now = new Date();
      const updated = await tx.returnItem.update({
        where: { id: returnItem.id },
        data: {
          restockedAt: now,
          restockedById: req.authUser!.id,
        },
      });

      if (orderItem.productId) {
        if (returnItem.condition === "SALABLE") {
          if (orderItem.variantId) {
            await tx.$executeRaw`
              UPDATE "ProductVariant"
              SET "stock" = "stock" + ${returnItem.quantityReturned},
                  "updatedAt" = NOW()
              WHERE "id" = ${orderItem.variantId}
            `;
          } else {
            await tx.$executeRaw`
              UPDATE "Product"
              SET "stock" = "stock" + ${returnItem.quantityReturned},
                  "updatedAt" = NOW()
              WHERE "id" = ${orderItem.productId}
            `;
          }
        }

        await tx.stockMovement.create({
          data: {
            productId: orderItem.productId,
            variantId: orderItem.variantId,
            orderId: orderItem.orderId,
            onHandDelta:
              returnItem.condition === "SALABLE" ? returnItem.quantityReturned : 0,
            reservedDelta: 0,
            reason:
              returnItem.condition === "SALABLE" ? "RETURN_RESTOCK" : "RETURN_DAMAGED",
            referenceId: returnItem.id,
            performedById: req.authUser!.id,
            note:
              returnItem.condition === "SALABLE"
                ? "Returned salable item restocked after inspection"
                : "Returned item marked damaged (not restocked)",
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: req.authUser!.id,
          action: "RETURN_ITEM_PROCESSED",
          entityType: "ReturnItem",
          entityId: returnItem.id,
          ipAddress: req.ip ?? null,
          metadata: {
            condition: returnItem.condition,
            quantityReturned: returnItem.quantityReturned,
          },
        },
      });

      return updated;
    });

    res.json({ success: true, data: updatedItem });
  },
);

// ---------------------------------------------------------------------------
// Payment Verification Queue & Actions
// ---------------------------------------------------------------------------
adminRouter.get("/payments", async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const method = typeof req.query.method === "string" ? req.query.method : undefined;

  const payments = await prisma.payment.findMany({
    where: {
      ...(status ? { status: status as never } : {}),
      ...(method ? { method: method as never } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      order: {
        select: {
          id: true,
          orderNumber: true,
          status: true,
          totalAmountPaisa: true,
          reservationExpiresAt: true,
          shippingName: true,
          shippingPhone: true,
          user: { select: { name: true, email: true } },
        },
      },
      verifiedBy: { select: { name: true, email: true } },
    },
  });

  res.json({ success: true, data: payments });
});

adminRouter.post(
  "/orders/:orderId/payments/:paymentId/verify",
  validateBody(adminVerifyMfsPaymentSchema),
  async (req, res) => {
    const orderId = requireParam(req, "orderId");
    const paymentId = requireParam(req, "paymentId");
    const body = req.body as ReturnType<typeof adminVerifyMfsPaymentSchema.parse>;

    const result = await verifyMfsPaymentAndConfirmOrder({
      orderId,
      paymentId,
      adminId: req.authUser!.id,
      method: body.method,
      transactionId: body.transactionId,
      verifiedSenderPhone: body.verifiedSenderPhone,
      receivedAmountPaisa: body.receivedAmountPaisa,
      verificationNote: body.verificationNote,
      ipAddress: req.ip,
    });

    const user = await prisma.user.findUnique({
      where: { id: result.order.userId },
      select: { email: true, name: true },
    });
    if (user) {
      await sendPaymentStatusEmail({
        to: user.email,
        customerName: user.name,
        orderNumber: result.order.orderNumber,
        status: "VERIFIED",
        note: body.verificationNote,
      });
    }

    res.json({ success: true, data: result });
  },
);

adminRouter.post(
  "/orders/:orderId/payments/:paymentId/reject",
  validateBody(adminRejectPaymentSchema),
  async (req, res) => {
    const orderId = requireParam(req, "orderId");
    const paymentId = requireParam(req, "paymentId");
    const body = req.body as ReturnType<typeof adminRejectPaymentSchema.parse>;

    const payment = await rejectMfsPayment({
      orderId,
      paymentId,
      adminId: req.authUser!.id,
      verificationNote: body.verificationNote,
      ipAddress: req.ip,
    });

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { user: { select: { email: true, name: true } } },
    });
    if (order) {
      await sendPaymentStatusEmail({
        to: order.user.email,
        customerName: order.user.name,
        orderNumber: order.orderNumber,
        status: "REJECTED",
        note: body.verificationNote,
      });
    }

    res.json({ success: true, data: payment });
  },
);

adminRouter.post(
  "/orders/:orderId/payments/:paymentId/collect-cod",
  validateBody(adminCollectCodPaymentSchema),
  async (req, res) => {
    const orderId = requireParam(req, "orderId");
    const paymentId = requireParam(req, "paymentId");
    const body = req.body as ReturnType<typeof adminCollectCodPaymentSchema.parse>;

    const payment = await collectCodPayment({
      orderId,
      paymentId,
      adminId: req.authUser!.id,
      receivedAmountPaisa: body.receivedAmountPaisa,
      verificationNote: body.verificationNote,
      ipAddress: req.ip,
    });

    res.json({ success: true, data: payment });
  },
);

adminRouter.post(
  "/orders/:orderId/payments/:paymentId/refund",
  validateBody(adminRefundPaymentSchema),
  async (req, res) => {
    const orderId = requireParam(req, "orderId");
    const paymentId = requireParam(req, "paymentId");
    const body = req.body as ReturnType<typeof adminRefundPaymentSchema.parse>;

    const payment = await refundPayment({
      orderId,
      paymentId,
      adminId: req.authUser!.id,
      refundedAmountPaisa: body.refundedAmountPaisa,
      refundNote: body.refundNote,
      ipAddress: req.ip,
    });

    res.json({ success: true, data: payment });
  },
);

// ---------------------------------------------------------------------------
// Store Settings, Shipping Zones & Audit Logs
// ---------------------------------------------------------------------------
adminRouter.get("/settings", async (_req, res) => {
  const settings = await prisma.storeSettings.findUnique({
    where: { id: "default" },
  });
  res.json({ success: true, data: settings });
});

adminRouter.put(
  "/settings",
  validateBody(storeSettingsInputSchema),
  async (req, res) => {
    const body = req.body as ReturnType<typeof storeSettingsInputSchema.parse>;
    const updated = await prisma.storeSettings.upsert({
      where: { id: "default" },
      update: body,
      create: { id: "default", ...body },
    });
    await prisma.auditLog.create({
      data: {
        actorId: req.authUser!.id,
        action: "STORE_SETTINGS_UPDATED",
        entityType: "StoreSettings",
        entityId: "default",
      },
    });
    res.json({ success: true, data: updated });
  },
);

adminRouter.get("/shipping-zones", async (_req, res) => {
  const zones = await prisma.shippingZone.findMany({
    orderBy: { chargePaisa: "asc" },
  });
  res.json({ success: true, data: zones });
});

adminRouter.post(
  "/shipping-zones",
  validateBody(shippingZoneInputSchema),
  async (req, res) => {
    const body = req.body as ReturnType<typeof shippingZoneInputSchema.parse>;
    const zone = await prisma.shippingZone.create({ data: body });
    res.status(201).json({ success: true, data: zone });
  },
);

adminRouter.patch(
  "/shipping-zones/:id",
  validateBody(shippingZoneInputSchema.partial()),
  async (req, res) => {
    const zoneId = requireParam(req, "id");
    const body = req.body as Partial<ReturnType<typeof shippingZoneInputSchema.parse>>;
    const zone = await prisma.shippingZone.update({
      where: { id: zoneId },
      data: body,
    });
    res.json({ success: true, data: zone });
  },
);

adminRouter.delete("/shipping-zones/:id", async (req, res) => {
  const zoneId = requireParam(req, "id");
  await prisma.shippingZone.delete({ where: { id: zoneId } });
  res.json({ success: true, data: { deleted: true } });
});

adminRouter.get("/audit-logs", async (_req, res) => {
  const logs = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      actor: { select: { name: true, email: true, role: true } },
    },
  });
  res.json({ success: true, data: logs });
});
