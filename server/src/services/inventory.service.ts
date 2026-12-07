import type { Prisma } from "@greennest/database";
import { ConflictError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

export interface StockLineItem {
  productId: string | null;
  variantId: string | null;
  quantity: number;
  label?: string;
}

export async function reserveStockTx(
  tx: Prisma.TransactionClient,
  orderId: string,
  items: StockLineItem[],
  actorId: string | null,
): Promise<void> {
  for (const item of items) {
    if (!item.productId) {
      throw new ConflictError("Product reference missing during stock reservation.", "INVALID_PRODUCT");
    }

    if (item.variantId) {
      const updated = await tx.$executeRaw`
        UPDATE "ProductVariant"
        SET "reservedStock" = "reservedStock" + ${item.quantity},
            "updatedAt" = NOW()
        WHERE "id" = ${item.variantId}
          AND "productId" = ${item.productId}
          AND "isActive" = true
          AND ("stock" - "reservedStock") >= ${item.quantity}
      `;
      if (updated === 0) {
        throw new ConflictError(
          `Insufficient stock available for ${item.label ?? "selected variant"}.`,
          "INSUFFICIENT_STOCK",
        );
      }
    } else {
      const updated = await tx.$executeRaw`
        UPDATE "Product"
        SET "reservedStock" = "reservedStock" + ${item.quantity},
            "updatedAt" = NOW()
        WHERE "id" = ${item.productId}
          AND "isPublished" = true
          AND ("stock" - "reservedStock") >= ${item.quantity}
      `;
      if (updated === 0) {
        throw new ConflictError(
          `Insufficient stock available for ${item.label ?? "selected product"}.`,
          "INSUFFICIENT_STOCK",
        );
      }
    }

    await tx.stockMovement.create({
      data: {
        productId: item.productId,
        variantId: item.variantId,
        orderId,
        onHandDelta: 0,
        reservedDelta: item.quantity,
        reason: "ORDER_RESERVED",
        referenceId: orderId,
        performedById: actorId,
        note: "Reserved during checkout",
      },
    });
  }
}

export async function commitReservedStockTx(
  tx: Prisma.TransactionClient,
  orderId: string,
  items: StockLineItem[],
  actorId: string | null,
): Promise<void> {
  for (const item of items) {
    if (!item.productId) continue;

    if (item.variantId) {
      const updated = await tx.$executeRaw`
        UPDATE "ProductVariant"
        SET "stock" = "stock" - ${item.quantity},
            "reservedStock" = "reservedStock" - ${item.quantity},
            "updatedAt" = NOW()
        WHERE "id" = ${item.variantId}
          AND "stock" >= ${item.quantity}
          AND "reservedStock" >= ${item.quantity}
      `;
      if (updated === 0) {
        throw new ConflictError("Failed to commit reserved variant stock.", "STOCK_COMMIT_CONFLICT");
      }
    } else {
      const updated = await tx.$executeRaw`
        UPDATE "Product"
        SET "stock" = "stock" - ${item.quantity},
            "reservedStock" = "reservedStock" - ${item.quantity},
            "updatedAt" = NOW()
        WHERE "id" = ${item.productId}
          AND "stock" >= ${item.quantity}
          AND "reservedStock" >= ${item.quantity}
      `;
      if (updated === 0) {
        throw new ConflictError("Failed to commit reserved product stock.", "STOCK_COMMIT_CONFLICT");
      }
    }

    await tx.stockMovement.create({
      data: {
        productId: item.productId,
        variantId: item.variantId,
        orderId,
        onHandDelta: -item.quantity,
        reservedDelta: -item.quantity,
        reason: "ORDER_COMMITTED",
        referenceId: orderId,
        performedById: actorId,
        note: "Committed on order confirmation",
      },
    });
  }
}

export async function releaseReservedStockTx(
  tx: Prisma.TransactionClient,
  orderId: string,
  items: StockLineItem[],
  actorId: string | null,
  note: string,
): Promise<void> {
  for (const item of items) {
    if (!item.productId) continue;

    if (item.variantId) {
      await tx.$executeRaw`
        UPDATE "ProductVariant"
        SET "reservedStock" = GREATEST(0, "reservedStock" - ${item.quantity}),
            "updatedAt" = NOW()
        WHERE "id" = ${item.variantId}
      `;
    } else {
      await tx.$executeRaw`
        UPDATE "Product"
        SET "reservedStock" = GREATEST(0, "reservedStock" - ${item.quantity}),
            "updatedAt" = NOW()
        WHERE "id" = ${item.productId}
      `;
    }

    await tx.stockMovement.create({
      data: {
        productId: item.productId,
        variantId: item.variantId,
        orderId,
        onHandDelta: 0,
        reservedDelta: -item.quantity,
        reason: "ORDER_RELEASED",
        referenceId: orderId,
        performedById: actorId,
        note,
      },
    });
  }
}

export async function restoreCommittedStockTx(
  tx: Prisma.TransactionClient,
  orderId: string,
  items: StockLineItem[],
  actorId: string | null,
  note: string,
): Promise<void> {
  for (const item of items) {
    if (!item.productId) continue;

    if (item.variantId) {
      await tx.$executeRaw`
        UPDATE "ProductVariant"
        SET "stock" = "stock" + ${item.quantity},
            "updatedAt" = NOW()
        WHERE "id" = ${item.variantId}
      `;
    } else {
      await tx.$executeRaw`
        UPDATE "Product"
        SET "stock" = "stock" + ${item.quantity},
            "updatedAt" = NOW()
        WHERE "id" = ${item.productId}
      `;
    }

    await tx.stockMovement.create({
      data: {
        productId: item.productId,
        variantId: item.variantId,
        orderId,
        onHandDelta: item.quantity,
        reservedDelta: 0,
        reason: "ORDER_CANCELLED_RESTOCK",
        referenceId: orderId,
        performedById: actorId,
        note,
      },
    });
  }
}

async function releaseExpiredOrderInsideTx(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<boolean> {
  const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT o."id"
    FROM "Order" o
    WHERE o."id" = ${orderId}
      AND o."status" = 'PENDING'
      AND o."stockCommittedAt" IS NULL
      AND o."reservationReleasedAt" IS NULL
      AND o."reservationExpiresAt" IS NOT NULL
      AND o."reservationExpiresAt" <= NOW()
      AND NOT EXISTS (
        SELECT 1 FROM "Payment" p
        WHERE p."orderId" = o."id" AND p."status" = 'VERIFIED'
      )
    FOR UPDATE SKIP LOCKED
  `;

  if (lockedRows.length === 0) {
    return false;
  }

  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });
  if (!order) return false;

  await tx.order.update({
    where: { id: orderId },
    data: {
      status: "CANCELLED",
      reservationReleasedAt: new Date(),
      cancellationReason: "RESERVATION_EXPIRED",
    },
  });

  await tx.payment.updateMany({
    where: {
      orderId,
      status: { in: ["PENDING", "PENDING_VERIFICATION"] },
    },
    data: { status: "FAILED" },
  });

  await releaseReservedStockTx(
    tx,
    orderId,
    order.items.map((item) => ({
      productId: item.productId,
      variantId: item.variantId,
      quantity: item.quantity,
    })),
    null,
    "Reservation expired automatically",
  );

  await tx.auditLog.create({
    data: {
      actorId: null,
      action: "ORDER_EXPIRED",
      entityType: "Order",
      entityId: orderId,
      metadata: {
        orderNumber: order.orderNumber,
        reason: "RESERVATION_EXPIRED",
      },
    },
  });

  return true;
}

export async function expireSingleOrderIfOverdue(orderId: string): Promise<boolean> {
  return prisma.$transaction((tx) => releaseExpiredOrderInsideTx(tx, orderId));
}

export async function expireOverdueReservations(limit = 25): Promise<number> {
  const candidates = await prisma.order.findMany({
    where: {
      status: "PENDING",
      stockCommittedAt: null,
      reservationReleasedAt: null,
      reservationExpiresAt: {
        not: null,
        lte: new Date(),
      },
    },
    select: { id: true },
    take: limit,
    orderBy: { reservationExpiresAt: "asc" },
  });

  let releasedCount = 0;
  for (const candidate of candidates) {
    const released = await prisma.$transaction((tx) =>
      releaseExpiredOrderInsideTx(tx, candidate.id),
    );
    if (released) {
      releasedCount += 1;
    }
  }
  return releasedCount;
}
