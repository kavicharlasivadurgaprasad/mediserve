# MediServe — Healthcare at Your Doorstep

Academic Full-Stack, DevOps & Cloud Engineering medicine delivery platform built with Next.js App Router, TypeScript (`strict`), Tailwind CSS, Three.js / React Three Fiber, Motion, Prisma ORM, Auth.js, and PostgreSQL 16.

> **Synthetic Data Notice:** All medicines, prices (in INR paise), batch numbers, expiry dates, and healthcare stories in this repository are **synthetic** development fixtures. Do not enter real patient health information (PHI) or real payment credentials.

---

## Verified Local Runtime & Toolchain

- **Node.js:** `24.23.0` LTS (`.nvmrc` pinned to `24`)
- **Package Manager:** `npm` (`11.21.3`) with committed `package-lock.json`
- **Database:** PostgreSQL 16 (`postgres:16-alpine` via Docker Compose on host port `5433`)
- **Framework:** Next.js `16.5.1` + Prisma ORM `7.10.1` (`@prisma/adapter-pg`)

---

## Implemented Scope

- **Public 3D Experience (`/`):** Interactive WebGL Sapphire Studio capsule sequence (GSAP ScrollTrigger + Three.js / React Three Fiber) with reduced-motion fallback.
- **Customer Authentication (`/login`, `/register`):** Real PostgreSQL user registration (`CUSTOMER` role enforced server-side, bcryptjs password hashing) and Auth.js credential sessions protecting `/shop`, `/wishlist`, `/prescriptions`, `/orders`, `/checkout`, and `/profile`.
- **Database-Backed Medicine Catalogue (`/shop`, `/medicines`, `/medicines/[slug]`):**
  - `Category`, `Medicine`, `MedicineImage`, and `InventoryBatch` PostgreSQL models with non-negative `CHECK` constraints and FEFO (`expiryDate ASC`) indexing.
  - Idempotent seed (`8` categories, `35` synthetic medicines, multi-batch items, expired batches excluded from sellable stock, reserved out-of-stock test items, and local custom SVG packaging in `public/images/medicines/`).
  - Parameterized server queries and Zod-validated endpoints: `GET /api/categories`, `GET /api/medicines`, `GET /api/medicines/[slug]`.
  - Search, category filtering, OTC/Rx filtering, INR price band filtering, `In Stock Only` filtering, sorting, pagination, and out-of-stock Add-to-Cart enforcement.
- **Persistent Cart, Wishlist, Profile & Delivery Addresses (`/cart`, `/wishlist`, `/profile`, `/profile/addresses`):**
  - Authenticated PostgreSQL `Cart` & `CartItem` persistence (`unitPricePaiseAtAdd`, server-calculated integer-paise totals, price-change notifications, FEFO non-expired stock checks, zero inventory deduction until checkout).
  - Persistent `WishlistItem` toggle, duplicate protection, unavailable item handling, and atomic move-to-cart (`/api/wishlist/**`).
  - Customer profile updates (`PATCH /api/profile` with Indian mobile validation) and transaction-safe single-default `Address` CRUD (`/api/addresses/**` with partial unique index and 6-digit Indian PIN code validation).

---

## Local Development Setup

### 1. Start PostgreSQL in Docker Compose

Run PostgreSQL 16 inside Docker (Next.js runs on the host machine to conserve memory):

```bash
docker compose up -d postgres
docker compose ps
```

Ensure `.env` exists locally (copied from `.env.example`, never committed) with:

```env
DATABASE_URL="postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve?schema=public"
```

### 2. Install Dependencies, Apply Migrations & Seed Catalogue

```bash
npm install
npx prisma validate
npx prisma migrate deploy
npx prisma db seed
```

Verify migration status anytime with `npx prisma migrate status`. Never run `npx prisma migrate reset` against an active database with customer records — `npx prisma db seed` upserts catalogue categories/medicines idempotently while preserving all `User` accounts.

### 3. Inspect Data with Prisma Studio

```bash
npx prisma studio
```

Opens at `http://localhost:5555`.

### 4. Start the Application

```bash
npm run dev
```

Open `http://127.0.0.1:3000`.

---

## Verification & Testing Commands

```bash
# Code formatting, lint & strict TypeScript checks
npm run format:check
npm run lint
npm run typecheck

# Unit tests (environment validation, currency, inventory FEFO logic, validators, cart rules)
npm run test

# PostgreSQL integration tests (requires running Docker postgres container on port 5433)
npm run test:integration

# Production build & Playwright end-to-end tests
NEXT_DIST_DIR=.next-e2e npm run build
PORT=3110 NEXT_DIST_DIR=.next-e2e npm run test:e2e
```

---

## Reference Documentation

- Architecture, Prisma Schema & Milestones: [PROJECT_PLAN.md](./PROJECT_PLAN.md)
- Visual Tokens & Component Guidelines: [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)
- Security & Engineering Guardrails: [AGENTS.md](./AGENTS.md)
