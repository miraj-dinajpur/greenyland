import { Router } from "express";
import {
  maskPhone,
  maskTransactionId,
  resubmitMfsPaymentSchema,
} from "@greennest/shared";
import { ConflictError, NotFoundError } from "../lib/errors.js";
import { requireParam } from "../lib/params.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { paymentSubmissionLimiter } from "../middleware/rate-limit.js";
import { validateBody } from "../middleware/validate.js";
import {
  expireSingleOrderIfOverdue,
  releaseReservedStockTx,
} from "../services/inventory.service.js";
import { generateInvoicePdfBuffer } from "../services/invoice.service.js";
import { resubmitMfsPayment } from "../services/payment.service.js";

export const ordersRouter = Router();

ordersRouter.use(requireAuth);

function maskPaymentForCustomer<
  T extends {
    senderPhone: string | null;
    verifiedSenderPhone: string | null;
    normalizedTransactionId: string | null;
  },
>(payment: T) {
  return {
    ...payment,
    senderPhone: maskPhone(payment.senderPhone),
    verifiedSenderPhone: maskPhone(payment.verifiedSenderPhone),
    normalizedTransactionId: maskTransactionId(payment.normalizedTransactionId),
  };
}

ordersRouter.get("/", async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { userId: req.authUser!.id },
    orderBy: { placedAt: "desc" },
    include: {
      items: true,
      payments: {
        orderBy: { createdAt: "desc" },
      },
    },
  });

  res.json({
    success: true,
    data: orders.map((order) => ({
      ...order,
      payments: order.payments.map(maskPaymentForCustomer),
    })),
  });
});

ordersRouter.get("/:id", async (req, res) => {
  const orderId = requireParam(req, "id");

  await expireSingleOrderIfOverdue(orderId);

  const order = await prisma.order.findFirst({
    where: { id: orderId, userId: req.authUser!.id },
    include: {
      items: true,
      payments: { orderBy: { createdAt: "desc" } },
      returns: { include: { items: true } },
    },
  });

  if (!order) {
    throw new NotFoundError("Order not found.");
  }

  res.json({
    success: true,
    data: {
      ...order,
      payments: order.payments.map(maskPaymentForCustomer),
    },
  });
});

ordersRouter.post("/:id/cancel", async (req, res) => {
  const orderId = requireParam(req, "id");

  await expireSingleOrderIfOverdue(orderId);

  const updated = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        userId: string;
        status: string;
        stockCommittedAt: Date | null;
        reservationReleasedAt: Date | null;
      }>
    >`
      SELECT "id", "userId", "status", "stockCommittedAt", "reservationReleasedAt"
      FROM "Order"
      WHERE "id" = ${orderId} AND "userId" = ${req.authUser!.id}
      FOR UPDATE
    `;

    const order = locked[0];
    if (!order) {
      throw new NotFoundError("Order not found.");
    }
    if (order.status !== "PENDING" || order.stockCommittedAt !== null) {
      throw new ConflictError(
        "Only unconfirmed pending orders can be cancelled by the customer.",
      );
    }

    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: {
        status: "CANCELLED",
        reservationReleasedAt: new Date(),
        cancellationReason: "CUSTOMER_CANCELLED",
      },
      include: { items: true },
    });

    await tx.payment.updateMany({
      where: {
        orderId: order.id,
        status: { in: ["PENDING", "PENDING_VERIFICATION"] },
      },
      data: { status: "FAILED" },
    });

    if (order.reservationReleasedAt === null) {
      await releaseReservedStockTx(
        tx,
        order.id,
        updatedOrder.items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
        })),
        req.authUser!.id,
        "Customer cancelled pending order",
      );
    }

    return updatedOrder;
  });

  res.json({ success: true, data: updated });
});

ordersRouter.post(
  "/:id/payments/resubmit",
  paymentSubmissionLimiter,
  validateBody(resubmitMfsPaymentSchema),
  async (req, res) => {
    const orderId = requireParam(req, "id");

    const body = req.body as ReturnType<typeof resubmitMfsPaymentSchema.parse>;

    const payment = await resubmitMfsPayment({
      orderId,
      userId: req.authUser!.id,
      method: body.method,
      senderPhone: body.senderPhone,
      transactionId: body.transactionId,
      submittedAmountPaisa: body.submittedAmountPaisa,
    });

    res.status(201).json({
      success: true,
      data: maskPaymentForCustomer(payment),
    });
  },
);

ordersRouter.get("/:id/invoice", async (req, res) => {
  const orderId = requireParam(req, "id");

  const order = await prisma.order.findFirst({
    where:
      req.authUser!.role === "ADMIN"
        ? { id: orderId }
        : { id: orderId, userId: req.authUser!.id },
    include: {
      items: true,
      payments: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });

  if (!order) {
    throw new NotFoundError("Order not found.");
  }

  const storeSettings = await prisma.storeSettings.findUnique({
    where: { id: "default" },
  });

  const pdfBuffer = await generateInvoicePdfBuffer({
    invoiceNumber: order.invoiceNumber,
    orderNumber: order.orderNumber,
    placedAt: order.placedAt,
    status: order.status,
    shippingName: order.shippingName,
    shippingPhone: order.shippingPhone,
    streetAddress: order.streetAddress,
    area: order.area,
    upazila: order.upazila,
    district: order.district,
    division: order.division,
    postalCode: order.postalCode,
    subtotalPaisa: order.subtotalPaisa,
    discountTotalPaisa: order.discountTotalPaisa,
    shippingChargePaisa: order.shippingChargePaisa,
    totalAmountPaisa: order.totalAmountPaisa,
    items: order.items,
    payment: order.payments[0] ?? null,
    storeSettings,
  });

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${order.invoiceNumber}.pdf"`,
  );
  res.send(pdfBuffer);
});
