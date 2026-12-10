# MediServe — Healthcare at Your Doorstep: Master Project & Architecture Plan

> **Status:** In Progress — Cash on Delivery (COD) Milestone Active (Razorpay Online Payments Deferred)  
> **Scope:** Production-inspired Academic Full-Stack + DevOps + AWS Cloud Engineering Platform  
> **Data Policy:** 100% synthetic clinical/catalogue data and Cash on Delivery (COD) academic test orders only. Online payment gateways (Razorpay) are deferred cleanly behind the extensible `Payment` model. No real PHI/PII or live payments.

---

## 1. Executive Summary & Architectural Principles

**MediServe** is an end-to-end online pharmacy and medicine delivery platform built to mirror real-world healthcare e-commerce standards across four distinct user roles (**Customer**, **Pharmacist**, **Administrator**, **Delivery Partner**), strict **pharmacist-approval-before-payment prescription gating**, **concurrency-safe FEFO (First-Expired, First-Out) expiring inventory reservations**, **Razorpay test-mode payments**, and a **continuous DevOps + AWS + Terraform + GitHub Actions** delivery pipeline.

### Core Engineering Principles

1. **Safety-First Prescription Gate (Before Order Confirmation & Fulfillment):** Prescription-required (`Rx`) medicines **must** have a `PHARMACIST`-approved, unexpired `Prescription` with sufficient remaining approved quantity **before** checkout reservation, **before** COD order placement (`POST /api/orders`), and again **before** pharmacy fulfillment and dispatch (`CONFIRMED` -> `PROCESSING` -> `PACKED` -> `READY_FOR_DISPATCH` -> `OUT_FOR_DELIVERY`). Rejected or expired prescriptions are strictly blocked.
2. **Zero-Trust Server Authorization & Revalidation:** Every API route handler and Server Action enforces authentication, role-based access control (RBAC), resource ownership checks, rate limiting, and Zod validation. Server checkout revalidates prescription approval, stock availability, batch expiry dates, and pricing directly from PostgreSQL—never trusting frontend state.
3. **Transactional Concurrency & Expiring Reservations:** Concurrent checkout overselling is prevented via PostgreSQL row locking (`SELECT ... FOR UPDATE`), database `CHECK` constraints (`quantityAvailable >= 0`), and expiring `InventoryReservation` records.
4. **Private-by-Default Document Storage & Immutable Auditing:** Prescription files (PDF/JPEG/PNG — SVGs/HTML rejected) are stored outside `public/` and streamed only through authenticated, ownership/role-verified endpoints. `AuditLog` immutability is enforced at both application and PostgreSQL permission/trigger levels.
5. **Consistent Runtime & Continuous DevOps:** **Node.js 24 LTS** and **npm** (`package-lock.json`) are used uniformly across local development, Docker (`linux/amd64` + `linux/arm64` via Buildx), and GitHub Actions CI/CD, integrating testing, containerization, and security checks incrementally from M0 onward.

---

## 2. Workspace & Local Toolchain Audit

Inspected `/home/rgukt/Music/medserve` prior to M0 initialization:

- **Workspace State:** Planning documents (`PROJECT_PLAN.md`, `DESIGN_SYSTEM.md`, `AGENTS.md`) created; no application code yet.
- **Installed Tools Verified:**
  - `node` `v24.23.0` (LTS `lts/krypton`, pinned in `.nvmrc`), `npm` `11.21.3`
  - `git` `2.34.1`, `docker` `29.8.1`, `docker compose` `v5.5.1`, `aws` CLI `2.36.1`, `psql` `14.24`
- **Environment Notes:**
  - Local Docker daemon socket (`/var/run/docker.sock`) and local PostgreSQL (`5432`) are not running inside the sandbox; host services must be active when running containers/DB locally.
  - `terraform` CLI and `gh` CLI are not yet installed locally (CI workflows run Terraform checks via `hashicorp/setup-terraform`).

---

## 3. Runtime, Package Manager & Technology Stack

### Runtime & Dependency Policy

- **Runtime:** **Node.js 24 LTS** (`24.x`), pinned via `.nvmrc` (`24`), `package.json` `"engines": { "node": ">=24.0.0 <25.0.0", "npm": ">=10.0.0" }`, Docker `node:24-alpine`, and GitHub Actions `node-version: '24'`.
- **Single Package Manager:** **npm** exclusively (`package-lock.json` committed; no `pnpm-lock.yaml` or `yarn.lock`).
- **Dependency Stability:** Pin compatible stable major/minor versions; avoid unnecessary experimental Next.js/React flags or unstable packages.

### Technology Stack

| Layer                  | Technology                                                                                                                    | Rationale                                                                                                                                                  |
| :--------------------- | :---------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Framework**          | Next.js 15 LTS / 16 stable (App Router, TypeScript `strict: true`, `standalone` output)                                       | SSR/RSC performance, unified Route Handlers & Server Actions, clean Docker deployment                                                                      |
| **Styling & UI**       | Tailwind CSS + shadcn/ui + Lucide React                                                                                       | Accessible Radix primitives, clinical tokens, zero-clutter styling                                                                                         |
| **Motion & Micro-UI**  | Motion for React (`motion/react`) + selective Magic UI, Aceternity UI, React Bits                                             | Smooth clinical transitions with `<MotionConfig reducedMotion="user">`                                                                                     |
| **Forms & Validation** | React Hook Form + Zod (shared client/server schemas)                                                                          | Strict runtime validation across boundaries                                                                                                                |
| **Auth & Security**    | Auth.js (NextAuth compatible release) + `bcryptjs` + rate limiting                                                            | Secure credentials auth, RBAC claims, brute-force protection                                                                                               |
| **Database & ORM**     | PostgreSQL 16 (Docker) + Prisma ORM                                                                                           | ACID transactions, `FOR UPDATE` locking, `CHECK` constraints, SQL triggers                                                                                 |
| **Payments**           | Extensible `Payment` ledger: **Cash on Delivery (`CASH_ON_DELIVERY`) active first**; Razorpay deferred behind `PaymentMethod` | Separate `PaymentStatus` (`PENDING`/`COLLECTED`), `idempotencyKey`, and authorized COD collection + reconciliation without breaking future Razorpay parity |
| **Object Storage**     | Storage Adapter: Local Private FS / MinIO (Docker S3) -> AWS S3                                                               | Local-to-cloud parity without exposing private prescriptions                                                                                               |
| **Testing**            | Vitest + Testing Library + Playwright + ESLint + Prettier + `tsc`                                                             | Continuous unit, integration, API security, and visual E2E testing                                                                                         |
| **Containers & CI/CD** | Docker Buildx (`amd64`/`arm64`), Docker Compose, GitHub Actions (OIDC), Trivy                                                 | Multi-arch images, passwordless AWS auth, automated security gates                                                                                         |
| **Cloud & IaC**        | Terraform, AWS VPC, EC2 (`t4g.small`), RDS (`db.t4g.micro`), S3, ECR, IAM, CloudWatch, Budgets                                | Cost-efficient, tagged, auditable AWS portfolio infrastructure                                                                                             |

---

## 4. Proposed Folder Structure

```text
medserve/
├── .nvmrc                             # Pinned "24" (Node.js 24 LTS)
├── .env.example                       # Non-secret environment variable template
├── .gitignore                         # Ignores .env*, node_modules, .next, private storage, tfstate
├── .prettierrc                        # Consistent formatting rules
├── eslint.config.mjs                  # Next.js + TypeScript strict ESLint config
├── next.config.ts                     # Standalone output, image config, security headers
├── vitest.config.ts                   # Unit & integration test runner config
├── playwright.config.ts               # E2E & visual browser verification config
├── README.md                          # Local setup, commands, architecture overview
├── .github/
│   └── workflows/
│       ├── ci.yml                     # M0+: lint, typecheck, unit tests, build (+ E2E/Trivy in later milestones)
│       └── cd.yml                     # Later milestones: OIDC AWS auth, Buildx multi-arch ECR push, EC2 SSM deploy
├── docker/
│   ├── Dockerfile                     # M3–M4: Multi-stage Node 24 LTS standalone non-root image
│   └── nginx/                         # Optional reverse proxy / Caddyfile for EC2 TLS
├── infra/
│   └── terraform/                     # Later milestones: modular VPC, security/IAM/OIDC, ECR, RDS, S3, EC2, monitoring, budgets
├── prisma/
│   ├── schema.prisma                  # M1+: Relational schema with constraints & reservations
│   ├── migrations/                    # M1+: Versioned SQL migrations + CHECK constraints + AuditLog immutability
│   └── seed.ts                        # M1+: Idempotent synthetic data & role demo accounts
├── public/
│   ├── images/                        # Curated local synthetic healthcare & medicine assets
│   └── brand/                         # MediServe logo marks & favicons
├── scripts/
│   ├── deploy-ec2.sh                  # Health-checked single-EC2 container replacement + auto-rollback
│   └── rollback-ec2.sh                # Manual/automated rollback to previous healthy ECR digest
├── src/
│   ├── app/
│   │   ├── (public)/                  # Homepage, /medicines, /medicines/[slug], /how-it-works
│   │   ├── (auth)/                    # /login, /register
│   │   ├── (customer)/                # /cart, /wishlist, /prescriptions, /checkout, /orders, /orders/[id], /profile
│   │   ├── (pharmacist)/              # /pharmacist, /pharmacist/prescriptions/[id]
│   │   ├── (admin)/                   # /admin, /admin/inventory, /admin/orders, /admin/users, /admin/audit-logs
│   │   ├── (delivery)/                # /delivery, /delivery/[id]
│   │   ├── api/
│   │   │   └── health/route.ts        # M0+: Non-sensitive health endpoint
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   ├── loading.tsx
│   │   ├── error.tsx
│   │   └── not-found.tsx
│   ├── components/
│   │   ├── ui/                        # shadcn/ui primitives
│   │   ├── magic/                     # Selected Magic UI components
│   │   ├── aceternity/                # Selected Aceternity UI components
│   │   ├── reactbits/                 # Selected React Bits components
│   │   ├── layout/                    # Navbar, Footer, RoleSidebar, MobileNav, MotionProvider
│   │   ├── catalogue/                 # MedicineCard, FilterSidebar, SearchBar, RxBadge, StockBadge
│   │   ├── cart/                      # CartDrawer, CartItemRow, QuantityStepper
│   │   ├── prescription/              # RxUploadDropzone, RxSecureViewer, RxReviewDecisionForm
│   │   ├── checkout/                  # AddressSelector, RxGatePanel, RazorpayPayButton
│   │   ├── orders/                    # OrderStatusTimeline, DeliveryPinCard
│   │   └── dashboard/                 # KpiCard, DataTable, AuditLogDrawer, InventoryModals
│   ├── lib/
│   │   ├── env.ts                     # M0+: Zod environment validation
│   │   ├── logger.ts                  # M0+: Structured JSON logger (no secret leakage)
│   │   ├── db.ts                      # M1+: Prisma client singleton
│   │   ├── auth.ts                    # M2+: Auth.js config & password helpers
│   │   ├── rbac.ts                    # M2+: Server-side guards (requireAuth, requireRole, assertOwner)
│   │   ├── audit.ts                   # M2+: Append-only AuditLog writer
│   │   ├── rate-limit.ts              # M2+: Rate limiter for auth, Rx upload & delivery PIN checks
│   │   ├── storage/                   # M5+: StorageProvider (Local Private FS / MinIO S3 / AWS S3)
│   │   ├── payments/razorpay.ts       # M6+: Razorpay wrapper, HMAC verify, webhook idempotency
│   │   ├── domain/
│   │   │   ├── order-state-machine.ts # Strict state transitions & pre-payment Rx gate
│   │   │   └── inventory.ts           # FEFO batch locking & expiring reservation manager
│   │   └── validators/                # Shared Zod schemas
│   └── types/                         # Shared TypeScript interfaces
├── tests/
│   ├── unit/                          # Vitest unit tests (started in M0)
│   ├── integration/                   # DB, RBAC, Rx-gate & concurrency integration tests
│   └── e2e/                           # Playwright smoke (M0) & multi-role visual/E2E tests
├── compose.yml                        # M1+: PostgreSQL (+ App & MinIO added in M3–M5)
├── PROJECT_PLAN.md
├── DESIGN_SYSTEM.md
└── AGENTS.md
```

---

## 5. Database Schema Design (PostgreSQL + Prisma — Implemented in M1+)

### Core Enums

- `UserRole`: `CUSTOMER | PHARMACIST | ADMIN | DELIVERY_PARTNER`
- `MedicineForm`: `TABLET | CAPSULE | SYRUP | INJECTION | OINTMENT | DROPS | INHALER | DEVICE | SUPPLEMENT`
- `PrescriptionStatus`: `PENDING | UNDER_REVIEW | APPROVED | REJECTED | EXPIRED`
- `ReservationStatus`: `ACTIVE | COMMITTED | RELEASED | EXPIRED`
- `OrderStatus`:
  - `AWAITING_PRESCRIPTION_APPROVAL` (unpaid draft/hold for Rx items awaiting pharmacist review — **payment strictly blocked**)
  - `READY_FOR_PAYMENT` (unpaid order whose Rx is `APPROVED` or no Rx required; stock temporarily reserved)
  - `CONFIRMED` (paid + all Rx/stock/price checks verified)
  - `PACKING`
  - `ASSIGNED_FOR_DELIVERY`
  - `OUT_FOR_DELIVERY`
  - `DELIVERED`
  - `CANCELLED`
  - `CANCELLED_RX_REJECTED`
  - `REFUNDED`
- `PaymentStatus`: `INITIATED | AUTHORIZED | CAPTURED | FAILED | REFUND_INITIATED | REFUNDED`
- `DeliveryStatus`: `ASSIGNED | PICKED_UP | IN_TRANSIT | DELIVERED | FAILED_ATTEMPT`

### Relational Models & Key Constraints

| Model                       | Purpose & Key Columns                                                                                                                                                                                                                                                                      | Constraints / Indexes                                                                                                                                                                   |
| :-------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`User`**                  | `id`, `name`, `email`, `phone`, `passwordHash`, `role`, `isActive`, `createdAt`, `updatedAt`                                                                                                                                                                                               | Unique `email`; index on `role`                                                                                                                                                         |
| **`Address`**               | `id`, `userId`, `label`, `recipientName`, `phone`, `line1`, `line2`, `city`, `state`, `postalCode`, `isDefault`                                                                                                                                                                            | FK `userId -> User(id)` cascade                                                                                                                                                         |
| **`Category`**              | `id`, `name`, `slug`, `description`, `iconName`, `sortOrder`                                                                                                                                                                                                                               | Unique `slug`, `name`                                                                                                                                                                   |
| **`Medicine`**              | `id`, `categoryId`, `name`, `slug`, `genericName`, `manufacturer`, `form`, `strength`, `packSize`, `pricePaise` (int), `mrpPaise` (int), `requiresPrescription` (bool), `dosageSummary`, `sideEffects`, `storageInstructions`, `imageUrl`, `isActive`                                      | Unique `slug`; indexes on `name`, `genericName`, `requiresPrescription`, `categoryId`; `CHECK (pricePaise > 0)`                                                                         |
| **`InventoryBatch`**        | `id`, `medicineId`, `batchNumber`, `quantityAvailable`, `quantityReserved`, `expiryDate`, `receivedAt`                                                                                                                                                                                     | Unique `(medicineId, batchNumber)`; index `(medicineId, expiryDate)` for FEFO; SQL `CHECK (quantityAvailable >= 0 AND quantityReserved >= 0 AND quantityAvailable >= quantityReserved)` |
| **`InventoryReservation`**  | `id`, `orderId`, `batchId`, `quantity`, `status` (`ReservationStatus`), `expiresAt`, `createdAt`, `updatedAt`                                                                                                                                                                              | FK `orderId -> Order`, `batchId -> InventoryBatch`; index `(status, expiresAt)` for expiring reservation cleanup                                                                        |
| **`WishlistItem`**          | `id`, `userId`, `medicineId`, `createdAt`                                                                                                                                                                                                                                                  | Unique `(userId, medicineId)`                                                                                                                                                           |
| **`Cart`** / **`CartItem`** | `Cart(id, userId)` & `CartItem(id, cartId, medicineId, quantity)`                                                                                                                                                                                                                          | Unique `Cart.userId`; unique `(cartId, medicineId)`; SQL `CHECK (quantity > 0)`                                                                                                         |
| **`Prescription`**          | `id`, `customerId`, `storageKey`, `originalFilename`, `mimeType`, `fileSizeBytes`, `fileSha256`, `patientName`, `doctorName`, `issuedAt`, `expiresAt`, `status`, `reviewedById`, `reviewedAt`, `reviewNotes`, `createdAt`                                                                  | FK `customerId -> User`, `reviewedById -> User?`; indexes `(customerId, status)`, `(status, createdAt)`                                                                                 |
| **`Order`**                 | `id`, `orderNumber`, `customerId`, `addressSnapshot` (Json), `requiresPrescription` (bool), `prescriptionId?`, `status`, `subtotalPaise`, `deliveryFeePaise`, `discountPaise`, `totalPaise`, `deliveryPinHash`, `deliveryPinAttempts`, `deliveryPinLockedUntil?`, `createdAt`, `updatedAt` | Unique `orderNumber`; FK `prescriptionId -> Prescription?`; indexes `(customerId, createdAt)`, `(status)`                                                                               |
| **`OrderItem`**             | `id`, `orderId`, `medicineId`, `batchId?`, `medicineSnapshot` (Json), `quantity`, `unitPricePaise`, `lineTotalPaise`                                                                                                                                                                       | FK `orderId -> Order`, `medicineId -> Medicine`, `batchId -> InventoryBatch?`                                                                                                           |
| **`OrderStatusHistory`**    | `id`, `orderId`, `fromStatus`, `toStatus`, `changedById`, `actorRole`, `note`, `createdAt`                                                                                                                                                                                                 | Index `(orderId, createdAt)`                                                                                                                                                            |
| **`Payment`**               | `id`, `orderId`, `provider`, `razorpayOrderId`, `razorpayPaymentId?`, `razorpaySignature?`, `amountPaise`, `currency`, `status`, `idempotencyKey`, `createdAt`, `updatedAt`                                                                                                                | Unique `orderId`, `razorpayOrderId`, `idempotencyKey`, `razorpayPaymentId?`                                                                                                             |
| **`WebhookEvent`**          | `id`, `provider`, `eventId`, `eventType`, `payloadHash`, `processedAt`                                                                                                                                                                                                                     | Unique `(provider, eventId)` for strict webhook idempotency                                                                                                                             |
| **`DeliveryAssignment`**    | `id`, `orderId`, `partnerId`, `status`, `assignedAt`, `pickedUpAt?`, `deliveredAt?`, `deliveryNotes?`                                                                                                                                                                                      | Unique `orderId`; index `(partnerId, status)`                                                                                                                                           |
| **`AuditLog`**              | `id`, `actorId?`, `actorRole?`, `action`, `entityType`, `entityId`, `metadata` (Json), `ipAddress?`, `userAgent?`, `createdAt`                                                                                                                                                             | Append-only; PostgreSQL trigger/permissions block `UPDATE` and `DELETE`; indexes `(entityType, entityId)`, `(actorId, createdAt)`                                                       |

### Critical Domain & Concurrency Invariants

1. **Pharmacist Approval BEFORE Payment (Rx Gate):**
   - If any cart/order item has `requiresPrescription = true`:
     - Rejected or expired prescriptions are **blocked at checkout** (`422 Unprocessable Entity`).
     - If the customer attaches an existing `APPROVED` and unexpired prescription, checkout verifies ownership + approval + expiry inside a transaction and creates a `READY_FOR_PAYMENT` order with a 15-minute `InventoryReservation`.
     - If the customer attaches a `PENDING` prescription (or uploads a new one during checkout), the order is saved as `AWAITING_PRESCRIPTION_APPROVAL` **without creating a Razorpay order or reserving payment**. Any call to `POST /api/payments/razorpay/order` for an unapproved `Rx` order is rejected (`409 Conflict` / `422`).
     - Once a Pharmacist approves the prescription, the order transitions to `READY_FOR_PAYMENT` (or customer resumes checkout), and **before** Razorpay order creation AND **before** fulfillment confirmation, the server revalidates: `Prescription.status === 'APPROVED'`, `expiresAt > now()`, non-expired `InventoryBatch` stock, and `Medicine.pricePaise`.
2. **Concurrent Checkout & Expiring Reservations:**
   - Before reserving stock, transactions mark any `ACTIVE` `InventoryReservation` with `expiresAt <= now()` as `EXPIRED` and release their `quantityReserved` back to `InventoryBatch`.
   - Eligible `InventoryBatch` rows (`expiryDate > now()` and `(quantityAvailable - quantityReserved) > 0`) are locked with `SELECT ... FOR UPDATE` ordered by `expiryDate ASC` (FEFO), preventing concurrent overselling.
   - Upon payment capture, `InventoryReservation` transitions to `COMMITTED` and `InventoryBatch.quantityAvailable` and `quantityReserved` decrement atomically; if reservation expired prior to capture, payment verification revalidates stock before confirming (or fails safely with refund/release).
3. **Delivery PIN Hashing & Retry Lockout:**
   - Generated 4-digit delivery PIN is shown once/securely to the customer on `/orders/[id]` (or derived/encrypted for customer view while stored as `deliveryPinHash` via salted `crypto.scrypt` / HMAC for verification). Wait: since customer needs to read their own PIN on `/orders/[id]` to hand off to the delivery partner, store `deliveryPinHash` for verification alongside an AES-256-GCM encrypted `deliveryPinEncrypted` column (keyed by server secret, readable only by the owning customer on `GET /api/orders/[id]`) AND enforce `deliveryPinAttempts <= 5` with rate limiting on `PATCH /api/delivery/assignments/[id]/status`!
4. **AuditLog DB Immutability:**
   - Migration SQL attaches a PostgreSQL trigger (`prevent_audit_log_mutation`) blocking `UPDATE` and `DELETE` on `"AuditLog"`, complemented by read/insert-only application helpers.

---

## 6. API Architecture & Authorization Matrix

| Endpoint Group                                       |         Public         |            Customer            |      Pharmacist       |        Delivery Partner         |      Admin      |
| :--------------------------------------------------- | :--------------------: | :----------------------------: | :-------------------: | :-----------------------------: | :-------------: |
| `GET /api/health`                                    |         Allow          |             Allow              |         Allow         |              Allow              |      Allow      |
| `GET /api/medicines`, `/api/categories`              |         Allow          |             Allow              |         Allow         |              Allow              |      Allow      |
| `POST /api/auth/register`                            |  Allow (rate-limited)  |               —                |           —           |                —                |        —        |
| `/api/cart/**`, `/api/wishlist`, `/api/addresses/**` |          Deny          |            Own only            |       Own only        |            Own only             |    Own only     |
| `POST /api/prescriptions`, `GET /api/prescriptions`  |          Deny          | Own only (rate-limited upload) |      Pending/All      |              Deny               |       All       |
| `GET /api/prescriptions/[id]/file`                   |          Deny          |            Own only            | All (Clinical Review) |              Deny               |       All       |
| `POST /api/prescriptions/[id]/review`                |          Deny          |              Deny              |         Allow         |              Deny               | Allow (Audited) |
| `POST /api/checkout`, `/api/payments/razorpay/**`    |          Deny          | Own (`Rx` must be `APPROVED`)  |         Deny          |              Deny               |      Deny       |
| `POST /api/webhooks/razorpay`                        | HMAC Sig + Idempotency |               —                |           —           |                —                |        —        |
| `GET /api/orders/[id]`                               |          Deny          |            Own only            |   Rx-linked orders    |  Assigned orders (no Rx file)   |       All       |
| `PATCH /api/orders/[id]/status`                      |          Deny          |     Cancel only (pre-pack)     |           —           |                —                |      Allow      |
| `/api/delivery/assignments/**`                       |          Deny          |              Deny              |         Deny          | Own assigned (PIN rate-limited) |       All       |
| `/api/admin/**`                                      |          Deny          |              Deny              |         Deny          |              Deny               |      Allow      |

---

## 7. Frontend-First Milestone Roadmap & Continuous DevOps

> **Execution Strategy:** Frontend-First visual approval before PostgreSQL/backend wiring, while integrating DevOps (Git, CI, testing, containers) incrementally from M0 onward.

### Phase A — Frontend Experience & Visual Approval (Mock Service Layer)

#### Milestone 0 / 0.5: 3D Public Experience, Auth Pages & Marketplace Split (Current Scope)

- **Deliverables:**
  - Git repository & checkpoint, `.nvmrc` (`24`), `npm` (`package-lock.json`), Next.js App Router + TypeScript strict mode + Tailwind CSS + shadcn/ui + Three.js / React Three Fiber / `@react-three/drei` + GSAP / `@gsap/react` + Motion for React + Lucide React + Zustand + Zod env validation.
  - ESLint, Prettier, Vitest, Playwright WebGL/scroll/responsive tests, `.gitignore`, `.env.example`, `/api/health`, `.github/workflows/ci.yml`, `README.md`.
  - **`/` (Public 3D Showcase):** Dynamic client-only React Three Fiber Canvas (`Hero3DCanvas`), procedural branded MediServe medicine bottle with CanvasTexture label, floating two-tone capsules, orbital rings, pointer parallax, drag rotation, GSAP intro timeline (`Healthcare. Reimagined.`) with Skip Intro / Login, GSAP ScrollTrigger camera & 3D storytelling choreography, WebGL fallback, reduced-motion support, and resource disposal.
  - **`/login` & `/register`:** Split-screen animated auth pages with glass styling, staggered Motion inputs, password visibility toggles, Zod frontend validation, and explicitly labeled demo entry to `/shop`.
  - **`/shop`:** Preserved & enhanced light emerald clinical marketplace with search suggestions, categories, product cards, animated wishlist toggle, skeleton states, Cart Drawer, and mobile navigation.
- **Acceptance Criteria:** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, Playwright browser verification (`1440`, `1024`, `768`, `390` + WebGL Canvas, bottle rotation, drag, scroll camera motion, reduced-motion, WebGL fallback, `/login`, `/register`, `/shop`), `npm run build`, `/api/health` (`200 OK`). **Pause for visual approval.**

#### Milestone 1 (Frontend): Customer Storefront & Order Flow Views

- **Deliverables:** `/medicines` (search, filters, skeletons, empty/error states), `/medicines/[slug]`, `/how-it-works`, `/cart`, `/wishlist`, `/prescriptions` (UI preview), `/checkout` (pre-payment Rx gate UI), `/orders`, `/orders/[id]`, `/profile`.
- **Acceptance Criteria:** All customer UI interactions wired to modular mock services; Playwright visual verification across desktop, tablet, and mobile.

#### Milestone 2 (Frontend): Auth & Role-Specific Portal Views

- **Deliverables:** `/login`, `/register`, Pharmacist Queue & Split-Screen Viewer (`/pharmacist`), Admin KPIs/Inventory/Orders/Users/Audit UI (`/admin`), Delivery Partner Queue & PIN Handoff UI (`/delivery`).
- **Acceptance Criteria:** All 4 role portals visually verified; clearly labeled demo mode indicators where backend is pending. **Pause for full frontend visual approval before Phase B.**

---

### Phase B — Backend, Database, Security & Containerization

#### Milestone 3 (Backend): Docker Compose PostgreSQL, Prisma Schema & Synthetic Seed

- **Deliverables:** `compose.yml` (`postgres:16-alpine` + healthcheck), `prisma/schema.prisma`, SQL migration (`CHECK` constraints, `InventoryReservation`, `WebhookEvent`, `AuditLog` immutability trigger), idempotent `prisma/seed.ts`, DB/constraint tests.
- **Acceptance Criteria:** `docker compose up -d postgres` healthy; `prisma migrate deploy` & `prisma db seed` idempotent; negative stock and AuditLog mutations blocked by DB constraints.

#### Milestone 4 (Backend): Auth.js, RBAC, Rate Limiting, Audit Logging & App Containerization

- **Deliverables:** Auth.js credentials flow + `bcryptjs`, `POST /api/auth/register` (`CUSTOMER` enforced), `src/lib/rbac.ts`, `src/lib/rate-limit.ts`, `src/lib/audit.ts`, **`docker/Dockerfile` (Node 24 LTS multi-stage non-root, Buildx `linux/amd64,linux/arm64`) + `compose.yml` app & MinIO services**, Vitest RBAC/auth tests.
- **Acceptance Criteria:** Cross-role access returns `403`; auth routes rate-limited; Docker image builds for multi-arch and Compose stack boots cleanly.

#### Milestone 5 (Backend): Live Catalogue, Cart, Private Rx Storage & Pre-Payment Gate

- **Deliverables:** Replace mock services with live PostgreSQL Route Handlers/Server Actions; `StorageProvider` (Local Private FS / MinIO S3 / AWS S3); rate-limited `/api/prescriptions` (magic-byte check, `<= 5 MB`, no SVG/HTML); auth-gated `/api/prescriptions/[id]/file`; Pharmacist approval workflow enforcing pre-payment Rx gate.
- **Acceptance Criteria:** Direct public URL prescription access impossible; non-owner receives `403`; unapproved/rejected Rx blocked from payment.

#### Milestone 6A (Backend — Active): Cash on Delivery Checkout, Order Placement, Lifecycle & Delivery Foundation

- **Deliverables:** Concurrency-safe `POST /api/orders` converting active FEFO `StockReservation` (`ACTIVE` -> `COMMITTED`), revalidating Rx approvals/expiry/prices inside ACID PostgreSQL transactions, creating `Payment(method: CASH_ON_DELIVERY, status: PENDING)` and `Delivery(status: PENDING_ASSIGNMENT)`, clearing only purchased cart items, `/orders/confirmation/[id]`, `/orders`, `/orders/[id]` real-time DB tracking timeline, customer pre-dispatch cancellation (`CANCELLED` returning uncommitted stock safely), authorized staff lifecycle progression & post-dispatch physical inventory deduction (`READY_FOR_DISPATCH` -> `OUT_FOR_DELIVERY`), failed delivery/return inspection boundary, and authorized non-duplicate COD cash collection (`COLLECTED`). Online Razorpay integration is deferred cleanly behind the extensible `Payment` model.
- **Acceptance Criteria:** Concurrent checkout/placement never oversells or double-deducts physical inventory; expiration sweeps never release `COMMITTED` stock; customers cannot mark orders paid or tamper with order/delivery states; cross-customer IDOR returns `403`.

#### Milestone 6B (Future Deferred): Razorpay Test Mode & Full Staff Role Portals

- **Deliverables:** Razorpay test-mode orders + `timingSafeEqual` HMAC verify + idempotent `WebhookEvent` handler, Delivery Partner PIN hashing (`deliveryPinHash` + max 5 retries + rate limit), and complete Pharmacist/Admin/Delivery dashboards.

---

### Phase C — Hardening, Security Scans & AWS Cloud Engineering

#### Milestone 7 (Verification): Full E2E, Concurrency & Vulnerability Scanning

- **Deliverables:** Playwright multi-role E2E suite backed by PostgreSQL, RBAC/IDOR/concurrency regression tests, `npm audit` and Trivy container vulnerability scanning in CI.
- **Acceptance Criteria:** 100% pass across lint, typecheck, Vitest, Playwright E2E, and security scans.

#### Milestone 8 (Cloud & IaC): Terraform, GitHub Actions OIDC, Monitoring & Rollback

- **Deliverables:** Modular `infra/terraform/` (`vpc`, `security`, `iam_oidc`, `ecr`, `rds`, `s3`, `ec2`, `monitoring`, `budgets`), resource tagging, CloudWatch 14-day retention & alarms, AWS Budget alerts, `.github/workflows/cd.yml` (OIDC + Buildx `linux/amd64,linux/arm64`), `scripts/deploy-ec2.sh` & `scripts/rollback-ec2.sh`, Terraform validation, cost estimate, and cleanup instructions.
- **Acceptance Criteria:** `terraform fmt -check` and `terraform validate` pass; **no AWS resources provisioned without explicit user approval**.

---

## 8. AWS Cloud Architecture, TLS Strategy & Cost Controls

### Target Architecture & Deployment Model

- **Single-EC2 Health-Checked Replacement (Honest Availability Guarantee):** Application runs in Docker on a single ARM64 `t4g.small` EC2 instance behind Caddy TLS reverse proxy, communicating with private RDS PostgreSQL (`db.t4g.micro`) and private S3 (via free S3 Gateway VPC Endpoint).
  - Deployments (`scripts/deploy-ec2.sh`) pull the new multi-arch ECR digest, run backward-compatible Prisma migrations, swap the container, and poll `http://127.0.0.1:3000/api/health`. On failure, `rollback-ec2.sh` immediately restores the previous healthy digest.
  - _Transparency Note:_ This provides **health-checked replacement with fast rollback** (~2–5s swap window), **not** multi-AZ high availability or zero-downtime deployment.
- **GitHub Actions OIDC & Least-Privilege IAM:** Terraform creates the GitHub OIDC provider (`token.actions.githubusercontent.com`) scoped to this repository's `main`/release refs. Deploy IAM role allows only ECR push + SSM `SendCommand` to tagged MediServe EC2 instances. EC2 Instance Profile allows only ECR pull, `s3:GetObject`/`PutObject` on the prescription bucket prefix, and CloudWatch Logs ingestion (no SSH port `22`).
- **Tagging, Budgets & Log Retention:**
  - All Terraform resources carry `Project=MediServe`, `Environment`, `ManagedBy=Terraform`, `Owner`.
  - AWS Budgets alerts configured at `$10` / `$25` monthly thresholds (80% & 100% email via SNS).
  - CloudWatch Log Groups capped at `retention_in_days = 14`.

### Practical TLS & Domain Strategy (With Costs)

| Strategy                                                                            | Domain / DNS Cost                                      | TLS Certificate Cost              | Infra Cost      | Best For                                     |
| :---------------------------------------------------------------------------------- | :----------------------------------------------------- | :-------------------------------- | :-------------- | :------------------------------------------- |
| **Option A (Free Portfolio Demo):** `sslip.io` / DuckDNS subdomain + Caddy Auto-TLS | **\$0/yr**                                             | **\$0** (Let's Encrypt via Caddy) | Included in EC2 | Zero-cost academic demo with valid HTTPS     |
| **Option B (Custom Domain):** `.dev`/`.com` domain + Route 53 + Caddy Auto-TLS      | `~$12–$15/yr` domain + `$0.50/mo` Route 53 hosted zone | **\$0** (Let's Encrypt via Caddy) | Included in EC2 | Polished custom-domain portfolio             |
| **Option C (Optional ALB + ACM):** Custom domain + Route 53 + AWS ALB + ACM         | `~$12–$15/yr` + `$0.50/mo`                             | **\$0** (AWS ACM)                 | `~$18/mo` ALB   | Multi-instance scaling (disabled by default) |

### Estimated AWS Monthly Cost & Cleanup

- **Free Tier Eligible (First 12 Months on new account):** `db.t4g.micro` (750 hrs/mo), 20 GB RDS storage, 5 GB S3 -> `t4g.small` EC2 (~$12/mo) or `t4g.micro` (~$6/mo) + Elastic IP (`$3.60/mo` if attached) = **~$10–$16/mo**.
- **Post-Free Tier (24/7):** `~$25–$32/mo`.
- **Cleanup:** Run `aws ecr batch-delete-image` (or `force_delete = true` on non-prod ECR), empty S3 bucket, and run `terraform destroy` to return ongoing spend to **\$0/mo**.

---

## 9. Security Risk Register & Mitigations

| Risk                                      | Severity | Concrete Mitigation                                                                                                                                                        |
| :---------------------------------------- | :------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pre-Payment Rx Bypass**                 | Critical | `POST /api/payments/razorpay/order` and order state machine verify `Prescription.status === 'APPROVED'` & unexpired inside DB transaction; `REJECTED` blocked at checkout. |
| **Concurrent Overselling**                | Critical | `SELECT ... FOR UPDATE` FEFO locking + expiring `InventoryReservation` records + SQL `CHECK (quantityAvailable >= 0 AND quantityAvailable >= quantityReserved)`.           |
| **IDOR on Prescriptions / Orders**        | Critical | Auth + ownership (`customerId === session.user.id`) or role checks on `/api/prescriptions/[id]/file` and `/api/orders/[id]`; Delivery Partner masked from Rx files.        |
| **Stored XSS via Prescription Upload**    | High     | Magic-byte inspection (PDF/JPEG/PNG only; SVG/HTML rejected), private storage, `CSP: default-src 'none'`, `X-Content-Type-Options: nosniff`.                               |
| **AuditLog Tampering**                    | High     | PostgreSQL trigger blocking `UPDATE`/`DELETE` on `"AuditLog"` + append-only application API.                                                                               |
| **Razorpay Spoofing / Replay**            | High     | `crypto.timingSafeEqual` HMAC-SHA256 verification, unique `idempotencyKey`, `razorpayPaymentId`, and `WebhookEvent` deduplication.                                         |
| **Brute Force / Delivery PIN Guessing**   | High     | Rate limiting on `/api/auth/*`, `POST /api/prescriptions`, and PIN verification; hashed PIN + max 5 retry attempts with lockout.                                           |
| **Privilege Escalation / Secret Leakage** | High     | `POST /api/auth/register` hardcodes `CUSTOMER`; `.env` gitignored; OIDC + IAM instance profile avoid static AWS keys.                                                      |
