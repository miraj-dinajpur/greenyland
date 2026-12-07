# GreenNest — Plant & Nursery E-Commerce Platform (Bangladesh)

A full-stack, production-oriented e-commerce platform for selling live plants, trees, planters, and gardening supplies across Bangladesh (`BDT / ৳`, `Asia/Dhaka`).

---

## Architecture

- **`client/`**: Next.js 16 (App Router, TypeScript strict, Tailwind CSS v4, Lucide Icons, Zustand) + Better Auth (`/api/auth/[...all]` with Email/Password, Google OAuth, and EdDSA JWT plugin) + same-origin API proxy (`/api/v1/*` → `API_INTERNAL_URL`).
- **`server/`**: Express 5 REST API (TypeScript strict, Zod validation, `jose` JWKS verification, Helmet, CORS, rate limiting, Cloudinary uploads, Resend emails, PDFKit invoice generation, idempotent reservation expiry worker).
- **`packages/database/`**: Shared Prisma 7 schema (`@prisma/adapter-pg`), SQL partial unique indexes & invariants, baseline seed (`seed.ts`), and controlled admin promotion CLI (`promote-admin.ts`).
- **`packages/shared/`**: Centralized brand configuration, integer-paisa `BDT (৳)` utilities, `Asia/Dhaka` date formatters, Bangladesh Divisions/Districts data, masking helpers, and shared Zod validation schemas.
- **`docs/architecture.md`**: Full system specification, order/payment state machines, inventory reservation ledger, and future VerifyTaka boundary (not implemented prior to Milestone 16).

---

## Local Development Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start local PostgreSQL (or connect your own PostgreSQL instance):**
   ```bash
   npx prisma dev -d -n greennest-db -w packages/database
   ```

3. **Configure environment files:**
   - Copy `server/.env.example` to `server/.env` and set `DATABASE_URL` (plus Cloudinary/Resend keys when ready).
   - Copy `client/.env.example` to `client/.env.local` and set `DATABASE_URL`, `BETTER_AUTH_SECRET`, and `API_INTERNAL_URL`.

4. **Generate Prisma client, run migrations, and seed baseline data:**
   ```bash
   npm run db:generate
   npm run db:migrate:deploy
   npm run db:seed
   ```

5. **Run both apps together:**
   ```bash
   npm run dev
   ```
   - Storefront: http://localhost:3000
   - Express API: http://localhost:5001/api/health

6. **Promote an existing registered user to Admin:**
   Register normally through `/register`, then run:
   ```bash
   npm run db:promote-admin -- --email=owner@example.com
   ```

---

## Verification Commands

- Unit & Integration Tests: `npm test`
- TypeScript Check: `npm run typecheck`
- Lint: `npm run lint`
- Production Build: `npm run build`
