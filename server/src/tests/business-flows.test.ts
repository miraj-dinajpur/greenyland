import crypto from "node:crypto";
import http from "node:http";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../config/env.js";
import { prisma, pool } from "../lib/prisma.js";
import { resetJwksCacheForTests } from "../middleware/auth.js";
import { expireOverdueReservations } from "../services/inventory.service.js";
import { createApp } from "../app.js";

describe("GreenNest Backend Integration: Auth, Orders, Inventory & Manual Payments", () => {
  const app = createApp();
  let jwksServer: http.Server;
  let privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

  let customerAId: string;
  let customerBId: string;
  let adminId: string;
  let categoryId: string;
  let productId: string;
  let shippingZoneId: string;

  async function signTestJwt(userId: string, email: string, role: string) {
    return new SignJWT({ id: userId, email, role })
      .setProtectedHeader({ alg: "EdDSA", kid: "test-key-1" })
      .setSubject(userId)
      .setIssuer(env.BETTER_AUTH_ISSUER)
      .setAudience(env.BETTER_AUTH_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime("15m")
      .sign(privateKey);
  }

  beforeAll(async () => {
    const pair = await generateKeyPair("EdDSA");
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = "test-key-1";
    publicJwk.alg = "EdDSA";
    publicJwk.use = "sig";

    jwksServer = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ keys: [publicJwk] }));
    });

    await new Promise<void>((resolve) => {
      jwksServer.listen(0, "127.0.0.1", () => resolve());
    });
    const address = jwksServer.address();
    if (address && typeof address === "object") {
      env.BETTER_AUTH_JWKS_URL = `http://127.0.0.1:${address.port}/jwks`;
    }
    resetJwksCacheForTests();

    const suffix = crypto.randomBytes(4).toString("hex");
    const [custA, custB, admin, cat, zone] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Customer A",
          email: `cust-a-${suffix}@example.com`,
          role: "CUSTOMER",
        },
      }),
      prisma.user.create({
        data: {
          name: "Customer B",
          email: `cust-b-${suffix}@example.com`,
          role: "CUSTOMER",
        },
      }),
      prisma.user.create({
        data: {
          name: "Nursery Admin",
          email: `admin-${suffix}@example.com`,
          role: "ADMIN",
        },
      }),
      prisma.category.create({
        data: {
          name: `Test Plants ${suffix}`,
          slug: `test-plants-${suffix}`,
        },
      }),
      prisma.shippingZone.findFirstOrThrow({
        where: { name: "Dhaka Metro" },
      }),
    ]);

    customerAId = custA.id;
    customerBId = custB.id;
    adminId = admin.id;
    categoryId = cat.id;
    shippingZoneId = zone.id;

    const prod = await prisma.product.create({
      data: {
        categoryId,
        name: "Test Ficus Plant",
        slug: `test-ficus-${suffix}`,
        sku: `TEST-FIC-${suffix}`,
        description: "Test botanical product for integration verification.",
        pricePaisa: 50000, // ৳500
        discountPricePaisa: 40000, // ৳400
        stock: 5,
        reservedStock: 0,
        hasVariants: false,
        isPublished: true,
      },
    });
    productId = prod.id;
  });

  afterAll(async () => {
    await prisma.order.deleteMany({
      where: { userId: { in: [customerAId, customerBId] } },
    });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.user.deleteMany({
      where: { id: { in: [customerAId, customerBId, adminId] } },
    });
    await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
    await prisma.$disconnect();
    await pool.end();
  });

  it("enforces CUSTOMER vs ADMIN authorization on protected endpoints", async () => {
    const custToken = await signTestJwt(customerAId, "cust-a@example.com", "CUSTOMER");

    const unauthRes = await request(app).get("/api/orders");
    expect(unauthRes.status).toBe(401);

    const adminDenied = await request(app)
      .get("/api/admin/dashboard")
      .set("Authorization", `Bearer ${custToken}`);
    expect(adminDenied.status).toBe(403);
  });

  it("recalculates totals on server, handles bKash rejection, blocks TrxID reuse, and atomically verifies new attempt", async () => {
    const custToken = await signTestJwt(customerAId, "cust-a@example.com", "CUSTOMER");
    const custBToken = await signTestJwt(customerBId, "cust-b@example.com", "CUSTOMER");
    const adminToken = await signTestJwt(adminId, "admin@example.com", "ADMIN");

    const firstTrx = `BKH${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    // Buy Now 2 units (2 * ৳400 = ৳800 = 80000 paisa + Dhaka ৳70 = 7000 paisa => 87000 paisa)
    const checkoutRes = await request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${custToken}`)
      .send({
        shippingAddress: {
          label: "Home",
          recipientName: "Customer A",
          phone: "01711111111",
          division: "Dhaka",
          district: "Dhaka",
          upazila: "Dhanmondi",
          area: "Road 5",
          streetAddress: "House 10",
        },
        shippingZoneId,
        paymentMethod: "BKASH",
        buyNowItem: { productId, quantity: 2 },
        mfsPayment: {
          senderPhone: "01711111111",
          transactionId: firstTrx.toLowerCase(),
          submittedAmountPaisa: 100, // tampered client amount ignored by server expectation
        },
      });

    expect(checkoutRes.status).toBe(201);
    expect(checkoutRes.body.data.totalAmountPaisa).toBe(87000);
    expect(checkoutRes.body.data.paymentStatus).toBe("PENDING_VERIFICATION");

    const orderId = checkoutRes.body.data.orderId as string;

    // Customer B cannot access Customer A's order
    const forbiddenOrder = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", `Bearer ${custBToken}`);
    expect(forbiddenOrder.status).toBe(404);

    // Stock reserved = 2
    const reservedCheck = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(reservedCheck.stock).toBe(5);
    expect(reservedCheck.reservedStock).toBe(2);

    // Customer sees masked senderPhone & TrxID
    const orderDetail = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", `Bearer ${custToken}`);
    expect(orderDetail.status).toBe(200);
    expect(orderDetail.body.data.payments[0].senderPhone).toBe("017****1111");
    expect(orderDetail.body.data.payments[0].normalizedTransactionId).toMatch(/^\*{4}/);

    const paymentId = orderDetail.body.data.payments[0].id as string;

    // Admin rejects the first payment attempt
    const rejectRes = await request(app)
      .post(`/api/admin/orders/${orderId}/payments/${paymentId}/reject`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ verificationNote: "Submitted amount did not match statement" });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe("REJECTED");

    // Attempting to reuse rejected TrxID must be blocked
    const reuseRes = await request(app)
      .post(`/api/orders/${orderId}/payments/resubmit`)
      .set("Authorization", `Bearer ${custToken}`)
      .send({
        method: "BKASH",
        senderPhone: "01711111111",
        transactionId: firstTrx,
        submittedAmountPaisa: 87000,
      });
    expect(reuseRes.status).toBe(409);

    // Resubmit with a new TrxID succeeds and preserves attempt history
    const secondTrx = `BKH${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const resubmitRes = await request(app)
      .post(`/api/orders/${orderId}/payments/resubmit`)
      .set("Authorization", `Bearer ${custToken}`)
      .send({
        method: "BKASH",
        senderPhone: "01711111111",
        transactionId: secondTrx,
        submittedAmountPaisa: 87000,
      });
    expect(resubmitRes.status).toBe(201);
    const secondPaymentId = resubmitRes.body.data.id as string;

    // Admin verifies wrong amount -> must fail and roll back
    const badVerify = await request(app)
      .post(`/api/admin/orders/${orderId}/payments/${secondPaymentId}/verify`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        method: "BKASH",
        transactionId: secondTrx,
        verifiedSenderPhone: "01711111111",
        receivedAmountPaisa: 50000,
      });
    expect(badVerify.status).toBe(400);

    // Admin verifies exact details -> atomic confirmation & stock commitment
    const goodVerify = await request(app)
      .post(`/api/admin/orders/${orderId}/payments/${secondPaymentId}/verify`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        method: "BKASH",
        transactionId: secondTrx,
        verifiedSenderPhone: "01711111111",
        receivedAmountPaisa: 87000,
        verificationNote: "Matched bKash statement",
      });
    expect(goodVerify.status).toBe(200);
    expect(goodVerify.body.data.order.status).toBe("CONFIRMED");
    expect(goodVerify.body.data.payment.status).toBe("VERIFIED");

    const afterCommit = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(afterCommit.stock).toBe(3);
    expect(afterCommit.reservedStock).toBe(0);

    // Dashboard revenue reflects 87000 gross & net; refunding 20000 reduces net to 67000
    const dash1 = await request(app)
      .get("/api/admin/dashboard")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(dash1.body.data.revenue.netCollectedRevenuePaisa).toBeGreaterThanOrEqual(87000);

    const refundRes = await request(app)
      .post(`/api/admin/orders/${orderId}/payments/${secondPaymentId}/refund`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        refundedAmountPaisa: 20000,
        refundNote: "Partial goodwill refund",
      });
    expect(refundRes.status).toBe(200);
    expect(refundRes.body.data.status).toBe("REFUNDED");
    expect(refundRes.body.data.refundedAmountPaisa).toBe(20000);
  });

  it("handles COD confirmation separately from cash collection and expires overdue reservations idempotently", async () => {
    const custToken = await signTestJwt(customerAId, "cust-a@example.com", "CUSTOMER");
    const adminToken = await signTestJwt(adminId, "admin@example.com", "ADMIN");

    // Order 1: COD flow
    const codRes = await request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${custToken}`)
      .send({
        shippingAddress: {
          label: "Home",
          recipientName: "Customer A",
          phone: "01711111111",
          division: "Dhaka",
          district: "Dhaka",
          upazila: "Dhanmondi",
          area: "Road 5",
          streetAddress: "House 10",
        },
        shippingZoneId,
        paymentMethod: "COD",
        buyNowItem: { productId, quantity: 1 },
      });
    expect(codRes.status).toBe(201);
    const codOrderId = codRes.body.data.orderId as string;

    // Confirm COD order -> order becomes CONFIRMED, payment stays PENDING
    const confirmCodOrder = await request(app)
      .patch(`/api/admin/orders/${codOrderId}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: "CONFIRMED" });
    expect(confirmCodOrder.status).toBe(200);
    expect(confirmCodOrder.body.data.status).toBe("CONFIRMED");

    const codOrderAfterConfirm = await prisma.order.findUniqueOrThrow({
      where: { id: codOrderId },
      include: { payments: true },
    });
    expect(codOrderAfterConfirm.payments[0]?.status).toBe("PENDING");

    // Collect COD cash -> payment becomes VERIFIED
    const collectRes = await request(app)
      .post(`/api/admin/orders/${codOrderId}/payments/${codOrderAfterConfirm.payments[0]!.id}/collect-cod`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ receivedAmountPaisa: codOrderAfterConfirm.totalAmountPaisa });
    expect(collectRes.status).toBe(200);
    expect(collectRes.body.data.status).toBe("VERIFIED");

    // Order 2: Overdue reservation expiry
    const expRes = await request(app)
      .post("/api/checkout")
      .set("Authorization", `Bearer ${custToken}`)
      .send({
        shippingAddress: {
          label: "Home",
          recipientName: "Customer A",
          phone: "01711111111",
          division: "Dhaka",
          district: "Dhaka",
          upazila: "Dhanmondi",
          area: "Road 5",
          streetAddress: "House 10",
        },
        shippingZoneId,
        paymentMethod: "COD",
        buyNowItem: { productId, quantity: 1 },
      });
    expect(expRes.status).toBe(201);
    const expOrderId = expRes.body.data.orderId as string;

    await prisma.order.update({
      where: { id: expOrderId },
      data: { reservationExpiresAt: new Date(Date.now() - 60_000) },
    });

    const firstSweep = await expireOverdueReservations();
    expect(firstSweep).toBe(1);
    const secondSweep = await expireOverdueReservations();
    expect(secondSweep).toBe(0);

    const expiredOrder = await prisma.order.findUniqueOrThrow({ where: { id: expOrderId } });
    expect(expiredOrder.status).toBe("CANCELLED");
    expect(expiredOrder.reservationReleasedAt).not.toBeNull();
  });
});
