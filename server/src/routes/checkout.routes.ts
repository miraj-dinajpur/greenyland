import crypto from "node:crypto";
import { Router } from "express";
import { BRAND_CONFIG, checkoutSubmitSchema } from "@greennest/shared";
import { BadRequestError, ConflictError, NotFoundError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { checkoutLimiter } from "../middleware/rate-limit.js";
import { validateBody } from "../middleware/validate.js";
import { sendOrderPlacedEmail } from "../services/email.service.js";
import { reserveStockTx } from "../services/inventory.service.js";

export const checkoutRouter = Router();

function generateOrderRef(prefix: "GN" | "INV"): string {
  const now = new Date();
  const dhakaDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(now)
    .replace(/-/g, "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${dhakaDate}-${suffix}`;
}

checkoutRouter.post(
  "/",
  requireAuth,
  checkoutLimiter,
  validateBody(checkoutSubmitSchema),
  async (req, res) => {
    const body = req.body as ReturnType<typeof checkoutSubmitSchema.parse>;
    const userId = req.authUser!.id;

    const result = await prisma.$transaction(async (tx) => {
      const [settings, zone] = await Promise.all([
        tx.storeSettings.findUnique({ where: { id: "default" } }),
        tx.shippingZone.findFirst({
          where: { id: body.shippingZoneId, isActive: true },
        }),
      ]);

      if (!zone) {
        throw new BadRequestError("Selected delivery zone is unavailable.");
      }

      if (
        !zone.divisions.some(
          (d) => d.toLowerCase() === body.shippingAddress.division.toLowerCase(),
        )
      ) {
        throw new BadRequestError(
          `Delivery zone "${zone.name}" does not cover ${body.shippingAddress.division} division.`,
        );
      }

      if (body.paymentMethod === "BKASH" && settings && !settings.isBkashEnabled) {
        throw new BadRequestError("bKash payment is currently disabled.");
      }
      if (body.paymentMethod === "NAGAD" && settings && !settings.isNagadEnabled) {
        throw new BadRequestError("Nagad payment is currently disabled.");
      }
      if (body.paymentMethod === "COD" && settings && !settings.isCodEnabled) {
        throw new BadRequestError("Cash on Delivery is currently disabled.");
      }

      // Resolve items either from Buy Now or persisted authenticated Cart
      const requestedItems: Array<{
        productId: string;
        variantId: string | null;
        quantity: number;
      }> = [];

      let activeCartId: string | null = null;

      if (body.buyNowItem) {
        requestedItems.push({
          productId: body.buyNowItem.productId,
          variantId: body.buyNowItem.variantId ?? null,
          quantity: body.buyNowItem.quantity,
        });
      } else {
        const cart = await tx.cart.findUnique({
          where: { userId },
          include: { items: true },
        });
        if (!cart || cart.items.length === 0) {
          throw new BadRequestError("Your shopping cart is empty.");
        }
        activeCartId = cart.id;
        for (const item of cart.items) {
          requestedItems.push({
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
          });
        }
      }

      // Load authoritative product & variant records and compute server-side prices
      let subtotalPaisa = 0;
      let discountTotalPaisa = 0;

      const snapshotItems: Array<{
        productId: string;
        variantId: string | null;
        productName: string;
        sku: string;
        variantLabel: string | null;
        imageUrl: string | null;
        quantity: number;
        unitPricePaisa: number;
        discountAmountPaisa: number;
        lineTotalPaisa: number;
      }> = [];

      for (const reqItem of requestedItems) {
        const product = await tx.product.findFirst({
          where: { id: reqItem.productId, isPublished: true },
          include: {
            images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
            variants: { where: { isActive: true } },
          },
        });
        if (!product) {
          throw new NotFoundError("One or more products are no longer available.");
        }

        let unitPricePaisa = product.pricePaisa;
        let effectiveUnitPaisa = product.discountPricePaisa ?? product.pricePaisa;
        let sku = product.sku;
        let variantLabel: string | null = null;
        let resolvedVariantId: string | null = null;

        if (product.hasVariants) {
          if (!reqItem.variantId) {
            throw new BadRequestError(`Please select a variant for ${product.name}.`);
          }
          const variant = product.variants.find((v) => v.id === reqItem.variantId);
          if (!variant) {
            throw new NotFoundError(`Selected variant for ${product.name} is unavailable.`);
          }
          resolvedVariantId = variant.id;
          unitPricePaisa = variant.pricePaisa;
          effectiveUnitPaisa = variant.discountPricePaisa ?? variant.pricePaisa;
          sku = variant.sku;
          variantLabel = variant.label;
        }

        const unitDiscountPaisa = Math.max(0, unitPricePaisa - effectiveUnitPaisa);
        const lineTotalPaisa = effectiveUnitPaisa * reqItem.quantity;

        subtotalPaisa += unitPricePaisa * reqItem.quantity;
        discountTotalPaisa += unitDiscountPaisa * reqItem.quantity;

        snapshotItems.push({
          productId: product.id,
          variantId: resolvedVariantId,
          productName: product.name,
          sku,
          variantLabel,
          imageUrl: product.images[0]?.url ?? null,
          quantity: reqItem.quantity,
          unitPricePaisa,
          discountAmountPaisa: unitDiscountPaisa,
          lineTotalPaisa,
        });
      }

      const shippingChargePaisa = zone.chargePaisa;
      const totalAmountPaisa = subtotalPaisa - discountTotalPaisa + shippingChargePaisa;

      // Guard duplicate MFS Transaction ID before writing
      if (body.paymentMethod !== "COD" && body.mfsPayment) {
        const duplicate = await tx.payment.findFirst({
          where: {
            method: body.paymentMethod,
            normalizedTransactionId: body.mfsPayment.transactionId,
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new ConflictError(
            "This Transaction ID has already been submitted for this payment method.",
            "DUPLICATE_TRANSACTION_ID",
          );
        }
      }

      const now = new Date();
      const reservationExpiresAt =
        body.paymentMethod === "COD"
          ? new Date(now.getTime() + BRAND_CONFIG.reservationDefaults.codHoldHours * 60 * 60 * 1000)
          : new Date(
              now.getTime() + BRAND_CONFIG.reservationDefaults.mfsSubmittedHoldHours * 60 * 60 * 1000,
            );

      const order = await tx.order.create({
        data: {
          orderNumber: generateOrderRef("GN"),
          invoiceNumber: generateOrderRef("INV"),
          userId,
          shippingName: body.shippingAddress.recipientName,
          shippingPhone: body.shippingAddress.phone,
          division: body.shippingAddress.division,
          district: body.shippingAddress.district,
          upazila: body.shippingAddress.upazila,
          area: body.shippingAddress.area,
          streetAddress: body.shippingAddress.streetAddress,
          postalCode: body.shippingAddress.postalCode ?? null,
          shippingZoneName: zone.name,
          subtotalPaisa,
          discountTotalPaisa,
          shippingChargePaisa,
          totalAmountPaisa,
          status: "PENDING",
          reservationExpiresAt,
          customerNote: body.customerNote ?? null,
          items: {
            create: snapshotItems,
          },
        },
        include: { items: true },
      });

      // Atomically reserve stock inside this transaction
      await reserveStockTx(
        tx,
        order.id,
        snapshotItems.map((i) => ({
          productId: i.productId,
          variantId: i.variantId,
          quantity: i.quantity,
          label: i.productName,
        })),
        userId,
      );

      // Create initial Payment record
      const payment = await tx.payment.create({
        data:
          body.paymentMethod === "COD"
            ? {
                orderId: order.id,
                method: "COD",
                status: "PENDING",
                submittedAmountPaisa: totalAmountPaisa,
                expectedAmountPaisa: totalAmountPaisa,
                verificationSource: "MANUAL",
              }
            : {
                orderId: order.id,
                method: body.paymentMethod,
                status: "PENDING_VERIFICATION",
                senderPhone: body.mfsPayment!.senderPhone,
                normalizedTransactionId: body.mfsPayment!.transactionId,
                submittedAmountPaisa: body.mfsPayment!.submittedAmountPaisa,
                expectedAmountPaisa: totalAmountPaisa,
                verificationSource: "MANUAL",
              },
      });

      if (activeCartId) {
        await tx.cartItem.deleteMany({ where: { cartId: activeCartId } });
      }

      return { order, payment };
    });

    await sendOrderPlacedEmail({
      to: req.authUser!.email,
      customerName: req.authUser!.name,
      orderNumber: result.order.orderNumber,
      totalAmountPaisa: result.order.totalAmountPaisa,
      paymentMethod: result.payment.method,
      placedAt: result.order.placedAt,
    });

    res.status(201).json({
      success: true,
      data: {
        orderId: result.order.id,
        orderNumber: result.order.orderNumber,
        invoiceNumber: result.order.invoiceNumber,
        status: result.order.status,
        totalAmountPaisa: result.order.totalAmountPaisa,
        paymentStatus: result.payment.status,
        paymentMethod: result.payment.method,
      },
    });
  },
);
