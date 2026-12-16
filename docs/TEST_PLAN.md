# MediServe — Integration & Regression Test Plan

## 1. Scope & Objectives

This test plan covers end-to-end functional, transactional, database, security, accessibility, and build verification across all four implemented MediServe roles:

1. **Customer** (`/shop`, `/medicines`, `/cart`, `/wishlist`, `/prescriptions`, `/checkout`, `/orders/**`, `/profile/**`)
2. **Pharmacist** (`/pharmacist/**`)
3. **Administrator** (`/admin/**`)
4. **Delivery Partner** (`/delivery/**`)

**Payment Mode Scope:** Cash on Delivery (`CASH_ON_DELIVERY`) is the sole active checkout payment method. Razorpay and all online payment gateways remain intentionally deferred.

---

## 2. Test Environment & Isolation Guarantees

| Layer                  | Configuration                                                                | Isolation Mechanism                                                          |
| ---------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Runtime                | Node.js `v24.23.0` (`>=24.0.0 <25.0.0`), `npm 11.21.3`                       | `.nvmrc` + `package.json` `engines`                                          |
| Database (Dev)         | `postgres:16-alpine` (`mediserve` on `127.0.0.1:5433`)                       | Preserved across E2E & never reset                                           |
| Database (Integration) | Dedicated `mediserve_test` on `127.0.0.1:5433`                               | Switched automatically by `scripts/run-isolated-integration.mjs`             |
| Object Storage         | Chainguard MinIO (`127.0.0.1:9000`, `S3_BUCKET=mediserve-prescriptions-dev`) | Private anonymous-disabled buckets; test files prefixed/cleaned per run      |
| CI Database & Storage  | GitHub Actions `postgres:16-alpine` + Chainguard MinIO services              | Ephemeral container runner (`CI=true`, `.github/workflows/ci.yml`)           |
| Browser Automation     | Playwright Chromium (`workers: 1`, SwiftShader WebGL)                        | Separate `browser.newContext()` per role (`1440x900`, `768x1024`, `390x844`) |

### Synthetic Test Personas

- **Customer accounts:** Fresh dynamically registered accounts per E2E/integration scenario plus seeded demo customer (`patient.demo@mediserve.local`)
- **Pharmacist:** Seeded synthetic account (`pharmacist.demo@mediserve.local`) & test-scoped `PHARMACIST` accounts provisioned cleanly in `mediserve_test`
- **Administrator:** Seeded synthetic account (`admin.demo@mediserve.local`) & test-scoped `ADMIN` accounts in `mediserve_test`
- **Delivery Partners:** Seeded synthetic courier (`delivery.demo@mediserve.local` — Vikram Rao) + multiple isolated test partners (`Partner A`, `Partner B`, `Suspended Partner`) in `mediserve_test`

> Seed passwords in dev/test use operator-supplied `DEMO_ADMIN_PASSWORD` against explicit local `DEMO_SEED_DATABASE_URL` and are never hardcoded, rendered in UI, or committed to `.env` files.

---

## 3. Reproducible Verification Commands

```bash
# 1. Code Formatting, Lint, TypeScript & Unit Logic
npm run format:check
npm run lint
npm run typecheck
npm run test

# 2. Isolated PostgreSQL & MinIO Integration + Concurrency + RBAC Matrix
npx prisma validate
npx prisma migrate status
npm run test:integration

# 3. Reservation Expiration Job & Production Build
npm run checkout:expire
npm run build

# 4. Playwright Full Browser E2E Regression (against single production server)
DEMO_SEED_DATABASE_URL="postgresql://mediserve:<local-dev-password>@127.0.0.1:5433/mediserve?schema=public" \
DEMO_ADMIN_PASSWORD="<OperatorLocalE2EPassword1!>" \
  npx prisma db seed
DEMO_ADMIN_PASSWORD="<OperatorLocalE2EPassword1!>" PORT=3126 npx playwright test

# 5. Dependency Vulnerability & Container Validation
npm audit --omit=dev
npm audit
docker compose config --quiet
```

---

## 4. Test Suites & Coverage Matrix

| Area                                         | Automated Suite                                    | Verification Scope                                                                                                                                                                                                                                                                                  |
| -------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain Logic, OTP Crypto, Pricing & Schemas  | `tests/unit/*.test.ts` (7 files)                   | FEFO sorting/exclusions, paise math, Zod strict schemas, Rx/Order/Delivery state machines, HMAC-SHA256 OTP binding, AES-256-GCM OTP roundtrip, magic-byte file signatures                                                                                                                           |
| PostgreSQL Schema & Auth                     | `tests/integration/db-auth.test.ts`                | 18 CHECK constraints, `AuditLog` append-only trigger, unique cart/wishlist/default-address indexes, bcryptjs hashing, customer-only `/api/auth/register`, IDOR isolation                                                                                                                            |
| Concurrency & FEFO Locks                     | `tests/integration/checkout-concurrency.test.ts`   | Parallel competing checkouts with `SELECT ... FOR UPDATE`, zero negative/oversold inventory, stale reservation expiration                                                                                                                                                                           |
| Private Storage & Rx Gating                  | `tests/integration/prescription-storage.test.ts`   | MinIO S3 storage, magic-byte & SVG rejection, anonymous/cross-customer/admin/partner blocking, scoped medicine + qty approvals, resubmission & expiry                                                                                                                                               |
| COD Lifecycle & Exceptions                   | `tests/integration/orders-cod-lifecycle.test.ts`   | Partial cart clear, idempotent order submit, committed hold immune to sweep, single dispatch stock deduction, pre-dispatch cancel release, legacy OTP bypass rejection                                                                                                                              |
| Pharmacist Workbench                         | `tests/integration/pharmacist-ops.test.ts`         | `UNDER_REVIEW` optimistic concurrency lock, prep checklist gating, Rx revocation fulfillment block, FEFO batch views, deduplicated alerts/notifications                                                                                                                                             |
| Admin Control Center                         | `tests/integration/admin-ops.test.ts`              | Staff provisioning constraints, immediate suspension invalidation, price snapshot preservation, negative-stock/reservation-protected adjustments, single `CodSettlement` enforcement, redacted audit logs                                                                                           |
| Delivery Partner & OTP/Wallet                | `tests/integration/delivery-partner.test.ts`       | Partner availability sync, IDOR assignment blocking, decline/reassignment access revocation, unprepared pickup block, 5-attempt OTP lockout + persistence, OTP expiry & regeneration invalidation, COD mismatch flagging, handover & Admin settlement                                               |
| 4-Role Permission Matrix                     | `tests/integration/role-permission-matrix.test.ts` | Unauthenticated (`401`) & cross-role (`403`) matrix checks across Customer/Pharmacist/Admin/Delivery APIs, privilege escalation & body-field tampering checks                                                                                                                                       |
| Browser 3D, Storefront, Checkout, 4-Role E2E | `tests/e2e/*.spec.ts` (8 files)                    | 3D landing (`0–100%`), `/shop`, `/medicines` pagination/sort/search, `/cart`, `/wishlist`, `/profile/addresses`, `/prescriptions`, `/checkout`, `/orders/[id]` OTP, `/pharmacist/**`, `/admin/**`, `/delivery/**`, desktop (`1440px`), tablet (`768px`), mobile (`390px`), `prefers-reduced-motion` |
