# GreenNest — System Architecture & Design Specification

This document records the Milestone 1 architecture for **GreenNest**, a production-ready plant and nursery e-commerce platform for Bangladesh (`BDT / ৳`, `Asia/Dhaka`).

---

## 1. High-Level Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         Customer & Admin Browsers                       │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ HTTPS (Same-Origin)
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│              client/ — Next.js 16 (App Router, React 19, TS)            │
│  • Server Components for SEO (catalog, category, product pages)         │
│  • Tailwind CSS v4 + shadcn/ui + Lucide + React Hook Form + Zod         │
│  • Zustand for lightweight client UI state (cart drawer, UI controls)   │
│  • Better Auth (/api/auth/[...all]) + Google OAuth + EdDSA JWT issuer   │
│  • Same-origin API proxy (/api/v1/* -> API_INTERNAL_URL/api/*)          │
└───────────────┬───────────────────────────────────┬─────────────────────┘
                │                                   │
                │ Own PrismaClient + pg.Pool        │ Server-to-Server / Proxy
                │ (@greennest/database schema)      │ Bearer JWT + gn_guest_cart
                ▼                                   ▼
┌───────────────────────────────┐   ┌─────────────────────────────────────┐
│   PostgreSQL (Managed/Local)  │◄──┤   server/ — Express 5 (Node 24, TS) │
│   • Prisma 7 + adapter-pg     │   │   • Own PrismaClient + pg.Pool      │
│   • Integer paisa money       │   │   • Products, Cart, Checkout, Stock │
│   • Partial unique indexes    │   │   • Idempotent Expiry Worker        │
│   • Row locks & Audit Logs    │   │   • Manual bKash / Nagad / COD      │
└───────────────────────────────┘   │   • Admin APIs + Audit Logging      │
                                    └──────┬───────────────┬──────────────┘
                                           │               │
                             ┌─────────────▼───┐     ┌─────▼──────────┐
                             │   Cloudinary    │     │  Resend + PDF  │
                             │ (Product Images)│     │ (Emails + Inv) │
                             └─────────────────┘     └────────────────┘
```

---

## 2. Shared Prisma Package, Compatibility & Runtime Connection Pools

- **Package Version Pinning:** In Milestone 2, pin compatible Prisma 7 (`prisma`, `@prisma/client`, `@prisma/adapter-pg`), Better Auth (`better-auth`, `@better-auth/prisma-adapter`), Next.js 16, React 19, Tailwind CSS v4, and Express 5 versions in `package.json` rather than floating `latest` tags.
- **Shared Package (`@greennest/database`):**
  - Owns **one** `prisma/schema.prisma`, **one** migrations folder, and a **shared client factory** (`createPrismaClient(connectionString)`) configured with `@prisma/adapter-pg` and `pg.Pool`.
- **Separate Runtime Processes & Pools:**
  - `client/` (Next.js) and `server/` (Express) execute in **separate Node.js processes** (and may deploy to separate hosts). Therefore, each process creates its **own** `PrismaClient` instance and its **own** `pg.Pool` using `createPrismaClient(process.env.DATABASE_URL)` (cached on `globalThis` inside each process in development to prevent hot-reload pool exhaustion).
- **Production Connection-Pool Considerations:**
  - Express (long-lived server process): configure a bounded `pg.Pool` (`max: 10–20` depending on DB tier and instance count).
  - Next.js (if deployed on serverless/multi-worker hosting): keep `pg.Pool` `max` low (e.g., `max: 3–5` per worker) or connect through a transaction pooler (PgBouncer / Neon pooled endpoint / Supabase pooler) while passing the direct PostgreSQL connection string (`DIRECT_URL` or direct `DATABASE_URL`) when running Prisma migrations.

---

## 3. Better Auth & JWT Integration

Follow the official Better Auth JWT and Prisma adapter documentation for the installed package version:

1. **Better Auth Server Config (`client/src/lib/auth.ts`):**
   - Uses `prismaAdapter(prisma, { provider: "postgresql" })` with Next.js's `PrismaClient`.
   - `user.additionalFields.role`: `{ type: "string", defaultValue: "CUSTOMER", input: false, returned: true }` — public signup can never assign or escalate roles.
   - Enables `emailAndPassword` and `google` OAuth.
   - Registers `jwt()` plugin (`better-auth/plugins`):
     - Configures `issuer: env.BETTER_AUTH_URL`, `audience: env.BETTER_AUTH_URL`, `expirationTime: "15m"`, and `definePayload` returning `{ id: user.id, email: user.email, role: user.role }`.
     - Exposes `/api/auth/token` and `/api/auth/jwks` (default asymmetric `EdDSA` / `Ed25519`).
2. **Browser Client (`client/src/lib/auth-client.ts`):**
   - Configures `createAuthClient({ plugins: [jwtClient()] })` from `better-auth/client/plugins`.
   - Browser components call `const { data, error } = await authClient.token()` and send `Authorization: Bearer ${data.token}` to `/api/v1/*` (proxied by Next.js to `API_INTERNAL_URL`).
3. **Next.js Server Components & Route Handlers:**
   - Retrieve a JWT server-side using `await auth.api.getToken({ headers: await headers() })` (or `request.headers` in Route Handlers) and pass `Authorization: Bearer ${tokenData.token}` when calling `API_INTERNAL_URL`. Verify the exact `auth.api.getToken` TypeScript signature against the installed `better-auth` version during Milestone 2/3 before relying on it.
4. **Express Verification (`server/src/middleware/auth.ts`):**
   - Uses `jose` (`createRemoteJWKSet(new URL(env.BETTER_AUTH_JWKS_URL))` + `jwtVerify`) to verify signature, `issuer: env.BETTER_AUTH_ISSUER`, `audience: env.BETTER_AUTH_AUDIENCE`, `exp`, and `requiredClaims: ["sub", "exp"]`.
   - Queries PostgreSQL via Express's `PrismaClient` to load the authoritative `User` (`id`, `role`, `isActive`) so suspended users or demoted admins are blocked immediately.

---

## 4. Money, Timezone & Localization Standards

- **Money Storage (`Int` Paisa):** All monetary columns in PostgreSQL use `INTEGER` (`Int` in Prisma) representing **paisa** (`৳1.00 = 100 paisa`; `৳100 = 10000 paisa`). Zero `Float` or `Decimal` math is used for money.
- **Shared Utilities (`@greennest/shared`):** `takaToPaisa`, `paisaToTaka`, and `formatBDT` handle conversion and display formatting (`৳`).
- **Timezone:** Stored in UTC in PostgreSQL; formatted in `Asia/Dhaka` (`UTC+06:00`) for order timelines, dashboards, emails, and PDF invoices.

---

## 5. Database Schema & Constraints

### Core Models
- **Auth & Customer:** `User` (`role`: `CUSTOMER` | `ADMIN`, `isActive`), `Session`, `Account`, `Verification`, `Jwks`, `Address` (BD Division/District/Upazila/Area/Postal), `WishlistItem`.
- **Catalog & Inventory:**
  - `Category` (`slug` unique)
  - `Product` (`pricePaisa`, `discountPricePaisa`, `stock`, `reservedStock`, `hasVariants`, `isPublished`, `isFeatured`, `isLivePlant`, optional botanical fields)
  - `ProductImage` (Cloudinary `url`, `publicId`)
  - `ProductVariant` (`pricePaisa`, `discountPricePaisa`, `stock`, `reservedStock`, plant/pot dimensions)
  - `StockMovement`:
    - `id`, `productId`, `variantId` (nullable), `orderId` (nullable)
    - **`onHandDelta` (`Int`)**: change to physical `stock`
    - **`reservedDelta` (`Int`)**: change to `reservedStock`
    - `reason` (`StockMovementReason` enum):
      - `ORDER_RESERVED` (`onHandDelta: 0, reservedDelta: +qty`)
      - `ORDER_COMMITTED` (`onHandDelta: -qty, reservedDelta: -qty`)
      - `ORDER_RELEASED` (`onHandDelta: 0, reservedDelta: -qty`)
      - `ORDER_CANCELLED_RESTOCK` (`onHandDelta: +qty, reservedDelta: 0`)
      - `RETURN_RESTOCK` (`onHandDelta: +salableQty, reservedDelta: 0`)
      - `RETURN_DAMAGED` (`onHandDelta: 0, reservedDelta: 0`)
      - `RESTOCK` (`onHandDelta: +qty, reservedDelta: 0`)
      - `MANUAL_ADJUSTMENT` (`onHandDelta: ±qty, reservedDelta: 0`)
    - `referenceId`, `note`, `performedById` (nullable), `createdAt`
- **Cart:** `Cart` (`userId` unique nullable, `guestTokenHash` unique nullable, `expiresAt`), `CartItem` (unique `[cartId, productId, variantId]`).
- **Orders, Payments & Returns:**
  - `Order`: `orderNumber` (unique), `invoiceNumber` (unique), frozen shipping snapshot, frozen pricing snapshot (`subtotalPaisa`, `discountTotalPaisa`, `shippingChargePaisa`, `totalAmountPaisa`), `status` (`OrderStatus`), `reservationExpiresAt`, `stockCommittedAt`, `reservationReleasedAt`, `stockRestockedAt`, `cancellationReason`.
  - `OrderItem`: frozen `productName`, `sku`, `variantLabel`, `imageUrl`, `quantity`, `unitPricePaisa`, `discountAmountPaisa`, `lineTotalPaisa`.
  - `Return`: `id`, `orderId`, `reason`, `note`, `createdById`, `createdAt`, `updatedAt` (supports multiple or partial returns per order).
  - `ReturnItem`: `id`, `returnId`, `orderItemId`, `quantityReturned` (`Int`), `condition` (`SALABLE` | `DAMAGED`), `restockedAt` (`DateTime?`), `restockedById` (`String?`), `note`, `createdAt`.
  - `Payment` (`Order` 1-to-many `Payment` for full attempt history):
    - `id`, `orderId`, `method` (`BKASH`, `NAGAD`, `COD`), `status` (`PaymentStatus`)
    - **Customer-submitted fields:** `senderPhone` (nullable for COD), `normalizedTransactionId` (trimmed uppercase, nullable for COD), `submittedAmountPaisa` (`Int`), `submittedAt`
    - **Server expected amount:** `expectedAmountPaisa` (`Int`)
    - **Admin-confirmed verification fields (populated only after manual check):** `verificationSource` (`MANUAL`), `verifiedSenderPhone` (nullable), `receivedAmountPaisa` (`Int?`, nullable until verified), `verifiedAt`, `verifiedById`, `verificationNote`
    - **Refund tracking fields:** `refundedAmountPaisa` (`Int`, default `0`), `refundedAt`, `refundedById`, `refundNote`
    - `createdAt`
- **Config & Audit:** `StoreSettings`, `ShippingZone` (`chargePaisa`), `Review`, `NewsletterSubscriber`, `AuditLog`.

### Critical Database Constraints (Migrations)
1. **Sellable Stock Invariant:** `CHECK ("stock" >= 0 AND "reservedStock" >= 0 AND "reservedStock" <= "stock")` on `Product` and `ProductVariant`.
2. **Refund Bound Invariant:**
   ```sql
   CHECK (
     "refundedAmountPaisa" >= 0
     AND (
       ("receivedAmountPaisa" IS NULL AND "refundedAmountPaisa" = 0)
       OR
       ("receivedAmountPaisa" IS NOT NULL
         AND "refundedAmountPaisa" <= "receivedAmountPaisa")
     )
   )
   ```
   Ensures `refundedAmountPaisa` is strictly `0` whenever `receivedAmountPaisa` is `NULL`, and never exceeds `receivedAmountPaisa` once collected.
3. **Canonical Transaction ID Uniqueness (All Statuses Including `REJECTED`):**
   ```sql
   CREATE UNIQUE INDEX "Payment_method_normalized_trx_unique_idx"
   ON "Payment" ("method", "normalizedTransactionId")
   WHERE "normalizedTransactionId" IS NOT NULL;
   ```
   A `normalizedTransactionId` (`trim().toUpperCase()`, matching `^[A-Z0-9]{6,32}$`) can **never** be reused for the same MFS method—even if the prior attempt was `REJECTED`.
4. **Single Active Payment Per Order (COD + MFS):**
   ```sql
   CREATE UNIQUE INDEX "Payment_one_active_per_order_idx"
   ON "Payment" ("orderId")
   WHERE "status" IN (
     'PENDING',
     'PENDING_VERIFICATION',
     'VERIFIED'
   );
   ```
   Ensures both COD `PENDING` payments and MFS `PENDING_VERIFICATION`/`VERIFIED` attempts are mutually exclusive per order, while `REJECTED`, `FAILED`, and `REFUNDED` attempts remain in payment history without blocking a new eligible attempt.

---

## 6. Order & Payment State Transitions & Revenue Accounting

### Status Enums
- **`OrderStatus`:** `PENDING`, `CONFIRMED`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`, `RETURNED`
- **`PaymentStatus`:** `PENDING`, `PENDING_VERIFICATION`, `VERIFIED`, `REJECTED`, `FAILED`, `REFUNDED`

### Allowed Transitions
- **Order:**
  - `PENDING` → `CONFIRMED` | `CANCELLED`
  - `CONFIRMED` → `PROCESSING` | `CANCELLED`
  - `PROCESSING` → `SHIPPED` | `CANCELLED`
  - `SHIPPED` → `DELIVERED` | `RETURNED` (failed delivery returned to nursery)
  - `DELIVERED` → `RETURNED`
  - `CANCELLED`, `RETURNED` → *(terminal)*
- **Payment:**
  - `PENDING` (COD initial) → `VERIFIED` (Admin confirms cash collected) | `FAILED` (cancelled prior to collection)
  - `PENDING_VERIFICATION` (MFS initial) → `VERIFIED` (atomic verification + order confirmation) | `REJECTED` (Admin rejects) | `FAILED` (order expired/cancelled prior to verification)
  - `VERIFIED` → `REFUNDED` (Admin records refund)
  - `REJECTED`, `FAILED`, `REFUNDED` → *(terminal; after `REJECTED`, customer creates a new `Payment` attempt with a new `normalizedTransactionId`)*

### Canonical Payment Workflows
1. **Manual bKash / Nagad (Manual Statement Check + Atomic Verification & Confirmation):**
   - Customer submits checkout + MFS details (`senderPhone`, `normalizedTransactionId`, `submittedAmountPaisa`) → `Order(PENDING)` + `Payment(PENDING_VERIFICATION)` + `StockMovement(ORDER_RESERVED, onHandDelta: 0, reservedDelta: +qty)` with non-null `reservationExpiresAt = now + 24h`. Never auto-verified.
   - The Admin manually checks the business's bKash/Nagad transaction record and submits confirmation details (`method`, `normalizedTransactionId`, `verifiedSenderPhone`, `receivedAmountPaisa`, optional `verificationNote`). Express never pretends to independently fetch external MFS transaction details.
   - Inside **one `prisma.$transaction`**, Express acquires row locks (`SELECT ... FOR UPDATE`) on `Order` and `Payment`, validates ALL preconditions:
     1. `Payment.method` is `BKASH` or `NAGAD` and matches the Admin's confirmation method.
     2. `Payment.normalizedTransactionId` matches the confirmed TrxID.
     3. `verifiedSenderPhone` matches `Payment.senderPhone` (and is a valid BD phone number).
     4. `receivedAmountPaisa` equals `Payment.expectedAmountPaisa` and `Order.totalAmountPaisa`.
     5. `Payment.status === 'PENDING_VERIFICATION'`.
     6. `Order.status === 'PENDING'`, `stockCommittedAt IS NULL`, `reservationReleasedAt IS NULL`, and **`Order.reservationExpiresAt IS NOT NULL AND Order.reservationExpiresAt > NOW()`** (a `null` expiry never bypasses validation).
   - Atomically in the same transaction:
     1. Marks `Payment` → `VERIFIED` (`verifiedSenderPhone`, `receivedAmountPaisa`, `verifiedAt`, `verifiedById`, `verificationNote`).
     2. Marks `Order` → `CONFIRMED`, `stockCommittedAt = NOW()`, `reservationExpiresAt = null`.
     3. Commits stock for each `OrderItem` (`stock -= qty`, `reservedStock -= qty`) and logs `StockMovement(ORDER_COMMITTED, onHandDelta: -qty, reservedDelta: -qty)`.
     4. Inserts `AuditLog(PAYMENT_VERIFIED_AND_ORDER_CONFIRMED)`.
   - Any validation or write failure rolls back all steps together. Once `CONFIRMED` with `stockCommittedAt` set, the expiry worker can never cancel the order.

2. **Cash on Delivery (`COD`):**
   - Checkout creates `Order(PENDING)` + `Payment(method: COD, status: PENDING)` + `StockMovement(ORDER_RESERVED, onHandDelta: 0, reservedDelta: +qty)` with non-null `reservationExpiresAt = now + 48h`.
   - **Order Confirmation (Separate Event):** Admin confirms the order (`PENDING` → `CONFIRMED`, committing stock via `ORDER_COMMITTED` and clearing `reservationExpiresAt`, logged in `AuditLog`). `Payment` **remains `PENDING` (unpaid)** through `PROCESSING`, `SHIPPED`, and `DELIVERED`.
   - **Cash Collection Confirmation (Separate Event):** Only after cash is physically collected does an authorized Admin confirm collection inside a locked `prisma.$transaction` (`FOR UPDATE` on `Order` and `Payment`). Express validates `Payment.method === 'COD'`, `Payment.status === 'PENDING'`, and that the actual `receivedAmountPaisa` matches `Payment.expectedAmountPaisa` and `Order.totalAmountPaisa` before marking `Payment` (`PENDING` → `VERIFIED`), persisting `receivedAmountPaisa`, `verifiedAt`, `verifiedById`, and logging `AuditLog(COD_PAYMENT_COLLECTED)`.

3. **Rejected Payment & Resubmission:**
   - Admin marks `Payment(PENDING_VERIFICATION)` → `REJECTED` with `verificationNote` + `AuditLog`.
   - The rejected `normalizedTransactionId` remains permanently blocked for that MFS method.
   - `Order` stays `PENDING` with a refreshed non-null `reservationExpiresAt = now + 2h`. Customer submits a **new** `Payment` attempt (`PENDING_VERIFICATION`) with a new, unused `normalizedTransactionId`, preserving full attempt history.

### Dashboard Revenue Accounting
Admin dashboard revenue metrics MUST distinguish:
- **Gross Verified Collections:** `SUM(receivedAmountPaisa)` across all payments that were ever verified (`verifiedAt IS NOT NULL`, including payments subsequently marked `REFUNDED`).
- **Total Refunds:** `SUM(refundedAmountPaisa)` across all payments (`refundedAmountPaisa > 0`, handling both full `REFUNDED` payments and partial refunds).
- **Net Collected Revenue:** `Gross Verified Collections − Total Refunds` (`SUM(COALESCE(receivedAmountPaisa, 0) - refundedAmountPaisa)` where `verifiedAt IS NOT NULL`).
Do not calculate net revenue using only `status = 'VERIFIED'`. `PENDING`, `PENDING_VERIFICATION`, `REJECTED`, and `FAILED` payments are never counted in Gross Verified Collections or Net Collected Revenue.

---

## 7. Inventory Reservation, Safe Cancellation & Expiry Workflow

1. **Reservation (`PENDING`):** Checkout atomically checks `("stock" - "reservedStock") >= qty`, increments `reservedStock`, sets non-null `Order.reservationExpiresAt`, and writes `StockMovement(ORDER_RESERVED, onHandDelta: 0, reservedDelta: +qty)`.
2. **Pre-Dispatch Uncommitted Cancellation (`PENDING`):**
   - Guards `stockCommittedAt IS NULL AND reservationReleasedAt IS NULL`.
   - Moves `Order` → `CANCELLED`, sets `reservationReleasedAt = NOW()`, decrements `reservedStock -= qty`, marks non-verified `Payment` rows `FAILED`, and logs `StockMovement(ORDER_RELEASED, onHandDelta: 0, reservedDelta: -qty)`.
3. **Committed Pre-Dispatch Cancellation (`CONFIRMED` / `PROCESSING`):**
   - Guards `stockCommittedAt IS NOT NULL AND stockRestockedAt IS NULL`.
   - Requires explicit Admin confirmation that the physical items are available and salable before restoring physical `stock` **exactly once** using `stockRestockedAt` (`stockRestockedAt = NOW()`), incrementing `stock += qty`, and logging `StockMovement(ORDER_CANCELLED_RESTOCK, onHandDelta: +qty, reservedDelta: 0)` + `AuditLog`.
4. **Shipped / Delivered Orders (`SHIPPED` / `DELIVERED`) & Independent Return/Restocking Process:**
   - Shipped/delivered orders **cannot** be cancelled or auto-restocked.
   - Separate **Return & Restocking Process (`Return` + `ReturnItem`):**
     - Creates `Return` and `ReturnItem` records so multiple or partial returns per order can be tracked independently (server validates inside a locked transaction that cumulative `quantityReturned` for an `orderItemId` never exceeds `OrderItem.quantity`).
     - After physical inspection at the nursery, an authorized Admin executes an explicit restock action per `ReturnItem` inside `prisma.$transaction` (`FOR UPDATE` on `ReturnItem`, guarded by `restockedAt IS NULL`).
     - Atomically sets `restockedAt = NOW()` and `restockedById`: if `condition === 'SALABLE'`, increments `stock += quantityReturned` and logs `StockMovement(RETURN_RESTOCK, onHandDelta: +quantityReturned, reservedDelta: 0)`; if `condition === 'DAMAGED'`, keeps `stock` unchanged and logs `StockMovement(RETURN_DAMAGED, onHandDelta: 0, reservedDelta: 0)`, plus `AuditLog`.
     - Guarding `restockedAt IS NULL` on `ReturnItem` guarantees every item-level restock is strictly idempotent.
5. **Idempotent Multi-Worker Expiry:**
   - Express runs a periodic worker (and a lazy check on order/payment actions) inside `prisma.$transaction`:
     - Uses `SELECT "id" FROM "Order" WHERE "status" = 'PENDING' AND "stockCommittedAt" IS NULL AND "reservationReleasedAt" IS NULL AND "reservationExpiresAt" IS NOT NULL AND "reservationExpiresAt" <= NOW() FOR UPDATE SKIP LOCKED`
     - Verifies no `Payment` with `status = 'VERIFIED'` exists on that order.
     - Atomically marks `Order` → `CANCELLED` (`RESERVATION_EXPIRED`, `reservationReleasedAt = NOW()`), releases `reservedStock`, marks non-verified payments `FAILED`, and logs `StockMovement(ORDER_RELEASED, onHandDelta: 0, reservedDelta: -qty)` + `AuditLog(ORDER_EXPIRED)`.
   - `FOR UPDATE SKIP LOCKED` + `reservationReleasedAt IS NULL` ensures multiple server instances or an admin verification race can never double-release stock or cancel a verified order.

---

## 8. Guest Cart, Payment Privacy, Environment & Future VerifyTaka

- **Guest Cart:** Server-issued opaque `httpOnly`, `SameSite=Lax` cookie `gn_guest_cart` (SHA-256 `guestTokenHash` in PostgreSQL), flowing seamlessly through the Next.js same-origin proxy (`/api/v1/*` → `API_INTERNAL_URL/api/*`). Merged inside a transaction on login via `POST /api/v1/cart/merge`.
- **Payment Privacy:** Strict owner/admin checks; `senderPhone` (`017****5678`) and `normalizedTransactionId` (`****9X2K`) masked in list views, tracking, and invoices; raw values never logged to stdout; full details visible only to `ADMIN`s in verification workflows.
- **Environment Loading:**
  - `client/.env.local` (Next.js & Better Auth): `NODE_ENV`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_BRAND_NAME`, `API_INTERNAL_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
  - `server/.env` (Express): `NODE_ENV`, `PORT`, `CLIENT_URL`, `DATABASE_URL`, `BETTER_AUTH_ISSUER`, `BETTER_AUTH_AUDIENCE`, `BETTER_AUTH_JWKS_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`.
  - **Prisma CLI (`packages/database/prisma.config.ts`):** Loads `DATABASE_URL` from `process.env` (falling back to `../../server/.env` in local dev) so no duplicate `.env` is kept in `packages/database`. In production, each service receives `DATABASE_URL` from its platform environment.
- **Payment Boundaries & Future VerifyTaka (Documentation Only):**
  - **SSLCOMMERZ:** Prohibited and excluded.
  - **VerifyTaka (Milestone 16 — Not Implemented Now):** No VerifyTaka provider interface, stub, env flag, API client, webhook, or simulated response exists prior to Milestone 16. When Milestone 16 is explicitly requested later:
    1. Inspect VerifyTaka's latest official API documentation first (never assume schema/auth headers).
    2. Verify `normalizedTransactionId`, `senderPhone`, exact amount (`expectedAmountPaisa`), and MFS type (`BKASH`/`NAGAD`).
    3. Handle verification failures, amount/phone mismatches, and network timeouts safely without auto-verifying unconfirmed payments.
    4. Verify signed webhooks where supported and guard idempotency against duplicate webhook/API processing.
    5. Keep all VerifyTaka API keys and webhook secrets strictly server-side (`server/.env`).
