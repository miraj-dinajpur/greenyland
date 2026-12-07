# AGENTS.md — GreenNest E-Commerce Engineering Guide

This file defines the architecture, conventions, security boundaries, and milestone workflow for the **GreenNest** plant and nursery e-commerce platform. All code changes across milestones must follow these rules.

---

## 1. Business & Localization Rules

- **Brand Name**: Centralize the brand name (`GreenNest`) and store contact placeholders in shared configuration (`packages/shared/src/config/brand.ts` and database `StoreSettings`) so it can be renamed or updated without hunting across files.
- **Target Market**: Bangladesh only.
- **Currency & Money Storage**: `BDT` (`৳`). **All monetary values in PostgreSQL, API payloads, and server calculations MUST be stored and computed as integer `paisa` (`Int`, where `৳1.00 = 100 paisa`, e.g., `৳100 = 10000 paisa`)**.
  - Never use `Float`, `Decimal`, or JavaScript floating-point arithmetic for money calculations.
  - Use shared conversion and formatting utilities in `packages/shared/src/formatters/currency.ts` (`takaToPaisa`, `paisaToTaka`, `formatBDT`) strictly for UI input/display conversion.
- **Timezone**: `Asia/Dhaka` (`UTC+06:00`) for order timestamps, invoices, and reporting displays (stored in UTC in PostgreSQL).
- **Language**: Initially English (`en`), with user-facing copy isolated in clean dictionary/translation structures (e.g., `client/src/messages/en.ts`) so Bangla (`bn`) can be added later without refactoring business logic.
- **Integrity**: Never fabricate customer reviews, star ratings, or sales counts. Only show best-selling badges/sorting and customer reviews when real database records exist.
- **Business Placeholders**: Never invent real-world legal names, addresses, phone numbers, or merchant numbers. Use clearly marked configuration placeholders until provided by the owner.

---

## 2. Monorepo Structure, Tooling & Package Compatibility

- **Package Manager**: `npm` workspaces (Node.js `>=22`, verified on `v24.21.0`, `npm 11.19.0`).
- **Module System**: **ESM (`"type": "module"`)** across `packages/database`, `packages/shared`, and `server` to match Prisma 7 and Better Auth Express requirements.
- **Package Version Pinning**: During Milestone 2 setup, explicitly pin compatible Prisma 7 (`prisma`, `@prisma/client`, `@prisma/adapter-pg`), Better Auth (`better-auth`, `@better-auth/prisma-adapter`), Next.js 16, React 19, Tailwind CSS v4, and Express 5 versions in `package.json` — never use floating `latest` tags.
- **Workspace Layout**:
  - `client/` — Next.js 16 App Router frontend (TypeScript strict, Tailwind CSS v4, shadcn/ui, Lucide React, React Hook Form, Zod, Zustand)
  - `server/` — Express 5 REST API backend (TypeScript strict, Zod validation, Jose JWT verification, Cloudinary upload handling, PDF invoice generation, Resend emails, idempotent reservation expiry worker)
  - `packages/database/` — Shared Prisma 7 schema, migrations, seed scripts, admin promotion CLI, and shared `createPrismaClient()` factory with `@prisma/adapter-pg`
  - `packages/shared/` — Shared Zod schemas, TypeScript types, Bangladesh geo/address helpers, integer-paisa BDT currency & Asia/Dhaka date formatters, and centralized brand defaults
  - `docs/` — Architecture documentation ([architecture.md](docs/architecture.md)) and future VerifyTaka specification
- **Shared Database Package vs. Runtime Connection Pools**:
  - `@greennest/database` provides **one shared Prisma schema** (`prisma/schema.prisma`) and **one shared client factory/configuration** (`createPrismaClient()`).
  - Because `client/` (Next.js) and `server/` (Express) run as separate OS processes, each process initializes its **own** `PrismaClient` instance and `pg.Pool` (guarded by `globalThis` in dev). Tune pool sizes per runtime in production (e.g., use a connection pooler such as PgBouncer / managed pooled URL for serverless Next.js, and keep a bounded pool on Express).

---

## 3. Authentication & Authorization Architecture

- **Auth Engine**: Better Auth mounted in Next.js (`/api/auth/[...all]`) using `toNextJsHandler(auth)` and `@better-auth/prisma-adapter` connected to Next.js's `PrismaClient` from `@greennest/database`.
- **Providers**: Email + password and Google OAuth.
- **Roles**: `CUSTOMER` (default) and `ADMIN`.
  - In Better Auth config, `user.additionalFields.role` **MUST** set `defaultValue: "CUSTOMER"` and `input: false` so public registration cannot supply or escalate a role.
  - **Admin Account Security**: Never create an Admin account using a hardcoded password or an environment-stored password (do not add `ADMIN_SEED_PASSWORD`). Promote an existing registered user to `ADMIN` only via a controlled server-side CLI script (`packages/database/src/promote-admin.ts`) that records an `AuditLog` entry.
- **Frontend → Backend Auth Bridge (Official Better Auth JWT Plugin)**:
  - Follow the installed Better Auth package's official JWT and Prisma adapter documentation.
  - Better Auth configures `jwt({ jwt: { issuer, audience, expirationTime: "15m", definePayload } })`, exposing `/api/auth/token` and `/api/auth/jwks` (signed via asymmetric `EdDSA` by default).
  - **Browser client**: Configures `jwtClient()` from `better-auth/client/plugins` in `client/src/lib/auth-client.ts` and calls `await authClient.token()` to retrieve a short-lived Bearer JWT for requests through the same-origin proxy (`/api/v1/*`).
  - **Next.js Server Components & Route Handlers**: Calls `await auth.api.getToken({ headers: await headers() })` (or `request.headers` in Route Handlers) to retrieve a JWT server-side and forwards `Authorization: Bearer <token>` to `API_INTERNAL_URL`. Verify `auth.api.getToken({ headers })` against the installed `better-auth` package's TypeScript definitions in Milestone 2/3 before relying on it.
  - **Express verification**: Uses `jose` (`createRemoteJWKSet` + `jwtVerify` against `BETTER_AUTH_JWKS_URL`) checking signature, `issuer` (`BETTER_AUTH_ISSUER`), `audience` (`BETTER_AUTH_AUDIENCE`), and `exp` (`requiredClaims: ["sub", "exp"]`), and loads the authoritative `User` (`id`, `role`, `isActive`) from PostgreSQL via `@greennest/database`.
- **Guest Cart Identification**:
  - Use **one unambiguous strategy**: a server-issued, opaque, `httpOnly`, `SameSite=Lax` cookie (`gn_guest_cart`) containing a cryptographically random token (stored in PostgreSQL as a SHA-256 hash `guestTokenHash`).
  - Browser calls route through Next.js's same-origin proxy (`/api/v1/*` → `${API_INTERNAL_URL}/api/*`) so `gn_guest_cart` works seamlessly across Next.js SSR and Express without cross-origin cookie issues.
  - On login, Next.js invokes `POST /api/v1/cart/merge` to safely merge guest cart items into the authenticated customer's cart inside a database transaction, clamping to available stock and clearing `gn_guest_cart`.
- **Never trust frontend identity, prices, discounts, stock counts, or payment statuses.**

---

## 4. Inventory Reservation, Order & Payment Rules

- **Supported Payment Methods (Initial Version)**:
  1. Manual **bKash** (`BKASH`)
  2. Manual **Nagad** (`NAGAD`)
  3. **Cash on Delivery** (`COD`)
- **Explicit Prohibitions**:
  - **DO NOT** install, configure, or integrate SSLCOMMERZ or any other third-party gateway.
  - **DO NOT** implement VerifyTaka in code, provider interfaces, stubs, env flags, API calls, webhooks, or simulated responses. Manual Admin verification (`verificationSource = "MANUAL"`) is the **only** implemented verification method; VerifyTaka remains documentation-only in [docs/architecture.md](docs/architecture.md) until Milestone 16 is explicitly requested.
  - **DO NOT** store customer payment PINs, passwords, card numbers, or CVVs.
- **Inventory Reservation, Ledger & Idempotent Cancellation Strategy**:
  - Track `stock` (physical on-hand units) and `reservedStock` (units held by unconfirmed `PENDING` orders) on `Product` and `ProductVariant`. Sellable availability is `stock - reservedStock`.
  - **Inventory Movement Ledger (`StockMovement`)**: Every movement MUST record both **`onHandDelta`** (`Int`) and **`reservedDelta`** (`Int`) alongside `StockMovementReason` (`ORDER_RESERVED`, `ORDER_COMMITTED`, `ORDER_RELEASED`, `ORDER_CANCELLED_RESTOCK`, `RETURN_RESTOCK`, `RETURN_DAMAGED`, `RESTOCK`, `MANUAL_ADJUSTMENT`).
  - **Separate Lifecycle Idempotency Timestamps**:
    - `Order.stockCommittedAt` (`DateTime?`): set once when `ORDER_COMMITTED` transitions reserved stock into physical deduction (`onHandDelta: -qty`, `reservedDelta: -qty`).
    - `Order.reservationReleasedAt` (`DateTime?`): set once when uncommitted reserved stock is released (`ORDER_RELEASED`: `onHandDelta: 0`, `reservedDelta: -qty`).
    - `Order.stockRestockedAt` (`DateTime?`): set once when committed physical stock is restored on pre-dispatch cancellation (`ORDER_CANCELLED_RESTOCK`: `onHandDelta: +qty`, `reservedDelta: 0`).
    - `ReturnItem.restockedAt` (`DateTime?`): set once per returned item when post-inspection return processing completes (`RETURN_RESTOCK` / `RETURN_DAMAGED`).
  - **Checkout Reservation (`prisma.$transaction`)**: Atomically updates `("stock" - "reservedStock") >= quantity`, increments `reservedStock`, sets a **non-null** `Order.reservationExpiresAt`, and records `StockMovement(ORDER_RESERVED, onHandDelta: 0, reservedDelta: +qty)`.
  - **Manual MFS Verification Rules & Atomic Confirmation (`BKASH` / `NAGAD`)**:
    - Distinguish customer-submitted fields (`senderPhone`, `normalizedTransactionId`, `submittedAmountPaisa`) from Admin-confirmed fields (`verifiedSenderPhone`, `receivedAmountPaisa`, `verifiedAt`, `verifiedById`, `verificationNote`).
    - The Admin manually checks the business's bKash/Nagad transaction record and submits the confirmed method, TrxID, `verifiedSenderPhone`, and `receivedAmountPaisa`. Express never pretends to independently retrieve external MFS transaction details.
    - Do **not** separate manual bKash/Nagad payment verification and order confirmation into two independent operations.
    - Inside **one `prisma.$transaction`**, lock the `Order` and `Payment` rows (`FOR UPDATE`), and validate ALL preconditions before authorizing verification:
      1. `Payment.method` is `BKASH` or `NAGAD` matching the Admin's verification input.
      2. `Payment.normalizedTransactionId` matches the verified TrxID.
      3. `verifiedSenderPhone` matches `Payment.senderPhone` (and is a valid BD phone number).
      4. Admin-confirmed `receivedAmountPaisa` matches `Payment.expectedAmountPaisa` and `Order.totalAmountPaisa`.
      5. `Payment.status === 'PENDING_VERIFICATION'`.
      6. `Order` is valid (`status === 'PENDING'`, `stockCommittedAt IS NULL`, `reservationReleasedAt IS NULL`) and has an active, non-null, unexpired reservation: **`Order.reservationExpiresAt IS NOT NULL AND Order.reservationExpiresAt > NOW()`**.
    - Atomically in the same transaction:
      1. Mark `Payment` as `VERIFIED`, persisting `verifiedSenderPhone`, `receivedAmountPaisa`, `verifiedAt`, `verifiedById`, and `verificationNote`.
      2. Mark `Order` as `CONFIRMED`, set `stockCommittedAt = NOW()`, and clear `reservationExpiresAt = null`.
      3. Decrement `stock -= qty` and `reservedStock -= qty` for each item and write `StockMovement(ORDER_COMMITTED, onHandDelta: -qty, reservedDelta: -qty)`.
      4. Write `AuditLog(PAYMENT_VERIFIED_AND_ORDER_CONFIRMED)`.
    - If any validation or step fails, the entire transaction rolls back. Once committed (`CONFIRMED`), the expiry worker can never cancel the order.
  - **COD Confirmation vs. Collection**:
    - For `COD`, Admin confirms the order (`PENDING` → `CONFIRMED`, committing stock via `ORDER_COMMITTED` and clearing `reservationExpiresAt`), while `Payment` remains `PENDING` (unpaid).
    - Cash collection is a **separate event**: inside a locked `prisma.$transaction`, Express validates `Payment.method === 'COD'`, `Payment.status === 'PENDING'`, and that the Admin-recorded actual `receivedAmountPaisa` matches `Payment.expectedAmountPaisa` and `Order.totalAmountPaisa` before marking `Payment` as `VERIFIED` (`receivedAmountPaisa`, `verifiedAt`, `verifiedById`) and writing `AuditLog(COD_PAYMENT_COLLECTED)`.
  - **Safe Cancellation & Return/Restocking**:
    - Unconfirmed `PENDING` orders (`stockCommittedAt IS NULL AND reservationReleasedAt IS NULL`): release `reservedStock`, set `reservationReleasedAt = NOW()`, and record `StockMovement(ORDER_RELEASED)`.
    - Committed orders **not yet dispatched** (`CONFIRMED` / `PROCESSING`, `stockCommittedAt IS NOT NULL AND stockRestockedAt IS NULL`): Admin cancellation restores physical `stock` **exactly once** using `stockRestockedAt` (`stockRestockedAt IS NULL` → `stockRestockedAt = NOW()`) only after Admin confirms the physical items are available and salable, recording `StockMovement(ORDER_CANCELLED_RESTOCK)` and `AuditLog`.
    - **Dispatched or delivered orders (`SHIPPED` / `DELIVERED`)**: Never allow direct cancellation auto-restocking. Use dedicated **`Return`** and **`ReturnItem`** records so multiple or partial returns are tracked independently (ensuring cumulative `quantityReturned` per `orderItemId` never exceeds `OrderItem.quantity`). Each `ReturnItem` restocking action locks the row (`restockedAt IS NULL` → `restockedAt = NOW()`), recording `StockMovement(RETURN_RESTOCK)` for `SALABLE` items or `StockMovement(RETURN_DAMAGED)` for `DAMAGED` items plus `AuditLog`, making restocking idempotent per returned item.
  - **Idempotent Multi-Worker Expiry**:
    - Both the background expiry sweep worker and lazy on-demand checks run inside `prisma.$transaction` using `FOR UPDATE SKIP LOCKED` and conditional guards (`status = 'PENDING' AND stockCommittedAt IS NULL AND reservationReleasedAt IS NULL AND reservationExpiresAt IS NOT NULL AND reservationExpiresAt <= NOW()` and no `VERIFIED` payment), making expiry safe across multiple server instances.
- **Order & Payment Statuses & Transaction ID Protection**:
  - `OrderStatus`: `PENDING`, `CONFIRMED`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`, `RETURNED`.
  - `PaymentStatus`: `PENDING`, `PENDING_VERIFICATION`, `VERIFIED`, `REJECTED`, `FAILED`, `REFUNDED`.
  - `Order` has a 1-to-many relationship with `Payment` to preserve full attempt history.
  - Customer-submitted bKash/Nagad payments start in `PENDING_VERIFICATION` and **never** auto-verify.
  - **Canonical Normalized Transaction ID**: Store `normalizedTransactionId` (`trim().toUpperCase()`, matching `^[A-Z0-9]{6,32}$`). PostgreSQL enforces:
    1. `UNIQUE ("method", "normalizedTransactionId") WHERE "normalizedTransactionId" IS NOT NULL` across **all** statuses — **including `REJECTED`**. A rejected transaction ID can never be reused for the same MFS method.
    2. `UNIQUE ("orderId") WHERE "status" IN ('PENDING', 'PENDING_VERIFICATION', 'VERIFIED')` so an order can never have multiple active payment records concurrently (covering both COD `PENDING` and MFS `PENDING_VERIFICATION`/`VERIFIED`), while `REJECTED`, `FAILED`, and `REFUNDED` attempts remain in history without blocking a new eligible attempt.
  - A customer may submit a new `Payment` attempt with a new `normalizedTransactionId` **only** when the order is `PENDING` (unexpired/uncancelled) and has no active payment (`PENDING`, `PENDING_VERIFICATION`, or `VERIFIED`) — i.e., after a previous attempt was `REJECTED`.
- **Dashboard Revenue Accounting**:
  - Dashboard metrics MUST distinguish:
    1. **Gross Verified Collections:** `SUM(receivedAmountPaisa)` across all payments that were ever verified (`verifiedAt IS NOT NULL`, including payments later marked `REFUNDED`).
    2. **Total Refunds:** `SUM(refundedAmountPaisa)` across all payments (`refundedAmountPaisa > 0`, covering both full and partial refunds).
    3. **Net Collected Revenue:** `Gross Verified Collections − Total Refunds` (`SUM(COALESCE(receivedAmountPaisa, 0) - refundedAmountPaisa)` where `verifiedAt IS NOT NULL`).
  - Do not calculate net revenue using only `status = 'VERIFIED'`. `PENDING`, `PENDING_VERIFICATION`, `REJECTED`, and `FAILED` payments must never be counted in Gross Verified Collections or Net Collected Revenue.
- **Payment Privacy & Audit Logging**:
  - Only the owning customer and authorized `ADMIN`s may access an order's payment data.
  - Mask `senderPhone` (`017****5678`) and `normalizedTransactionId` (`****9X2K`) in list views, tracking summaries, and invoices; expose full details only to authorized `ADMIN`s in the verification workflow. Never log raw `senderPhone` or `normalizedTransactionId` to console logs.
  - Every Admin payment verification/rejection, COD collection confirmation, refund, order status change, return restock, stock adjustment, and admin promotion MUST write an `AuditLog` entry.
- **Future VerifyTaka Boundary (Documentation Only)**:
  - Future VerifyTaka requirements are documented in [docs/architecture.md](docs/architecture.md) for Milestone 16 only. No VerifyTaka code, provider abstractions, stubs, or config flags are implemented prior to explicit user approval.

---

## 5. Code Quality, Security & Environment Conventions

- **TypeScript**: `strict: true` everywhere. No `any` bypasses in request handlers or database helpers.
- **Validation**: Validate all Express `body`, `query`, and `params` with Zod schemas (shared from `packages/shared`).
- **Middleware & Hardening**: Express uses `helmet`, strict `cors` (allowlist `CLIENT_URL`, `credentials: true`), `express-rate-limit` on auth/checkout/payment endpoints, centralized error handler (never leaking stack traces or secrets in production), and request ID logging.
- **UI Feedback**: Never use browser `alert()`, `confirm()`, or `prompt()`. Use accessible toast notifications and inline validation/confirmation dialogs.
- **Rendering Strategy**: Prefer Next.js Server Components by default; use `"use client"` only for interactive islands.
- **Environment Configuration**:
  - Browser calls use the same-origin Next.js proxy (`/api/v1/*`) backed by server-only **`API_INTERNAL_URL`** in `client/.env.local` (never expose Express URLs via `NEXT_PUBLIC_API_URL`).
  - `DATABASE_URL` is a server-only secret stored in `client/.env.local` (Next.js / Better Auth) and `server/.env` (Express), with Prisma CLI loading `DATABASE_URL` via `packages/database/prisma.config.ts` (falling back to `../../server/.env` in local dev so no duplicate `.env` is needed in `packages/database`). In production, each service receives `DATABASE_URL` through its platform environment settings.
  - **NEVER** expose `DATABASE_URL`, `API_INTERNAL_URL`, auth secrets, API secrets, or payment keys via `NEXT_PUBLIC_*` variables.
  - Never commit `.env` or `.env.local`. Keep `client/.env.example` and `server/.env.example` updated with safe placeholders.

---

## 6. Milestone Tracking

- [x] **Milestone 1**: Architecture and project foundation
- [x] **Milestone 2**: Project setup and database
- [x] **Milestone 3**: Authentication and authorization
- [x] **Milestone 4**: Design system and global layout
- [x] **Milestone 5**: Homepage and categories
- [x] **Milestone 6**: Product catalogue, filtering and search
- [x] **Milestone 7**: Product details
- [x] **Milestone 8**: Customer profile, addresses and wishlist
- [x] **Milestone 9**: Shopping cart and Buy Now
- [x] **Milestone 10**: Checkout and delivery management
- [x] **Milestone 11**: Manual bKash, Nagad and COD payment flow
- [x] **Milestone 12**: Customer orders and order tracking
- [x] **Milestone 13**: Admin dashboard and management
- [x] **Milestone 14**: Invoice and email
- [x] **Milestone 15**: Testing, security, SEO and performance
- [ ] **Milestone 16**: Future VerifyTaka integration (DO NOT IMPLEMENT until explicitly requested)
- [ ] **Milestone 17**: Production deployment (DO NOT START until explicitly approved)

### Milestone Verification Rule
Before completing any coding milestone, run type-checking (`tsc --noEmit`), linting, relevant unit/integration tests, and build checks, and update this file whenever conventions or milestone statuses change.
