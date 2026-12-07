import { BRAND_CONFIG } from "@greennest/shared";
import { BadRequestError, ConflictError, NotFoundError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { commitReservedStockTx, expireSingleOrderIfOverdue } from "./inventory.service.js";

export interface VerifyMfsInput {
  orderId: string;
  paymentId: string;
  adminId: string;
  method: "BKASH" | "NAGAD";
  transactionId: string;
  verifiedSenderPhone: string;
  receivedAmountPaisa: number;
  verificationNote?: string;
  ipAddress?: string;
}

export async function verifyMfsPaymentAndConfirmOrder(input: VerifyMfsInput) {
  return prisma.$transaction(async (tx) => {
    const lockedOrders = await tx.$queryRaw<
      Array<{
        id: string;
        orderNumber: string;
        userId: string;
        status: string;
        totalAmountPaisa: number;
        stockCommittedAt: Date | null;
        reservationReleasedAt: Date | null;
        reservationExpiresAt: Date | null;
      }>
    >`
      SELECT "id", "orderNumber", "userId", "status", "totalAmountPaisa",
             "stockCommittedAt", "reservationReleasedAt", "reservationExpiresAt"
      FROM "Order"
      WHERE "id" = ${input.orderId}
      FOR UPDATE
    `;

    const order = lockedOrders[0];
    if (!order) {
      throw new NotFoundError("Order not found.");
    }

    const lockedPayments = await tx.$queryRaw<
      Array<{
        id: string;
        method: string;
        status: string;
        senderPhone: string | null;
        normalizedTransactionId: string | null;
        expectedAmountPaisa: number;
      }>
    >`
      SELECT "id", "method", "status", "senderPhone", "normalizedTransactionId", "expectedAmountPaisa"
      FROM "Payment"
      WHERE "id" = ${input.paymentId} AND "orderId" = ${input.orderId}
      FOR UPDATE
    `;

    const payment = lockedPayments[0];
    if (!payment) {
      throw new NotFoundError("Payment record not found for this order.");
    }

    if (payment.method !== "BKASH" && payment.method !== "NAGAD") {
      throw new BadRequestError("Only bKash or Nagad payments can be manually MFS-verified.");
    }
    if (payment.method !== input.method) {
      throw new BadRequestError("Submitted verification method does not match the payment method.");
    }
    if (payment.status !== "PENDING_VERIFICATION") {
      throw new ConflictError(`Payment cannot be verified from status ${payment.status}.`);
    }
    if (!payment.normalizedTransactionId || payment.normalizedTransactionId !== input.transactionId) {
      throw new BadRequestError("Verified Transaction ID does not match the submitted payment.");
    }
    if (!payment.senderPhone || payment.senderPhone !== input.verifiedSenderPhone) {
      throw new BadRequestError("Verified sender phone does not match the submitted sender phone.");
    }
    if (
      input.receivedAmountPaisa !== payment.expectedAmountPaisa ||
      input.receivedAmountPaisa !== order.totalAmountPaisa
    ) {
      throw new BadRequestError(
        "Received amount must match the expected payable order total.",
        "AMOUNT_MISMATCH",
      );
    }

    if (order.status !== "PENDING" || order.stockCommittedAt !== null || order.reservationReleasedAt !== null) {
      throw new ConflictError("Order is no longer eligible for confirmation.");
    }
    if (order.reservationExpiresAt === null || order.reservationExpiresAt.getTime() <= Date.now()) {
      throw new ConflictError("Order reservation has expired and cannot be verified.", "RESERVATION_EXPIRED");
    }

    const now = new Date();

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "VERIFIED",
        verificationSource: "MANUAL",
        verifiedSenderPhone: input.verifiedSenderPhone,
        receivedAmountPaisa: input.receivedAmountPaisa,
        verifiedAt: now,
        verifiedById: input.adminId,
        verificationNote: input.verificationNote ?? null,
      },
    });

    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: {
        status: "CONFIRMED",
        stockCommittedAt: now,
        reservationExpiresAt: null,
      },
      include: { items: true },
    });

    await commitReservedStockTx(
      tx,
      order.id,
      updatedOrder.items.map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity,
      })),
      input.adminId,
    );

    await tx.auditLog.create({
      data: {
        actorId: input.adminId,
        action: "PAYMENT_VERIFIED_AND_ORDER_CONFIRMED",
        entityType: "Order",
        entityId: order.id,
        ipAddress: input.ipAddress ?? null,
        metadata: {
          orderNumber: order.orderNumber,
          paymentId: payment.id,
          method: payment.method,
          receivedAmountPaisa: input.receivedAmountPaisa,
        },
      },
    });

    return { order: updatedOrder, payment: updatedPayment };
  });
}

export async function rejectMfsPayment(params: {
  orderId: string;
  paymentId: string;
  adminId: string;
  verificationNote: string;
  ipAddress?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: params.paymentId, orderId: params.orderId },
      include: { order: true },
    });
    if (!payment) {
      throw new NotFoundError("Payment record not found.");
    }
    if (payment.status !== "PENDING_VERIFICATION") {
      throw new ConflictError(`Cannot reject payment in status ${payment.status}.`);
    }
    if (payment.order.status !== "PENDING") {
      throw new ConflictError("Order is no longer in PENDING state.");
    }

    const now = new Date();
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "REJECTED",
        verifiedById: params.adminId,
        verifiedAt: now,
        verificationNote: params.verificationNote,
      },
    });

    const graceExpiry = new Date(
      now.getTime() + BRAND_CONFIG.reservationDefaults.mfsRejectedGraceHours * 60 * 60 * 1000,
    );
    const currentExpiry = payment.order.reservationExpiresAt;
    const nextExpiry =
      currentExpiry && currentExpiry.getTime() > graceExpiry.getTime()
        ? currentExpiry
        : graceExpiry;

    await tx.order.update({
      where: { id: payment.orderId },
      data: { reservationExpiresAt: nextExpiry },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.adminId,
        action: "PAYMENT_REJECTED",
        entityType: "Payment",
        entityId: payment.id,
        ipAddress: params.ipAddress ?? null,
        metadata: {
          orderId: payment.orderId,
          orderNumber: payment.order.orderNumber,
          method: payment.method,
          verificationNote: params.verificationNote,
        },
      },
    });

    return updatedPayment;
  });
}

export async function resubmitMfsPayment(params: {
  orderId: string;
  userId: string;
  method: "BKASH" | "NAGAD";
  senderPhone: string;
  transactionId: string;
  submittedAmountPaisa: number;
}) {
  await expireSingleOrderIfOverdue(params.orderId);

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: params.orderId, userId: params.userId },
      include: { payments: true },
    });

    if (!order) {
      throw new NotFoundError("Order not found.");
    }
    if (order.status !== "PENDING") {
      throw new ConflictError("Payment can only be resubmitted for pending orders.");
    }
    if (
      order.reservationExpiresAt === null ||
      order.reservationExpiresAt.getTime() <= Date.now()
    ) {
      throw new ConflictError("Order reservation has expired.");
    }

    const hasActivePayment = order.payments.some((p) =>
      p.status === "PENDING" || p.status === "PENDING_VERIFICATION" || p.status === "VERIFIED",
    );
    if (hasActivePayment) {
      throw new ConflictError("This order already has an active or verified payment.");
    }

    const existingTrx = await tx.payment.findFirst({
      where: {
        method: params.method,
        normalizedTransactionId: params.transactionId,
      },
      select: { id: true },
    });
    if (existingTrx) {
      throw new ConflictError(
        "This Transaction ID has already been used for this payment method.",
        "DUPLICATE_TRANSACTION_ID",
      );
    }

    const settings = await tx.storeSettings.findUnique({ where: { id: "default" } });
    if (params.method === "BKASH" && settings && !settings.isBkashEnabled) {
      throw new BadRequestError("bKash payment is currently disabled.");
    }
    if (params.method === "NAGAD" && settings && !settings.isNagadEnabled) {
      throw new BadRequestError("Nagad payment is currently disabled.");
    }

    const payment = await tx.payment.create({
      data: {
        orderId: order.id,
        method: params.method,
        status: "PENDING_VERIFICATION",
        senderPhone: params.senderPhone,
        normalizedTransactionId: params.transactionId,
        submittedAmountPaisa: params.submittedAmountPaisa,
        expectedAmountPaisa: order.totalAmountPaisa,
        verificationSource: "MANUAL",
      },
    });

    const holdExpiry = new Date(
      Date.now() + BRAND_CONFIG.reservationDefaults.mfsSubmittedHoldHours * 60 * 60 * 1000,
    );
    await tx.order.update({
      where: { id: order.id },
      data: { reservationExpiresAt: holdExpiry },
    });

    return payment;
  });
}

export async function collectCodPayment(params: {
  orderId: string;
  paymentId: string;
  adminId: string;
  receivedAmountPaisa: number;
  verificationNote?: string;
  ipAddress?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const lockedOrders = await tx.$queryRaw<
      Array<{ id: string; orderNumber: string; status: string; totalAmountPaisa: number }>
    >`
      SELECT "id", "orderNumber", "status", "totalAmountPaisa"
      FROM "Order"
      WHERE "id" = ${params.orderId}
      FOR UPDATE
    `;
    const order = lockedOrders[0];
    if (!order) {
      throw new NotFoundError("Order not found.");
    }

    const lockedPayments = await tx.$queryRaw<
      Array<{ id: string; method: string; status: string; expectedAmountPaisa: number }>
    >`
      SELECT "id", "method", "status", "expectedAmountPaisa"
      FROM "Payment"
      WHERE "id" = ${params.paymentId} AND "orderId" = ${params.orderId}
      FOR UPDATE
    `;
    const payment = lockedPayments[0];
    if (!payment) {
      throw new NotFoundError("Payment record not found.");
    }

    if (payment.method !== "COD") {
      throw new BadRequestError("Cash collection applies only to COD payments.");
    }
    if (payment.status !== "PENDING") {
      throw new ConflictError(`COD payment cannot be collected from status ${payment.status}.`);
    }
    if (order.status === "CANCELLED" || order.status === "PENDING") {
      throw new ConflictError("Order must be confirmed before COD cash collection can be recorded.");
    }
    if (
      params.receivedAmountPaisa !== payment.expectedAmountPaisa ||
      params.receivedAmountPaisa !== order.totalAmountPaisa
    ) {
      throw new BadRequestError(
        "Collected amount must match the order total payable amount.",
        "AMOUNT_MISMATCH",
      );
    }

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "VERIFIED",
        verificationSource: "MANUAL",
        receivedAmountPaisa: params.receivedAmountPaisa,
        verifiedAt: new Date(),
        verifiedById: params.adminId,
        verificationNote: params.verificationNote ?? null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.adminId,
        action: "COD_PAYMENT_COLLECTED",
        entityType: "Payment",
        entityId: payment.id,
        ipAddress: params.ipAddress ?? null,
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          receivedAmountPaisa: params.receivedAmountPaisa,
        },
      },
    });

    return updatedPayment;
  });
}

export async function refundPayment(params: {
  orderId: string;
  paymentId: string;
  adminId: string;
  refundedAmountPaisa: number;
  refundNote: string;
  ipAddress?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const lockedPayments = await tx.$queryRaw<
      Array<{
        id: string;
        status: string;
        receivedAmountPaisa: number | null;
        refundedAmountPaisa: number;
      }>
    >`
      SELECT "id", "status", "receivedAmountPaisa", "refundedAmountPaisa"
      FROM "Payment"
      WHERE "id" = ${params.paymentId} AND "orderId" = ${params.orderId}
      FOR UPDATE
    `;
    const payment = lockedPayments[0];
    if (!payment) {
      throw new NotFoundError("Payment record not found.");
    }
    if (payment.status !== "VERIFIED" || payment.receivedAmountPaisa === null) {
      throw new ConflictError("Only verified payments with a recorded collected amount can be refunded.");
    }
    const nextRefundTotal = payment.refundedAmountPaisa + params.refundedAmountPaisa;
    if (nextRefundTotal > payment.receivedAmountPaisa) {
      throw new BadRequestError("Refund amount exceeds the collected amount.");
    }

    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "REFUNDED",
        refundedAmountPaisa: nextRefundTotal,
        refundedAt: new Date(),
        refundedById: params.adminId,
        refundNote: params.refundNote,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.adminId,
        action: "PAYMENT_REFUNDED",
        entityType: "Payment",
        entityId: payment.id,
        ipAddress: params.ipAddress ?? null,
        metadata: {
          orderId: params.orderId,
          refundedAmountPaisa: params.refundedAmountPaisa,
          totalRefundedPaisa: nextRefundTotal,
          refundNote: params.refundNote,
        },
      },
    });

    return updated;
  });
}
