# MediServe — Healthcare at Your Doorstep

Academic Full-Stack, DevOps & Cloud Engineering medicine delivery platform built with Next.js App Router, TypeScript (`strict`), Tailwind CSS, Three.js / React Three Fiber, Motion, Prisma ORM, Auth.js, PostgreSQL 16, and S3-compatible private object storage (MinIO).

> **Synthetic Data & Academic Notice:** All medicines, prices (in INR paise), batch numbers, expiry dates, uploaded test files, and clinical accounts in this repository are **synthetic** development fixtures. This platform is an academic prototype, not a production pharmacy. Do not enter real patient health information (PHI) or real payment credentials.

---

## Verified Local Runtime & Toolchain

- **Node.js:** `24.23.0` LTS (`.nvmrc` pinned to `24`)
- **Package Manager:** `npm` (`11.21.3`) with committed `package-lock.json`
- **Database:** PostgreSQL 16 (`postgres:16-alpine` via Docker Compose on `127.0.0.1:5433`)
- **Private Object Storage:** Chainguard Wolfi MinIO (`cgr.dev/chainguard/minio`, compiled `RELEASE.2026-12-07T00-10-36Z`, pinned by SHA-256 digest in `compose.yml`, API on `127.0.0.1:9000`, Web Console on `127.0.0.1:9001`)
- **Framework:** Next.js `16.5.1` + Prisma ORM `7.10.1` (`@prisma/adapter-pg`) + `@aws-sdk/client-s3`

---

## Implemented Scope

- **Public 3D Experience (`/`):** Interactive WebGL Sapphire Studio capsule sequence (GSAP ScrollTrigger + Three.js / React Three Fiber) with reduced-motion fallback.
- **Patient & Employee Access Portals (`/portal`, `/login`, `/register`, `/change-password`):** Dedicated Portal Gateway separating Patient Login/Registration from Employee Workspaces (`Administrator`, `Pharmacist`, `Delivery Partner`), enforcing workspace-to-role authorization in PostgreSQL inside `Credentials.authorize` plus optional forced first-login password setup (`POST /api/profile/password`). Public `/register` strictly assigns `CUSTOMER` role.
- **Database-Backed Medicine Catalogue (`/shop`, `/medicines`, `/medicines/[slug]`):**
  - `Category`, `Medicine`, `MedicineImage`, and `InventoryBatch` PostgreSQL models with non-negative `CHECK` constraints and FEFO (`expiryDate ASC`) indexing.
  - 35 distinct WebP studio product assets + 8 category renders mapped in `public/images/asset-manifest.json`.
- **Persistent Cart, Wishlist, Profile & Delivery Addresses (`/cart`, `/wishlist`, `/profile`, `/profile/addresses`):**
  - Authenticated PostgreSQL `Cart` & `CartItem` persistence (`unitPricePaiseAtAdd`, server-calculated integer-paise totals), `WishlistItem`, profile updates, and transaction-safe single-default `Address` CRUD.
- **Private Prescription Upload, Object Storage & Pharmacist Verification (`/prescriptions`, `/pharmacist`):**
  - Private-by-default S3/MinIO object storage (`mediserve-prescriptions-dev`) using least-privilege application credentials (`mediserve-rx-policy`) and randomized UUID object keys.
  - Strict binary magic-byte inspection (`PDF`, `JPEG`, `PNG`; rejecting SVG, HTML, executables, malformed uploads, and stream-bounded multipart bodies up to configurable `PRESCRIPTION_MAX_BYTES`, default & max `5 MB`) plus documented quarantine scan boundary (`VERIFIED_SIGNATURE` vs production antivirus scanning).
  - Ownership + role-verified streaming (`/api/prescriptions/[id]/file`) with `nosniff`, `CSP: default-src 'none'; sandbox`, `Cache-Control: private, no-store`, and immutable `AuditLog` tracking.
  - Manual Pharmacist Review Portal (`/pharmacist`) supporting `START_REVIEW` concurrency locks, manual medicine + quantity approval (`PrescriptionMedicineApproval`), rejection/resubmission with required feedback, review history (`PrescriptionReview`), and server-enforced Cart Rx Eligibility verification (`GET /api/cart/eligibility`).

---

## Local Development Setup

### 1. Configure `.env`

Copy `.env.example` to `.env` (never committed) and set local PostgreSQL, Auth.js, and MinIO credentials (`S3_ENDPOINT="http://127.0.0.1:9000"`, `S3_BUCKET="mediserve-prescriptions-dev"`, least-privilege `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`, `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD`, `PRESCRIPTION_MAX_BYTES="5242880"`, and independent `openssl rand -base64 32` values for `AUTH_SECRET` and `DELIVERY_OTP_SECRET`).

### 2. Start PostgreSQL & Private MinIO Services

Run PostgreSQL and MinIO inside Docker Compose while Next.js runs directly on the host machine:

```bash
docker compose up -d postgres minio minio-init
docker compose ps -a
docker compose logs minio-init
```

- **Storage Health Check:** `mediserve-minio` checks `/minio/health/live` cleanly (`docker inspect --format='{{.State.Health.Status}}' mediserve-minio`).
- **Private Bucket Verification:** `minio-init` creates `mediserve-prescriptions-dev`, disables anonymous access (`private`), creates least-privilege IAM policy `mediserve-rx-policy`, and binds `S3_ACCESS_KEY_ID`.
- **MinIO Web Console:** Bound to `http://127.0.0.1:9001` (sign in using `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` from `.env`).

### 3. Apply Migrations & Seed Synthetic Data (Local Dev Only)

```bash
npm install
npx prisma validate
npx prisma migrate deploy

# Local development/test synthetic seed ONLY (NEVER run against production or remote databases)
DEMO_SEED_DATABASE_URL="postgresql://mediserve:<local-dev-password>@127.0.0.1:5433/mediserve?schema=public" \
DEMO_ADMIN_PASSWORD="<StrongLocalDevDemoPassword1!>" \
  npx prisma db seed
```

- Verify migration status with `npx prisma migrate status`. Never run `npx prisma migrate reset` against an active database with customer records.
- **Seed Database Isolation:** Under Prisma `7.10.1` (`prisma.config.ts`), `prisma migrate deploy` uses `DATABASE_URL`, whereas `npx prisma db seed` and `prisma/seed.ts` **never fall back to `DATABASE_URL`** and refuse to run when `NODE_ENV=production`. Both `DEMO_SEED_DATABASE_URL` (strictly local loopback hosts `127.0.0.1`, `localhost`, or `[::1]` targeting `mediserve`, `mediserve_dev`, `mediserve_test`, or `mediserve_e2e`) and an explicit strong `DEMO_ADMIN_PASSWORD` (`>= 12` chars with uppercase, lowercase, digit, and symbol; zero hardcoded fallback password) are required before connecting.
- **Existing User Protection & Atomic Execution:** `prisma/seed.ts` executes its ownership preflight and all catalogue, inventory, and demo-user writes inside a single PostgreSQL `Serializable` transaction (with bounded retries only on serialization conflicts `P2034` that rerun the full preflight). Non-seed user accounts (registered customers and provisioned staff) are never modified by demo seeding. If any of the 4 synthetic demo email addresses (`patient.demo@mediserve.local`, `pharmacist.demo@mediserve.local`, `admin.demo@mediserve.local`, `delivery.demo@mediserve.local`) already exists without explicit seed ownership (`isSeedManaged = true` with matching role), or registers concurrently mid-seed, `prisma/seed.ts` **fails closed and rolls back all writes**, preserving that account's password hash, role, and active status. Only accounts explicitly created as `isSeedManaged = true` with a matching role are updated on re-seed.

#### Reconciling Legacy Local Demo Accounts (Local Dev Only)

Migration `20261216000000_add_user_is_seed_managed` defaults all pre-existing `User` rows to `isSeedManaged = false` and never infers ownership from email or role. Consequently, pre-existing local demo accounts created prior to that migration intentionally trigger the fail-closed guard on re-seed. **Never run reconciliation or demo seeding against production or remote databases.**

1. **Inspect existing local demo accounts first (read-only on `127.0.0.1:5433`):**

   ```bash
   docker compose exec -T postgres psql -U mediserve -d mediserve -c \
     "SELECT id, email, role, \"isActive\", \"isSeedManaged\", \"createdAt\" FROM \"User\" WHERE email IN ('patient.demo@mediserve.local', 'pharmacist.demo@mediserve.local', 'admin.demo@mediserve.local', 'delivery.demo@mediserve.local');"
   ```

2. **Option A — Intentionally reset a disposable local database** (if preserving prior local demo data is unnecessary; resets only the local container DB, never run on production):
   - Recreate only your disposable local dev/test database (e.g., `DROP DATABASE mediserve_test;` for `npm run test:integration`, or reset the local dev `mediserve` database after verifying no needed data exists) and re-run `npx prisma migrate deploy` followed by the `npx prisma db seed` command above.

3. **Option B — Explicit manual reconciliation (local dev only, after operator verification):**
   - Only after inspecting the output of step 1, confirming the exact `id`, `email`, and expected `role`, and confirming the account is a synthetic local fixture rather than an operator/customer account, opt each verified row in individually:

   ```bash
   # LOCAL DEV ONLY — substitute verified row id, email, and role after explicit confirmation
   docker compose exec -T postgres psql -U mediserve -d mediserve -c \
     "UPDATE \"User\" SET \"isSeedManaged\" = true WHERE id = '<verified-id>' AND email = 'patient.demo@mediserve.local' AND role = 'CUSTOMER';"
   ```

### 4. Start the Application

```bash
npm run dev
```

Open `http://127.0.0.1:3000`. Inspect PostgreSQL via `npx prisma studio` (`http://localhost:5555`).

### 5. Controlled Pharmacist Provisioning (Development Only)

Public registration (`/register`) always assigns `CUSTOMER`. Never assign privileged roles through public forms or publish default staff credentials in UI screens.

To create a new synthetic `PHARMACIST` account safely from CLI (create-only; existing emails are rejected cleanly without overwriting or promoting existing accounts):

```bash
PHARMACIST_PROVISION_PASSWORD="<StrongLocalPassword1!>" npm run staff:provision-pharmacist -- \
  --email pharmacist.ops@mediserve.local \
  --name "Dr. Ananya Rao"
```

After workspace sign-in via `/portal` (`?portal=patient` or `?portal=employee&workspace=admin|pharmacist|delivery`), `PHARMACIST` accounts redirect to `/pharmacist`, `ADMIN` accounts redirect to `/admin`, `DELIVERY_PARTNER` accounts redirect to `/delivery`, and `CUSTOMER` accounts redirect to `/shop` (or `/change-password` when first-login password setup is required).

### 6. Controlled Administrator Provisioning (Development Only)

Public registration (`/register`) and `/admin/staff` never create `ADMIN` accounts. To create a new administrator safely from CLI (create-only; refuses to overwrite existing accounts):

```bash
ADMIN_PROVISION_PASSWORD="<StrongAdminPass1!>" npm run staff:provision-admin -- \
  --email admin.ops@mediserve.local \
  --name "Platform Administrator"
```

### 7. Controlled Delivery Partner Provisioning (Development Only)

Administrators can provision `PHARMACIST` and `DELIVERY_PARTNER` accounts from `/admin/staff` (with activation control and mandatory first-login password change), or developers can create a new synthetic partner account safely from CLI (create-only):

```bash
DELIVERY_PROVISION_PASSWORD="<StrongCourierPass1!>" npm run staff:provision-delivery -- \
  --email delivery.ops@mediserve.local \
  --name "Arjun Menon" \
  --phone "+919876500009"
```

---

## Production Retention & Deletion Boundary

In a real healthcare production deployment (not this academic synthetic prototype), prescription files and `AuditLog` ledgers would require:

1. Automated S3 lifecycle retention rules aligned with regional pharmacy law (e.g., encrypted archival + scheduled expiry purge after retention window).
2. Asynchronous malware scanning (e.g., ClamAV / GuardDuty Malware Protection) in an isolated quarantine bucket before promoting documents to `VERIFIED_SCAN`.
3. Redaction/anonymization policies for user erasure requests paired with immutable regulatory audit retention.

### Checkout Reservation Expiration Architecture

- Local development supports opportunistic expiration cleanup during checkout reads/creation plus manual execution via `npm run checkout:expire` (`scripts/expire-reservations.ts`), enforcing atomic, idempotent `StockReservation` release (`CHECKOUT_RESERVATION_MINUTES=15`, `FEFO_MIN_SHELF_LIFE_DAYS=7`).
- In production AWS deployments, an **Amazon EventBridge Scheduler** rule (every 1–2 minutes) invokes an authenticated background task/worker running `npm run checkout:expire` so stale unpaid holds are released even when no customers visit `/checkout`.
- Destructive & concurrent race integration tests run automatically against an isolated `mediserve_test` PostgreSQL database via `npm run test:integration` without modifying local development records.

### Cash on Delivery (COD) Orders, Inventory & Delivery Lifecycle

1. **Payment Architecture (COD First / Online Deferred):** Cash on Delivery (`CASH_ON_DELIVERY`) is the sole active checkout payment method (`POST /api/orders`); Razorpay/online gateways are deferred cleanly behind the extensible `Payment` ledger (`PaymentStatus.PENDING` at placement -> `COLLECTED` by authorized staff/partner only).
2. **Order Placement & Inventory Consistency:** Confirming a COD order converts `StockReservation` from `ACTIVE` to `COMMITTED` (preventing expiration sweeps from releasing stock) and clears only purchased cart items. Physical `InventoryBatch.quantityAvailable` is deducted once idempotently at dispatch (`OUT_FOR_DELIVERY`).
3. **Order Lifecycle & Cancellation Policy:** Authorized role progression runs `CONFIRMED -> PROCESSING -> PACKED -> READY_FOR_DISPATCH -> OUT_FOR_DELIVERY -> DELIVERED` (or `FULFILLMENT_BLOCKED` / `DELIVERY_FAILED` / `RETURNED`). Customers may cancel eligible orders prior to `READY_FOR_DISPATCH` (`POST /api/orders/[id]/cancel`), restoring committed reservations atomically. Post-dispatch failures require explicit authorized return inspection (`POST /api/delivery/[orderId]/return-inspection`) and never automatically restore sellable stock.

### Pharmacist Operations Portal (`/pharmacist/**`)

- **Dashboard Overview (`/pharmacist`):** Real PostgreSQL KPIs, 7-day prescription upload/review activity chart, fulfillment pipeline breakdown, FEFO inventory health, and immutable `AuditLog` feed.
- **Prescription Workbench (`/pharmacist/prescriptions`):** Search, status/assignment/date filters, pagination, `UNDER_REVIEW` concurrency lock, private MinIO streaming preview, scoped Rx medicine + max-quantity approval, rejection/resubmission, and audit history.
- **Order Fulfillment & Preparation (`/pharmacist/orders`, `/pharmacist/orders/[id]`):** Filter/sort queue with minimized recipient labels, FEFO batch allocation inspection, live prescription & batch revalidation, persistent medicine preparation checklist, and pharmacist lifecycle actions (`PROCESSING`, `PACKED`, `READY_FOR_DISPATCH`, `FULFILLMENT_BLOCKED`, `CANCELLED_RX_REJECTED`). Pharmacists cannot mark orders delivered or collect COD cash.
- **Inventory Ledger & Batch Details (`/pharmacist/inventory`, `/pharmacist/inventory/[slug]`):** Uses the exact checkout FEFO availability computation (`isActive && !isQuarantined && !isRecalled && expiryDate > now`), showing active temporary holds, committed orders, and batch audit trails. Product pricing and stock mutation controls remain restricted to `ADMIN`.
- **Alerts & Deduplicated Notifications (`/pharmacist/alerts`, `/pharmacist/notifications`):** Development thresholds (`<= 15` low stock; `30 / 60 / 90` day expiry windows) and event-key deduplicated `StaffNotification` + per-pharmacist `StaffNotificationRead` tracking.

### Administrator Platform Control Center (`/admin/**`)

- **Overview & Real Analytics (`/admin`, `/admin/analytics`):** PostgreSQL-backed KPIs separating Gross Order Value, COD Outstanding (unpaid), COD Cash Collected, and Reconciled Settlements, plus date-range filters and formula-injection-safe CSV exports (`/api/admin/analytics?format=csv`).
- **Customer & Staff Governance (`/admin/customers`, `/admin/staff`):** Account search/suspension (immediately invalidating active JWT sessions via DB `isActive` check), last-admin protection, and staff provisioning strictly scoped to `PHARMACIST` and `DELIVERY_PARTNER`.
- **Catalogue & Isolated Product Assets (`/admin/medicines`, `/admin/categories`):** Create/edit SKUs and categories with integer-paise pricing (historical order snapshots preserved), audited `requiresPrescription` changes, and WebP/PNG/JPEG product image uploads stored in the separate `PRODUCT_ASSETS_BUCKET` MinIO bucket (`mediserve-product-assets-dev`) cleanly isolated from private prescription files.
- **Transactional Inventory & Movement Ledger (`/admin/inventory`):** Receive FEFO batches, execute audited stock receipts/adjustments/damaged write-offs blocked against negative stock or reductions below protected reservations, and manage batch quarantine/recall flags tracked in `InventoryMovement`.
- **Dispatch Assignment & COD Settlement (`/admin/deliveries`, `/admin/payments`):** Transaction-locked partner assignment on `READY_FOR_DISPATCH` orders and idempotent single-settlement `CodSettlement` ledger preventing duplicate settlements or settling uncollected COD orders.
- **Rx Oversight, Read-Only Audit Logs & Settings (`/admin/prescriptions`, `/admin/audit-logs`, `/admin/settings`):** Aggregated prescription turnaround oversight (no access to private Rx document streams), redacted read-only `AuditLog` browsing, and platform thresholds without weakening prescription security invariants.

### Delivery Partner Portal (`/delivery/**`)

- **Mobile-First Courier Workspace (`/delivery`, `/delivery/assigned`, `/delivery/active`, `/delivery/orders/[id]`):** Live partner shift availability (`AVAILABLE | BUSY | OFFLINE` synchronized with Admin Dispatch Board), assignment accept/decline with immediate prior-partner access revocation, pharmacy pickup confirmation (strictly blocked until pharmacy stages `READY_FOR_DISPATCH`, without double stock deduction), and `OUT_FOR_DELIVERY` dispatch trigger.
- **Cryptographic Doorstep OTP & Exact COD Collection:** Picking up a ready package issues a 6-digit OTP (`deliveryPinHash` HMAC-SHA256 bound to `orderId + customerId + partnerId`, AES-256-GCM customer display on `/orders/[id]`, 24h expiry, 5-attempt lockout, single-use consumption). Completing delivery verifies the customer OTP and exact server COD amount (`PaymentStatus.COLLECTED`); mismatched COD flags `RECONCILIATION_REQUIRED`. Delivery partners never see prescription documents, clinical notes, or plaintext OTP digests/secrets.
- **COD Cash Wallet, Handover & Settlements (`/delivery/wallet`, `/delivery/settlements`):** Tracks today's cash, pending handover balances, and submitted handover batches (`handoverBatchRef`). Partners cannot self-settle payments — Administrator verification in `/admin/payments` remains mandatory.
- **Delivery Exceptions, History & Notifications (`/delivery/history`, `/delivery/notifications`, `/delivery/profile`):** Failed-attempt and `RETURN_PENDING` exception reporting (never marking COD paid or auto-restocking inventory), privacy-masked completed delivery history, and per-partner deduplicated alerts.

---

## Verification & Testing Commands

```bash
npm run format:check
npm run lint
npm run typecheck
npx prisma migrate deploy  # Apply PostgreSQL migrations non-destructively
npm run test               # Vitest unit tests
npm run test:integration   # Isolated mediserve_test PostgreSQL + MinIO integration & concurrency tests
npm run checkout:expire    # Expire stale temporary checkout reservations cleanly
npm run build
PORT=3110 npm run test:e2e
```

> **Note:** `npm run test:integration` (`scripts/run-isolated-integration.mjs`) validates `INTEGRATION_DATABASE_URL` or local `DATABASE_URL` against loopback hosts (`127.0.0.1`, `localhost`, `[::1]`) and approved database names before executing `prisma migrate deploy`, `prisma db seed` (Targeting `mediserve_test` only), or Vitest. Remote/RDS targets fail closed prior to spawning any Prisma CLI process.

---

## Reference Documentation

- Architecture, Prisma Schema & Milestones: [PROJECT_PLAN.md](./PROJECT_PLAN.md)
- Visual Tokens & Component Guidelines: [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)
- Security & Engineering Guardrails: [AGENTS.md](./AGENTS.md)
- Security Audit & Threat Model: [docs/SECURITY_AUDIT.md](./docs/SECURITY_AUDIT.md), [docs/THREAT_MODEL.md](./docs/THREAT_MODEL.md)
- Performance Baseline, Caching & Load Testing (`scripts/perf-measure.mjs`, `scripts/perf-load-test.mjs`): [docs/PERFORMANCE_REPORT.md](./docs/PERFORMANCE_REPORT.md), [docs/CACHING_STRATEGY.md](./docs/CACHING_STRATEGY.md), [docs/LOAD_TEST_REPORT.md](./docs/LOAD_TEST_REPORT.md)
- Production Docker Containerization, Security Scans & Runbook (`Dockerfile`, `compose.prod.yml`, `.env.docker.example`): [docs/DOCKER.md](./docs/DOCKER.md), [docs/CONTAINER_SECURITY.md](./docs/CONTAINER_SECURITY.md), [docs/CONTAINER_ARCHITECTURE.md](./docs/CONTAINER_ARCHITECTURE.md), [docs/DEPLOYMENT_RUNBOOK.md](./docs/DEPLOYMENT_RUNBOOK.md)
- GitHub Actions CI/CD, Secret & Audit Gates & Release Process (`.github/workflows/ci.yml`, `.gitleaks.toml`, `scripts/check-npm-audit.mjs`): [docs/GITHUB_ACTIONS.md](./docs/GITHUB_ACTIONS.md), [docs/CI_CD_ARCHITECTURE.md](./docs/CI_CD_ARCHITECTURE.md), [docs/RELEASE_PROCESS.md](./docs/RELEASE_PROCESS.md)
