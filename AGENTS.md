# AGENTS.md — MediServe Engineering & Cloud Standards

This file defines mandatory rules, invariants, workflows, and verification standards for all contributors and AI coding agents working on **MediServe — Healthcare at Your Doorstep**.

---

## 1. Runtime & Dependency Standards

- **Node.js Runtime:** Standardize on **Node.js 24 LTS** (`24.x`, pinned in `.nvmrc` and `package.json` `engines.node`) across local development, Docker images (`node:24-alpine`), and GitHub Actions (`node-version: '24'`).
- **Single Package Manager:** Use **`npm`** exclusively and commit `package-lock.json`. Do not introduce `pnpm-lock.yaml` or `yarn.lock`.
- **Dependency Hygiene:** Use compatible, stable dependency versions; avoid unnecessary experimental packages or unstable flags.

---

## 2. Non-Negotiable Domain & Security Invariants

1. **Hard Pre-Payment & Pre-Fulfillment Prescription Gate:**
   - Any `Order` or checkout containing `requiresPrescription = true` medicine(s) **MUST NOT** initiate payment (`POST /api/payments/razorpay/order`), capture payment, or transition into `READY_FOR_PAYMENT`, `CONFIRMED`, `PACKING`, `ASSIGNED_FOR_DELIVERY`, `OUT_FOR_DELIVERY`, or `DELIVERED` unless its linked `Prescription` has `status = APPROVED` (verified in PostgreSQL inside a transaction, never from client payloads) and is unexpired (`expiresAt > now()`).
   - `REJECTED` or `EXPIRED` prescriptions must be strictly blocked at checkout and payment.
   - Revalidate prescription approval, stock availability, batch expiry dates, and server pricing before **both** payment initiation and fulfillment.
   - All order state transitions must go through `src/lib/domain/order-state-machine.ts`. Never mutate `Order.status` directly without calling the state machine guard and appending an `OrderStatusHistory` row.
2. **Server-Side RBAC, Rate Limiting & Ownership Enforcement:**
   - Every protected Route Handler and Server Action must call `requireAuth()` / `requireRole([...])` from `src/lib/rbac.ts`.
   - Always check ownership (`customerId === session.user.id` or `partnerId === session.user.id`) unless the caller holds `ADMIN` (or `PHARMACIST` for prescription review).
   - `POST /api/auth/register` must **always** assign `role: "CUSTOMER"` and ignore any client-provided role field.
   - Apply rate limiting (`src/lib/rate-limit.ts`) on authentication endpoints, prescription uploads, and delivery PIN verification.
3. **Private Prescription File Handling:**
   - Prescription uploads must **never** be placed in `public/`.
   - Validate file size (`<= 5 MB`) and binary magic bytes (allow only `application/pdf`, `image/jpeg`, `image/png`; explicitly reject `image/svg+xml` and HTML).
   - Serve prescription files exclusively via `/api/prescriptions/[id]/file` after auth + ownership/role checks, with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`, and `Cache-Control: private, no-store`.
4. **Transactional Monetary, Inventory & Delivery PIN Integrity:**
   - Store and compute all monetary values in integer **paise** (`pricePaise`, `totalPaise`). Never use floating-point currency math.
   - Server-side checkout must recompute prices exclusively from `Medicine.pricePaise` in PostgreSQL; ignore client-submitted prices or totals.
   - Prevent concurrent overselling using PostgreSQL row locking (`SELECT ... FOR UPDATE`), expiring `InventoryReservation` records, FEFO (`expiryDate ASC`) on non-expired `InventoryBatch` rows, and SQL `CHECK` constraints preventing negative quantities.
   - Hash delivery confirmation PINs securely (`deliveryPinHash`) and enforce retry limits (max 5 failed attempts before lockout).
5. **Payment & Webhook Security (Razorpay Test Mode):**
   - Verify Razorpay payment callbacks using HMAC-SHA256 with `crypto.timingSafeEqual`.
   - Verify webhooks against the raw request body and enforce strict idempotency via `Payment.idempotencyKey`, unique `razorpayPaymentId`, and `WebhookEvent` deduplication.
6. **Database & Application Audit Log Immutability:**
   - Append an immutable `AuditLog` record (`src/lib/audit.ts`) for authentication events, role changes, prescription uploads/views/reviews, inventory batch changes, order status overrides, delivery PIN lockouts, and payment/refund events.
   - Restrict `AuditLog` updates and deletes through both PostgreSQL trigger/permission constraints and insert-only application helpers.
7. **Synthetic Data Only:**
   - Never commit real patient health information (PHI), real prescriptions, real payment credentials, or `.env` files. All seeded data and tests must use clearly synthetic fixtures.

---

## 3. Code Architecture & UI Quality Conventions

- **Reference Documents:**
  - Architecture, DB schema, API routes, and milestones: [PROJECT_PLAN.md](./PROJECT_PLAN.md)
  - Colors, typography, spacing, motion, and UI components: [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)
- **TypeScript Strictness:** `strict: true`, no `any` escapes unless unavoidable at third-party boundaries (prefer `unknown` + Zod parsing).
- **Validation:** Define shared Zod schemas in `src/lib/validators/`. Validate all `req.json()`, `FormData`, search params, and environment variables (`src/lib/env.ts`).
- **Error Handling:** Return uniform JSON envelopes `{ error: { code, message, details? } }`. Never leak stack traces, SQL errors, or secret values to HTTP responses.
- **No Dead UI & Complete UI States:** Every button, form, filter, and dashboard action must invoke real API handlers or Server Actions and reflect persisted DB state. Include skeleton loaders, empty states, and error states on all async UI views.
- **UI, Accessibility & Visual Browser Testing:**
  - Wrap app animations in `<MotionConfig reducedMotion="user">`.
  - Apply `tabular-nums` on all monetary values, counts, and KPIs.
  - Ensure interactive elements have accessible labels, keyboard navigation, mobile-first responsiveness, and `>= 44px` mobile touch targets.
  - Follow `DESIGN_SYSTEM.md` — avoid generic AI layouts, excessive gradients, or unrequested neon styles.
  - Perform Playwright/browser visual verification during UI milestones.

---

## 4. Continuous DevOps, Docker & AWS Guardrails

- **Incremental DevOps:**
  - M0: Git, `.nvmrc` (Node 24 LTS), env validation, initial GitHub Actions CI (`lint`, `typecheck`, `unit tests`, `build`).
  - M1: Docker Compose PostgreSQL (`postgres:16-alpine`) + DB/constraint tests.
  - M3–M4: Multi-stage Docker (`node:24-alpine`, `linux/amd64` + `linux/arm64` via Buildx) & full Compose stack.
  - Later milestones: Vulnerability scanning (Trivy / `npm audit`), Terraform IaC, AWS OIDC, monitoring, and rollback.
- **No Unapproved Cloud Provisioning:** **NEVER** run `terraform apply`, `aws ec2 run-instances`, `aws rds create-db-instance`, or create any paid AWS resources without explicit user approval.
- **AWS & Terraform Standards (`infra/terraform/`):**
  - Use **GitHub Actions OIDC** (`aws-actions/configure-aws-credentials`) — never store static AWS access keys in GitHub Secrets or EC2 `.env`.
  - Apply least-privilege IAM roles, consistent resource tagging (`Project=MediServe`, `Environment`, `ManagedBy=Terraform`, `Owner`), **AWS Budget alerts**, and **limited CloudWatch log retention** (`retention_in_days = 14`).
  - RDS PostgreSQL must remain in private subnets (`publicly_accessible = false`); S3 bucket must block all public access and enforce server-side encryption.
  - Use health-checked container replacement with rollback on the single EC2 instance; accurately describe it as single-instance replacement with brief downtime, never claiming HA or zero-downtime.
  - Always include `terraform fmt -check`, `terraform validate`, cost estimation, TLS/domain cost notes, and `terraform destroy` cleanup instructions.

---

## 5. Development & Verification Commands

```bash
# Quality & Type Checks (M0+)
npm run lint
npm run format:check
npm run typecheck

# Database (M1+)
npx prisma validate
npx prisma migrate deploy
npx prisma db seed

# Automated Tests (M0+)
npm run test          # Vitest unit & integration tests
npm run test:e2e      # Playwright E2E / visual smoke tests

# Production Build & Container Checks
npm run build
docker compose config
```

### Local Environment Notes

- Toolchain verified on host: `node v24.23.0` (LTS), `npm 11.21.3`, `git 2.34.1`, `docker 29.8.1`, `docker compose v5.5.1`, `aws-cli 2.36.1`, `psql 14.24`.
- Note: `terraform` is not yet installed locally, and local `docker` daemon / `postgresql` service must be started on the host machine when running container or DB commands.

---

## 6. Milestone Execution Protocol (Frontend-First)

1. Follow the **Frontend-First** milestone roadmap in [PROJECT_PLAN.md](./PROJECT_PLAN.md): implement and visually inspect the frontend (`M0` -> `M2-FE`) using modular mock services before wiring PostgreSQL/backend APIs (`M3-BE` -> `M6-BE`) and cloud/Terraform (`M7-OPS` -> `M8-OPS`).
2. Keep mock service interfaces cleanly separated (`src/services/`) so backend integration requires zero component rewrites.
3. Write or update tests alongside every milestone—especially RBAC boundaries, pre-payment prescription gating, expiring reservations, and concurrency controls once backend milestones begin.
4. Never claim a check or build passed without actually running it after the final edit of that milestone.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
