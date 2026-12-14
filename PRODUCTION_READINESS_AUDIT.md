# MediServe — Production Readiness Audit

**Audit Date:** 2026-12-14  
**Scope:** Read-only architecture, security, environment, container, database, CI/CD, and AWS pre-deployment readiness audit of **MediServe — Healthcare at Your Doorstep**  
**Runtime Stack:** Next.js `16.5.1` (App Router), React `19.3.1`, TypeScript `6.0.3`, Node.js `24` LTS, PostgreSQL `16` + Prisma `7.10.1` (`@prisma/adapter-pg`), Auth.js `v5.0.0-beta.32`, S3-compatible private object storage (MinIO locally / Amazon S3 in AWS)

---

## 1. Executive Summary

MediServe exhibits strong application-level engineering for an academic healthcare platform: server-authoritative pricing in integer paise, PostgreSQL row-locked FEFO stock reservations, append-only `AuditLog` triggers, hard server-side prescription gating, private prescription streaming (`default-src 'none'; sandbox`), create-only staff provisioning, hardened non-root/read-only Docker images (`node:24-bookworm-slim`), and a comprehensive CI pipeline covering linting, typechecking, unit tests (`51/51`), integration tests (`40/40`), Gitleaks, Trivy, and Playwright E2E specs.

However, **MediServe is NOT yet ready for live production deployment on AWS** until blocking infrastructure, AWS S3 compatibility, readiness-probe, TLS/proxy, and healthcare-operational gaps are resolved.

| Classification   | Count | Summary                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | :---: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PASS**         |  12   | Transactional FEFO/Rx/COD invariants, RBAC, Auth.js session/cookie controls, input/CSRF/log sanitization, multi-stage non-root/read-only Dockerfiles, append-only `AuditLog`, Postgres `CHECK` constraints, advisory-locked sweep worker, CI test/scan gates                                                                                                                  |
| **WARNING**      |  10   | In-memory rate limiter + `X-Forwarded-For` trust, single-instance cache, `scripts/check-npm-audit.mjs` offline silent pass, `S3_FORCE_PATH_STYLE` default, `DELIVERY_OTP_SECRET` optionality, RDS TLS CA config, `ops` image un-scanned in CI, `script-src 'unsafe-inline'` + `trustHost: true`, `10 MB` vs `5 MB` upload limit drift, transient SwiftShader Playwright flake |
| **FAIL**         |   5   | `ACL: "private"` breaks modern AWS S3 (`BucketOwnerEnforced`), `/api/health/ready` skips S3 check with IAM Roles, zero AWS/Terraform IaC + TLS reverse proxy + CD workflow provisioned, online payments deferred (`CASH_ON_DELIVERY` only) + synthetic data only, no asynchronous malware scanner                                                                             |
| **NOT VERIFIED** |   4   | Remote GitHub Actions pass on latest uncommitted fixes, fresh local Trivy image re-scan, live `compose.prod.yml` smoke run after latest changes, AWS RDS SSL / IAM Role / backup restore drill                                                                                                                                                                                |

---

## 2. Current Architecture

### Application & Domain Topology

```mermaid
flowchart LR
  Client["Customer / Pharmacist / Admin / Delivery Browser"] -->|HTTPS via Reverse Proxy in AWS| Web["Next.js 16 Standalone Server (port 3000, uid 1001)"]
  Web -->|Prisma 7 + pg Pool| PG["PostgreSQL 16 (FEFO locks, AuditLog triggers, CHECK constraints)"]
  Web -->|AWS SDK v3 S3Client| S3["Private S3 / MinIO (Prescriptions & Product Assets)"]
  Worker["reservation-worker (ops target)"] -->|pg_try_advisory_lock 88421001| PG
  Migrate["migrate (one-shot ops target)"] -->|prisma migrate deploy| PG
```

- **Frontend & Routing:** Next.js App Router (`src/app/**`), role-isolated workspaces (`/shop`, `/medicines`, `/cart`, `/wishlist`, `/prescriptions`, `/checkout`, `/orders/**` for `CUSTOMER`; `/pharmacist/**`; `/admin/**`; `/delivery/**`; plus `/portal`, `/login`, `/register`, `/change-password`). Landing `/` renders a Three.js/R3F WebGL scene with `prefers-reduced-motion` and fallback stage (`src/components/landing/`).
- **Proxy Gate (`src/proxy.ts`):** Verifies Auth.js JWT cookie presence on protected routes (`/shop`, `/cart`, `/wishlist`, `/prescriptions`, `/pharmacist`, `/admin`, `/delivery`, `/orders`, `/profile`, `/checkout`, `/change-password`) before rendering, redirecting unauthenticated requests to `/login?callbackUrl=...`.
- **Server Authorization & Data Layer (`src/lib/rbac.ts`, `src/services/*.server.ts`):** Every protected Server Component and API route calls `requireAuth()` / `requireRole(...)` / `requirePageAuth(...)`, re-querying live `User.isActive` and `User.mustChangePassword` from PostgreSQL via `getOptionalActor()`, enforcing ownership (`assertOwnerOrRole`), and bounding/validating inputs with Zod (`src/lib/validators/**`).
- **Prescription & Asset Storage (`src/lib/storage/`):** Prescriptions are validated by magic bytes (`application/pdf`, `image/jpeg`, `image/png`) in `src/lib/domain/prescription-file.ts`, stored in private `S3_BUCKET`, and streamed exclusively via `GET /api/prescriptions/[id]/file` (`CUSTOMER` owner or `PHARMACIST` only; `ADMIN` and `DELIVERY_PARTNER` denied). Product assets use an isolated `PRODUCT_ASSETS_BUCKET` via `GET /api/product-assets/[...key]` with regex key validation.
- **Checkout, FEFO & COD Lifecycle (`src/services/checkout.server.ts`, `src/services/order.server.ts`):** Server-side checkout locks `InventoryBatch` rows (`SELECT ... FOR UPDATE`), allocates non-expired non-quarantined batches ordered by `expiryDate ASC`, verifies approved prescription quantity headroom inside transactions, creates expiring `CheckoutSession` / `StockReservation` rows (swept by `scripts/reservation-worker.ts`), and enforces `order-state-machine.ts` transitions alongside 6-digit HMAC-SHA256 + AES-256-GCM doorstep OTP confirmation.

### Environment Variables Inventory (Names & Requirements Only — No Secrets Exposed)

Validated at runtime via Zod in `src/lib/env.ts` (`parseEnv` / `getEnv`):

| Variable                                     | Required?                        | Default / Rule in `src/lib/env.ts`                          | Production Requirement                                             |
| -------------------------------------------- | -------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------ |
| `NODE_ENV`                                   | Optional (default `development`) | `development \| test \| production`                         | Must be `production`                                               |
| `NEXT_PUBLIC_APP_NAME`                       | Optional                         | `"MediServe"`                                               | Set at Docker build & runtime                                      |
| `NEXT_PUBLIC_APP_URL`                        | Required in prod                 | `http://localhost:3000` (URL)                               | Set to `https://<domain>` at Docker build & runtime                |
| `NEXT_PUBLIC_APP_MODE`                       | Optional                         | `"frontend-preview"` (default)                              | **Must** be `"full-stack"`                                         |
| `LOG_LEVEL`                                  | Optional                         | `"info"`                                                    | `"info"` or `"warn"`                                               |
| `DATABASE_URL`                               | **Required** (`full-stack`)      | Enforced by `superRefine`                                   | Private RDS connection string (`?sslmode=verify-full` recommended) |
| `PG_POOL_MAX`                                | Optional                         | `10` (clamped `2..50`)                                      | Tune per replica (`10` for single EC2 `web`, `4` for worker)       |
| `AUTH_SECRET`                                | **Required** (`full-stack`)      | `>= 16` chars dev; `>= 32` chars when `NODE_ENV=production` | `>= 32`-byte cryptographic secret in Secrets Manager / SSM         |
| `DELIVERY_OTP_SECRET`                        | Optional in code (`>= 16` chars) | Falls back to `AUTH_SECRET` in `delivery-otp.ts`            | **Set dedicated `>= 32`-byte secret** independent of `AUTH_SECRET` |
| `AUTH_URL` / `NEXTAUTH_URL`                  | **Required in HTTPS prod**       | Optional URL (`http://localhost:3000` fallback)             | Must start with `https://` to enable `Secure` cookies & HSTS       |
| `AUTH_TRUST_HOST`                            | Optional                         | `"true"` in templates (`trustHost: true` in `authConfig`)   | Safe only behind trusted Nginx/Caddy/ALB normalizing `Host`        |
| `S3_ENDPOINT`                                | Local/MinIO only                 | Optional URL                                                | **Omit on AWS S3** (standard regional endpoint)                    |
| `S3_REGION`                                  | Optional                         | `"ap-south-1"`                                              | `"ap-south-1"`                                                     |
| `S3_BUCKET`                                  | Optional (set in prod)           | `"mediserve-prescriptions-dev"`                             | Dedicated private AWS S3 bucket name                               |
| `PRODUCT_ASSETS_BUCKET`                      | Optional (set in prod)           | `"mediserve-product-assets-dev"`                            | Dedicated private product-assets S3 bucket name                    |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`  | Optional on AWS EC2              | Used if present; omitted -> AWS IAM Role chain              | **Omit on EC2** and use IAM Instance Profile                       |
| `S3_FORCE_PATH_STYLE`                        | Optional                         | Defaults to `"true"`                                        | **Must be `"false"`** on AWS S3                                    |
| `PRESCRIPTION_MAX_BYTES`                     | Optional                         | `10485760` (`10 MB`, max `25 MB`)                           | Set `5242880` (`5 MB`) to align with `AGENTS.md`                   |
| `CHECKOUT_RESERVATION_MINUTES`               | Optional                         | `15` (`1..60`)                                              | `15`                                                               |
| `FEFO_MIN_SHELF_LIFE_DAYS`                   | Optional                         | `7` (`0..90`)                                               | `7`                                                                |
| `EXPIRATION_SWEEP_INTERVAL_SECONDS`          | Optional (worker only)           | `60` (`10..3600` in `reservation-worker.ts`)                | `60`                                                               |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` / `RAZORPAY_*` | Deferred                         | Commented out in `.env.example`                             | Only needed when enabling online payments                          |

_(Local/Compose-only vars in `.env.example` / `.env.docker.example`: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `MINIO_API_PORT`, `MINIO_CONSOLE_PORT`, `IMAGE_TAG`, `APP_PORT`.)_

---

## 3. Completed Readiness Checks

| Area                                          | Check & Evidence Inspected                                                                                                            |                   Status                   | Notes                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Quality & Types**                           | `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test` (`vitest run tests/unit`)                                 |                  **PASS**                  | `0` formatting issues, `0` ESLint errors/warnings, `tsc --noEmit` clean, `8/8` unit files (`51/51` tests) passed (run after recent `cache.ts` and `artifacts.ts` work; unchanged `artifacts.ts` verified with `prettier --check`).                                                                                                                              |
| **Integration Suite**                         | `npm run test:integration` (`scripts/run-isolated-integration.mjs`, 2 consecutive runs prior to final `artifacts.ts` E2E-only edit)   |                  **PASS**                  | `11/11` files (`40/40` tests) passed twice consecutively against PostgreSQL 16 + MinIO.                                                                                                                                                                                                                                                                         |
| **Next.js Prod Build**                        | `npm run build` (standalone trace + App Router routes)                                                                                |                  **PASS**                  | Clean production build verified locally (`25s`).                                                                                                                                                                                                                                                                                                                |
| **Compose Manifests**                         | `docker compose -f compose.yml config --quiet` and `docker compose --env-file .env.docker.example -f compose.prod.yml config --quiet` |                  **PASS**                  | Validated both development and production-like Compose manifests locally in this session.                                                                                                                                                                                                                                                                       |
| **Container Hardening**                       | `Dockerfile` & `compose.prod.yml` inspection                                                                                          |                  **PASS**                  | Multi-stage `node:24-bookworm-slim` pinned by SHA-256 digest; `runner` uses `mediserve` (`uid 1001`), removes global `npm`/`npx`/`corepack`/`yarn`, sets `read_only: true`, `cap_drop: ALL`, `no-new-privileges:true`, bounded `tmpfs`, `127.0.0.1` loopback binding, JSON log rotation (`10m x 3`), and `/api/health/live` + `/api/health/ready` healthchecks. |
| **Database Schema & Integrity**               | `prisma/schema.prisma`, `15` SQL migrations, `src/lib/db.ts`, `src/lib/audit.ts`                                                      |                  **PASS**                  | `15` migrations present; SQL `CHECK` constraints forbid negative stock, non-positive prices, invalid quantities, and `CartItem` price drift; `AuditLog` has `BEFORE UPDATE OR DELETE` trigger (`RAISE EXCEPTION`); singleton bounded `pg.Pool` (`max: PG_POOL_MAX ?? 10`).                                                                                      |
| **Auth, RBAC & CSRF**                         | `src/lib/auth.ts`, `src/lib/auth.config.ts`, `src/lib/rbac.ts`, `src/app/api/auth/register/route.ts`, `src/proxy.ts`                  |                  **PASS**                  | Self-registration forces `UserRole.CUSTOMER` inside transaction; staff login enforces workspace-to-role matching after bcrypt verification; `getOptionalActor()` checks live DB `isActive`; 53 mutating API routes enforce `assertSameOriginRequest` (`grep` verified); `bcrypt` cost `12` (`register`) and `bcryptjs` comparison.                              |
| **Prescription Storage & Streaming**          | `src/lib/domain/prescription-file.ts`, `src/app/api/prescriptions/route.ts`, `src/app/api/prescriptions/[id]/file/route.ts`           |                  **PASS**                  | Magic-byte inspection blocks PE/ELF/ZIP/shebang/SVG/XML/HTML; private S3 keys use random UUIDs; downloads enforce owner/pharmacist RBAC + `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: private, no-store, max-age=0`.                                                                             |
| **Logging & Secret Redaction**                | `src/lib/logger.ts`, `.dockerignore`, `.gitignore`, `.github/workflows/ci.yml`                                                        |                  **PASS**                  | Structured JSON logs mask sensitive keys; `.env*` files are gitignored and excluded by `.dockerignore`; Gitleaks full-history scan passes in CI definition.                                                                                                                                                                                                     |
| **Live `npm audit` Policy**                   | `npm run security:audit-deps` (run with network access against npm registry)                                                          | **PASS (with 3 CLI-only HIGH exceptions)** | `0` critical, `0` moderate, `0` low; `3` high in transitive `effect <= 3.22.0` (`prisma@7.10.1` -> `@prisma/config`), documented and excluded from `runner` runtime stage.                                                                                                                                                                                      |
| **E2E Suite Execution**                       | `npx playwright test` (17 tests across 9 specs on `mediserve_test`, prior to final `saveTestVideo` ENOENT refinement)                 |         **WARNING (`16/17` pass)**         | All previously failing CI specs (`orders-cod.spec.ts`, `portal-auth-and-staff.spec.ts`) and `four-role-rx-and-regression.spec.ts` passed. `homepage.spec.ts:539` failed once (`AeroClear 200 MDI` `"hidden"` accessibility race under full-suite CPU load) and **passed `1/1`** on immediate isolated re-run.                                                   |
| **Remote GitHub Actions CI & Live AWS Smoke** | Current uncommitted local edits + `trivy` re-scan + AWS RDS/IAM/S3 live probes                                                        |              **NOT VERIFIED**              | Changes since the last push remain uncommitted locally; `trivy` and AWS cloud resources were not executed in this read-only session.                                                                                                                                                                                                                            |

---

## 4. Issues and Risks

### `FAIL` Findings (Deployment Blockers)

1. **`F-01` — `PutObjectCommand` Uses `ACL: "private"`, Which Fails on Default AWS S3 Buckets (`src/lib/storage/s3-storage.ts:79`):**  
   `putPrivateObject()` unconditionally sets `ACL: "private"`. Since April 2023, newly created AWS S3 buckets default to **S3 Object Ownership = `BucketOwnerEnforced`** (ACLs disabled). Calling `PutObjectCommand` with `ACL: "private"` against a modern AWS S3 bucket fails with `AccessControlListNotSupported` unless ACLs are removed from application code (bucket `BlockPublicAccess` already guarantees private access) or Terraform explicitly sets `ObjectOwnership = "BucketOwnerPreferred"`.
2. **`F-02` — `/api/health/ready` Silently Skips S3 Check Under AWS IAM Roles (`src/app/api/health/ready/route.ts:68`):**  
   Readiness executes `checkStorageBucketsReady()` only `if (env.S3_ENDPOINT || env.S3_ACCESS_KEY_ID)`. On AWS EC2 using an **IAM Instance Profile** (no static `S3_ACCESS_KEY_ID`) and standard **AWS S3** (no `S3_ENDPOINT`), both variables are undefined—so `/api/health/ready` reports `storage: "skipped"` and returns HTTP `200` even if the EC2 IAM role lacks S3 permissions or the bucket is unreachable.
3. **`F-03` — No Cloud Infrastructure, TLS Termination, or Automated Deployment Pipeline (`infra/terraform/` absent):**  
   No Terraform definitions (VPC, private RDS, private S3, EC2/IAM/OIDC, ECR, CloudWatch, Budgets), no HTTPS/TLS reverse proxy (`Nginx` / `Caddy` or `ALB + ACM`), and no CD deployment workflow exist yet. Default `AUTH_URL` and `NEXT_PUBLIC_APP_URL` values in `compose.prod.yml` and CI still use `http://127.0.0.1:3000`, which keeps `useSecureCookies = false` and HSTS disabled (`src/lib/auth.config.ts:5`, `next.config.ts:5`).
4. **`F-04` — Online Payments & Production Clinical/Operational Integrations Deferred (`BLK-01`, `BLK-06`):**  
   Only `CASH_ON_DELIVERY` is active; Razorpay order/signature/webhook processing is deferred, seeded records are synthetic, and transactional SMS/email alerts for patients/couriers are absent. Live commercial launch requires either explicit COD-only policy sign-off with real catalog/pharmacy operations or completed Razorpay + notification integration.
5. **`F-05` — No Asynchronous Antivirus / Malware Scanning on Prescription Uploads (`BLK-02`):**  
   `src/lib/domain/prescription-file.ts` validates size and binary magic signatures (`VERIFIED_SIGNATURE`), but files are promoted directly to `S3_BUCKET` without ClamAV or AWS GuardDuty Malware Protection for S3 scanning.

### `WARNING` Findings

1. **`W-01` — `scripts/check-npm-audit.mjs` Fails Open When `npm audit` Cannot Reach npm Registry:**  
   Verified directly during sandboxed execution: when `npm audit --json` returns a network error JSON payload (`{ message, error }`) without `vulnerabilities`, `evaluateReport` reads `report.vulnerabilities ?? {}` as `{}` (`0` CVEs) and exits `0` instead of failing closed.
2. **`W-02` — `X-Forwarded-For` Client Spoofing & Non-Distributed Rate Limiting (`src/lib/rate-limit.ts`):**  
   `getClientIp()` trusts the first IP in `x-forwarded-for`. Unless the upstream reverse proxy (`Nginx`/`Caddy`/`ALB`) strips/overwrites client-supplied `X-Forwarded-For`, an attacker can spoof IPs to bypass rate limiting on auth, prescription upload, and delivery OTP routes. Furthermore, the 10,000-bucket in-memory `Map` resets on restart and does not synchronize across multiple replicas.
3. **`W-03` — `S3_FORCE_PATH_STYLE` Defaults to `"true"` & Auto-Bucket Creation Attempt (`src/lib/env.ts:21`, `product-asset-storage.ts:110`):**  
   AWS S3 expects virtual-hosted-style addressing (`S3_FORCE_PATH_STYLE="false"`) when `S3_ENDPOINT` is unset. Additionally, `ensureProductBucket()` attempts `CreateBucketCommand` if `HeadBucketCommand` fails.
4. **`W-04` — RDS PostgreSQL TLS Certificate Verification Not Configured (`src/lib/db.ts`, `Dockerfile`):**  
   `pg.Pool` relies solely on `DATABASE_URL` query parameters. Production RDS connections should enforce TLS (`sslmode=verify-full`) with the AWS RDS global CA bundle accessible in `runner` and `ops` (and `rejectUnauthorized: true`).
5. **`W-05` — `DELIVERY_OTP_SECRET` Optional Fallback (`src/lib/env.ts:12`, `src/lib/domain/delivery-otp.ts:9`):**  
   In production, `deriveServerOtpKey()` falls back to `AUTH_SECRET` if `DELIVERY_OTP_SECRET` is omitted. Sharing one secret means rotating `AUTH_SECRET` breaks decryption of active customer OTPs.
6. **`W-06` — `PRESCRIPTION_MAX_BYTES` Config Drift (`10 MB` vs `5 MB` Policy):**  
   `AGENTS.md` Section 2.3 mandates `<= 5 MB` for prescription uploads, while `src/lib/env.ts`, `.env.example`, and `.env.docker.example` default `PRESCRIPTION_MAX_BYTES` to `10485760` (`10 MB`, allowing up to `25 MB`).
7. **`W-07` — CI Does Not Build or Scan the `ops` Docker Target (`.github/workflows/ci.yml`):**  
   `docker-build-and-scan` builds and Trivy-scans only `target: runner`. Although `target: ops` (`migrate`, `reservation-worker`) has no exposed ports, it still contains Node/Debian packages and `prisma`/`effect` and should be built/scanned too before pushing to ECR.
8. **`W-08` — `AUTH_TRUST_HOST` / `trustHost: true` (`src/lib/auth.config.ts:21`, `src/proxy.ts:43`):**  
   `trustHost: true` and `proxy.ts` rely on `x-forwarded-host` / `host`; production reverse proxy configuration must strictly validate canonical server `Host` headers.
9. **`W-09` — App Router CSP Retains `script-src 'self' 'unsafe-inline'` (`next.config.ts:17`):**  
   `object-src 'none'`, `frame-ancestors 'none'`, and `'unsafe-eval'` removal are cleanly enforced, but Next.js 16 RSC hydration uses `'unsafe-inline'` until dynamic nonces are added.
10. **`W-10` — In-Process Category & Sync Debounce Cache (`src/lib/cache.ts`) & Local SwiftShader Playwright Timing (`homepage.spec.ts:539`):**  
    Per-process caches work cleanly on a single EC2 instance (`runDebouncedSingleFlight` fixes cold-DB concurrent reads), but horizontal scaling requires Redis/Valkey. Locally under heavy CPU load, `homepage.spec.ts:539` showed one `/wishlist` visibility timing flake that passed cleanly on retry.

---

## 5. Critical Issues That Block Deployment

The following five blockers **must be resolved** before running live AWS production traffic:

1. **S3 `ACL: "private"` Compatibility (`F-01`):** Calling `PutObjectCommand` with `ACL: "private"` fails on modern AWS S3 buckets (`BucketOwnerEnforced`). Remove `ACL: "private"` (or configure Terraform S3 `ObjectOwnership` accordingly; removing `ACL: "private"` and relying on S3 `BlockPublicAccess` is AWS best practice).
2. **Readiness Probe Blind Spot Under AWS IAM Roles (`F-02`):** `/api/health/ready` currently skips `checkStorageBucketsReady()` when `S3_ENDPOINT` and `S3_ACCESS_KEY_ID` are unset (exact configuration when using AWS S3 + EC2 IAM Instance Profile). Always run `checkStorageBucketsReady()` whenever `NEXT_PUBLIC_APP_MODE === "full-stack"`.
3. **Missing Cloud IaC, Private RDS/S3 Networking, HTTPS/TLS & ECR CD Pipeline (`F-03`):** Without VPC isolation, HTTPS (`AUTH_URL=https://...`, `NEXT_PUBLIC_APP_URL=https://...`), ECR image delivery, and automated pre-deploy `prisma migrate deploy` + health-checked swap, the app cannot be safely exposed publicly.
4. **Malware Scanning Gap on Clinical Document Uploads (`F-05`):** Prescription files need asynchronous malware scanning (GuardDuty Malware Protection for S3 or quarantine prefix + ClamAV worker) before clinical review in live healthcare operations.
5. **Payment Mode & Synthetic Data Cutover (`F-04`):** Confirm COD-only launch policy (or implement Razorpay test/live HMAC + webhook pipeline) and ensure production database initialization uses non-synthetic admin/pharmacist provisioning rather than demo seed accounts.

---

## 6. Recommended Fixes in Priority Order

| Priority | Action                                                                                                                                                                                                                                                                                                                                                       | Target Component                                                          |
| :------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
|  **P0**  | Remove `ACL: "private"` from `PutObjectCommand` in `s3-storage.ts` (rely on S3 `BlockPublicAccess`), and ensure `/api/health/ready` probes `checkStorageBucketsReady()` whenever `NEXT_PUBLIC_APP_MODE === "full-stack"` even without `S3_ENDPOINT` or static `S3_ACCESS_KEY_ID`.                                                                            | `src/lib/storage/s3-storage.ts`, `src/app/api/health/ready/route.ts`      |
|  **P0**  | Implement `infra/terraform/` for VPC, private RDS PostgreSQL 16, private encrypted S3 buckets (`BlockPublicAccess = true`), S3 Gateway Endpoint, ECR, IAM Instance Profile + GitHub Actions OIDC role, CloudWatch Logs (`14`-day retention), and AWS Budgets.                                                                                                | Future Terraform milestone                                                |
|  **P0**  | Put Caddy or Nginx (automatic Let's Encrypt TLS) or ALB + ACM in front of `web:3000`, enforce canonical `Host`, overwrite `X-Forwarded-For` (`$remote_addr`), and set `AUTH_URL=https://<domain>`, `NEXT_PUBLIC_APP_URL=https://<domain>`, `S3_FORCE_PATH_STYLE=false`, and dedicated `>= 32`-char `DELIVERY_OTP_SECRET`.                                    | Reverse proxy + AWS SSM/Secrets Manager                                   |
|  **P1**  | Enforce RDS TLS (`sslmode=verify-full` with AWS RDS CA bundle in Docker `runner`/`ops` images) and fail closed in `scripts/check-npm-audit.mjs` when `report.error` is returned or `metadata.vulnerabilities` is absent.                                                                                                                                     | `Dockerfile`, `src/lib/db.ts`, `scripts/check-npm-audit.mjs`              |
|  **P1**  | Align `PRESCRIPTION_MAX_BYTES` default to `5242880` (`5 MB`) per `AGENTS.md`, and add `target: ops` build + Trivy scan in `.github/workflows/ci.yml` alongside multi-arch Buildx (`linux/amd64`, `linux/arm64`) for ECR.                                                                                                                                     | `src/lib/env.ts`, `.env*`, `.github/workflows/ci.yml`                     |
|  **P1**  | Add asynchronous prescription malware scanning (AWS GuardDuty Malware Protection for S3 or quarantine prefix + ClamAV) before pharmacist viewing.                                                                                                                                                                                                            | Storage / Pharmacist workflow                                             |
|  **P2**  | Back `rate-limit.ts` and `cache.ts` with Redis/Valkey prior to multi-instance/ASG horizontal scaling; swap always-on `reservation-worker` for an EventBridge/cron-triggered `checkout:expire` task if lowering EC2 memory overhead further; investigate `homepage.spec.ts` `/wishlist` accessibility transition timing or enable `retries: 2` (matching CI). | `src/lib/rate-limit.ts`, `src/lib/cache.ts`, `tests/e2e/homepage.spec.ts` |

---

## 7. Proposed AWS Architecture

Designed for **small initial scale, low fixed budget, strict private data isolation, and single-instance controlled replacement** (`ap-south-1` Mumbai, aligned with `AGENTS.md`):

```mermaid
flowchart TB
  User["Users (HTTPS :443)"] -->|TLS + Strict Host / X-Forwarded-For| EC2["Public Subnet: EC2 t4g.small (ARM64)\nCaddy/Nginx TLS + mediserve-web + reservation-worker"]
  GHA["GitHub Actions OIDC"] -->|AssumeRoleWithWebIdentity| ECR["Amazon ECR (runner & ops images)"]
  GHA -->|AWS SSM RunCommand| EC2
  EC2 -->|Pull Images| ECR
  EC2 -->|Private VPC Traffic :5432 + sslmode=verify-full| RDS["Private Subnets: RDS PostgreSQL 16 (db.t4g.micro)\npublicly_accessible = false"]
  EC2 -->|IAM Instance Profile via Free S3 Gateway Endpoint| S3["Private S3 Buckets (AES-256 / BlockPublicAccess)"]
  EC2 -->|Container Logs 14d Retention| CW["CloudWatch Logs + Billing Alarm"]
  EC2 -->|Read Secrets| SSM["SSM Parameter Store / Secrets Manager"]
```

### Key Architectural Choices (Small-Scale / Budget-First)

- **VPC & Subnets:** 1 VPC (`10.0.0.0/16`) across 2 AZs (`ap-south-1a`, `ap-south-1b`), **2 public subnets** (for single EC2 host with Elastic IP, keeping zero NAT Gateway cost) and **2 private isolated subnets** (RDS DB Subnet Group, `publicly_accessible = false`), plus a **free S3 Gateway VPC Endpoint** attached to route tables so S3 traffic stays on the AWS backbone with zero NAT data-processing fees.
- **Compute (`t4g.small` ARM64, 2 vCPU, 2 GiB RAM):** Existing `compose.prod.yml` memory footprint is `web (512m)` + `reservation-worker (256m)` (`~300–550 MiB` measured active RSS, `~1.0 GB` peak including reverse proxy), making `2 GiB` (`t4g.small`) safe while `1 GiB` (`t3.micro`/`t4g.micro`) risks OOM during Next.js image optimization or migrations. `Dockerfile` already pins a multi-arch `linux/amd64` + `linux/arm64` base image.
- **Ingress & TLS:** Terminate TLS directly on EC2 with **Caddy** (automatic Let's Encrypt HTTPS) or **Nginx + Certbot**, avoiding a `$16.43+/mo` ALB at launch while keeping Next.js `web` bound strictly to `127.0.0.1:3000`. Note: Caddy/Nginx requires a custom domain (`Route 53` hosted zone + domain registration, or external DNS). Without a custom domain, HTTPS browsers/HSTS/ACME cannot issue trusted certificates cleanly—either configure a low-cost domain or place CloudFront / ALB+ACM once a domain is owned.
- **Database (`RDS PostgreSQL 16`, Single-AZ `db.t4g.micro`):** Private subnets (`SG` allows `5432` **only** from EC2 Security Group), encrypted `gp3` storage (`20 GB`), `7`-day automated backups (PITR), deletion protection enabled for production.
- **Private Storage (`Amazon S3`):** Separate encrypted buckets (`mediserve-prescriptions-prod`, `mediserve-product-assets-prod`) with `BlockPublicAccess = true` on all 4 flags, SSE-S3 or KMS, versioning enabled on prescriptions, accessed strictly via EC2 IAM Instance Profile (`s3:GetObject`, `s3:PutObject`, `s3:DeleteObject`, `s3:ListBucket` scoped strictly to those two ARNs).
- **Security Groups & IAM:**
  - `EC2 SG`: Inbound `80/tcp` & `443/tcp` (`0.0.0.0/0`); **zero public `22/tcp` SSH** (use AWS Systems Manager Session Manager instead).
  - `RDS SG`: Inbound `5432/tcp` strictly from `EC2 SG` ID only.
  - `GitHub Actions OIDC IAM Role`: Least-privilege trust restricted to repository/branch (`repo:<owner>/<repo>:ref:refs/heads/main`), scoped to ECR push + SSM `SendCommand` to tagged EC2 instance (`Project=MediServe`).
- **Observability & Governance:** CloudWatch Log Group with `retention_in_days = 14`, EC2 CloudWatch Agent or Docker `awslogs` driver, AWS Budgets monthly threshold alerts (`50%`, `80%`, `100%`), mandatory resource tags (`Project=MediServe`, `Environment=prod`, `ManagedBy=Terraform`, `Owner`).
- **Deployment & Rollback Model:** GitHub Actions OIDC builds/scans `runner` & `ops`, pushes commit-SHA tags to ECR, invokes SSM on the single EC2 host to run `ops` `prisma migrate deploy` (after automated pre-deploy RDS snapshot), swaps `web` & `reservation-worker` via Compose, verifies `/api/health/ready`, and automatically rolls back to the previous image tag on healthcheck failure (**single-instance replacement with brief downtime**, not zero-downtime HA).

---

## 8. Estimated Monthly AWS Costs (`ap-south-1` Mumbai)

Exchange rate reference observed December 2026: **~₹92.4 / USD** (`~₹92.35–₹92.40`).

### Verified Unit Prices vs. Estimated Monthly Totals (`ap-south-1` On-Demand)

| Resource                                 | Verified Unit Rate (`ap-south-1`)             | MVA Monthly Estimate                              | Recommended Prod Estimate                     | Verification Basis                                 |
| ---------------------------------------- | --------------------------------------------- | ------------------------------------------------- | --------------------------------------------- | -------------------------------------------------- |
| **EC2 `t4g.small` (ARM64, 2 GiB)**       | `~$0.0168–$0.017 / hr`                        | `~$12.40` (`~₹1,146`)                             | `~$12.40–$24.80` (`1–2` or `t4g.medium` est.) | **Verified** hourly range (`730 hrs`)              |
| **EBS `gp3` Root (`20 GB`)**             | `~$0.088 / GB-mo`                             | `~$1.76` (`~₹163`)                                | `~$2.64` (`30 GB` est.)                       | **Verified** unit baseline                         |
| **Elastic IP / Public IPv4 (`1 IP`)**    | `$0.005 / hr` (`$3.65 / mo`)                  | `~$3.65` (`~₹337`)                                | `~$3.65` (`~₹337`, ALB IPv4 extra est.)       | **Verified** AWS public IPv4 rate                  |
| **RDS PostgreSQL `db.t4g.micro`**        | `~$0.021 / hr` Single-AZ                      | `~$15.33` (`~₹1,416`)                             | `~$30.66+` Multi-AZ (est. `2x` Single-AZ)     | **Verified** Single-AZ hourly; Multi-AZ estimated  |
| **RDS `gp3` Storage (`20 GB`)**          | `$0.131 / GB-mo` Single-AZ; `$0.262` Multi-AZ | `~$2.62` (`~₹242`)                                | `~$5.24–$10.48` Multi-AZ (`20–40 GB`)         | **Verified** `gp3` per-GB rates                    |
| **S3 Standard (`5–20 GB` + API reqs)**   | `$0.025 / GB-mo` (storage)                    | `~$0.15–$0.50` (`~₹14–₹46`)                       | `~$0.50–$2.00` (`~₹46–₹185`)                  | **Verified** storage rate; request costs estimated |
| **ALB (`24/7`, Recommended Prod only)**  | `$0.0225 / hr` + `$0.008 / LCU-hr`            | `₹0` (Caddy on EC2)                               | `~$18.00–$22.00` (`~₹1,663–₹2,033`)           | **Verified** base hourly (`$16.43`); LCU estimated |
| **NAT Gateway (only if Private EC2)**    | `$0.045 / hr` + `$0.045 / GB`                 | `₹0` (avoided)                                    | `₹0` (use VPC endpoints/SSM, else `~$33+`)    | **Verified** hourly + per-GB rates                 |
| **ECR / CloudWatch Logs (`14d`) / SSM**  | Variable per-GB/log ingestion                 | `~$0.50–$3.00` (`~₹46–₹277`)                      | `~$2.00–$8.00` (`~₹185–₹739`)                 | **Estimated** (low initial traffic)                |
| **Estimated Monthly Subtotal (Pre-GST)** | —                                             | **`~$36.40–$39.30 / mo` (`~₹3,365–₹3,630 / mo`)** | **`~$75–$104 / mo` (`~₹6,930–₹9,610 / mo`)**  | Sum of above (`~₹92.4/USD`)                        |
| **With 18% Indian GST (Estimated)**      | —                                             | **`~₹3,970–₹4,285 / mo`**                         | **`~₹8,180–₹11,340 / mo`**                    | Estimate for India-billed AWS account              |

_(Additional domain cost if not already owned: ~₹800–₹1,200/year for `.com`/`.in` registrar + optional Route 53 hosted zone ~$0.50/mo ≈ ~₹46/mo.)_

### Architecture Comparison & Cost Controls

- **Minimum Viable Architecture (MVA, `~₹3,400–₹4,300/mo` incl. GST):** Single `t4g.small` in a public subnet running Caddy + `web` + `reservation-worker` + Single-AZ `db.t4g.micro` in private subnets + private S3 via free S3 Gateway Endpoint + Standard SSM Parameter Store (free) instead of Secrets Manager (`$0.40/secret/mo`) + CloudWatch `14`-day log retention.
- **Recommended Production Architecture (`~₹8,200–₹11,300/mo` incl. GST):** Adds Multi-AZ RDS (`db.t4g.micro`/`small`), Application Load Balancer + ACM TLS (or multi-node ASG backed by ElastiCache Valkey/Redis for shared rate limits/cache), automated ECR lifecycle cleanup policies (keep last `10` images), and GuardDuty S3 Malware Protection.
- **Free-Tier Caveats:** Legacy AWS 12-month Free Tier covers `750 hrs/mo` of `t2.micro`/`t3.micro` (not `t4g.small`, unless eligible under specific AWS Graviton trial credits/newer credit-based Free Tier accounts post-July 2025) and `db.t3.micro` (not Multi-AZ). **Do not rely on `1 GiB` RAM `t3.micro` for production `web` + `worker` + proxy without swap.**
- **Unexpected Charge Risks:** Leaving NAT Gateways provisioned (`~$32.85/mo` even idle), forgetting unattached Elastic IPs (`$3.65/mo` each), unbounded CloudWatch log retention or verbose `LOG_LEVEL=debug` ingestion, unlimited ECR image tags without lifecycle rules, RDS Multi-AZ / excessive automated snapshot retention beyond free tier, and high outbound data transfer (`~$0.109/GB` egress beyond free allotment) if large uncached files/videos are served repeatedly.

---

## 9. Production Deployment Checklist

- [ ] Fix `F-01`: Remove `ACL: "private"` from `PutObjectCommand` in `src/lib/storage/s3-storage.ts` and verify S3 upload/read under AWS `BucketOwnerEnforced`.
- [ ] Fix `F-02`: Update `/api/health/ready` to run `checkStorageBucketsReady()` in `full-stack` mode even without static `S3_ACCESS_KEY_ID` or `S3_ENDPOINT`.
- [ ] Fix `W-01`, `W-04`, `W-06`: Fail closed in `scripts/check-npm-audit.mjs` on network errors, mount/verify AWS RDS CA bundle for `sslmode=verify-full`, and align `PRESCRIPTION_MAX_BYTES=5242880`.
- [ ] Provision AWS infrastructure via reviewed Terraform (`terraform fmt -check`, `terraform validate`, `terraform plan`): VPC, private RDS 16, encrypted private S3 buckets, S3 Gateway Endpoint, ECR (`runner` & `ops`), EC2 `t4g.small` IAM Role, GitHub OIDC Role, CloudWatch Logs (`14`-day retention), AWS Budgets alert.
- [ ] Configure TLS reverse proxy (`https://<domain>`) enforcing canonical `Host` and overwriting `X-Forwarded-For` (`$remote_addr`).
- [ ] Inject production secrets in SSM Parameter Store (`DATABASE_URL`, distinct `>= 32`-char `AUTH_SECRET` & `DELIVERY_OTP_SECRET`, `AUTH_URL=https://...`, `NEXT_PUBLIC_APP_URL=https://...`, `S3_FORCE_PATH_STYLE=false`, `NEXT_PUBLIC_APP_MODE=full-stack`).
- [ ] Run initial `ops` `prisma migrate deploy` and create production `ADMIN` / `PHARMACIST` / `DELIVERY_PARTNER` users via create-only CLI scripts (no demo seeds).
- [ ] Wire prescription upload malware scanning (GuardDuty S3 Malware Protection or ClamAV) and finalize COD-only policy or Razorpay live integration (`F-04`, `F-05`).
- [ ] Verify `/api/health/live`, `/api/health/ready`, HTTPS security headers (`HSTS`, `CSP`, `Secure` `__Secure-authjs.session-token` cookie), private S3 prescription streaming, and RDS backup/restore drill.

---

## 10. Final Readiness Verdict

**Verdict: `CONDITIONAL NO-GO` for live AWS production deployment until `P0` blockers (`F-01` through `F-05`) are resolved.**

- **Application & Security Engineering:** **Strong (`PASS`)** for single-node containerized staging / academic demonstration after committing and pushing the verified CI fixes.
- **AWS Live Deployment Gate:** **Blocked (`FAIL`)** on the 5 identified blockers—most immediately the two AWS-specific code issues discovered in this audit (`ACL: "private"` on S3 `PutObjectCommand` and `/api/health/ready` skipping S3 checks under IAM Instance Profiles) alongside missing Terraform IaC, HTTPS/TLS ingress, malware scanning, and real payment/catalog cutover.

---

## Appendix A — Files & Verification Scope Inspected

- **Application & Config Files Read:**
  - [package.json](file:///home/rgukt/Music/medserve/package.json), [next.config.ts](file:///home/rgukt/Music/medserve/next.config.ts), [prisma.config.ts](file:///home/rgukt/Music/medserve/prisma.config.ts), [prisma/schema.prisma](file:///home/rgukt/Music/medserve/prisma/schema.prisma) (lines 1–140), plus constraint/trigger search across `prisma/migrations/`
  - [.env.example](file:///home/rgukt/Music/medserve/.env.example), [.env.docker.example](file:///home/rgukt/Music/medserve/.env.docker.example) _(actual `.env` intentionally NOT read)_
  - [Dockerfile](file:///home/rgukt/Music/medserve/Dockerfile), [.dockerignore](file:///home/rgukt/Music/medserve/.dockerignore), [.gitignore](file:///home/rgukt/Music/medserve/.gitignore), [compose.yml](file:///home/rgukt/Music/medserve/compose.yml), [compose.prod.yml](file:///home/rgukt/Music/medserve/compose.prod.yml), [.github/workflows/ci.yml](file:///home/rgukt/Music/medserve/.github/workflows/ci.yml)
  - [src/lib/env.ts](file:///home/rgukt/Music/medserve/src/lib/env.ts), [src/lib/db.ts](file:///home/rgukt/Music/medserve/src/lib/db.ts), [src/lib/auth.config.ts](file:///home/rgukt/Music/medserve/src/lib/auth.config.ts), [src/lib/auth.ts](file:///home/rgukt/Music/medserve/src/lib/auth.ts), [src/lib/rbac.ts](file:///home/rgukt/Music/medserve/src/lib/rbac.ts), [src/lib/rate-limit.ts](file:///home/rgukt/Music/medserve/src/lib/rate-limit.ts), [src/lib/logger.ts](file:///home/rgukt/Music/medserve/src/lib/logger.ts), [src/lib/audit.ts](file:///home/rgukt/Music/medserve/src/lib/audit.ts), [src/lib/cache.ts](file:///home/rgukt/Music/medserve/src/lib/cache.ts), [src/proxy.ts](file:///home/rgukt/Music/medserve/src/proxy.ts)
  - [src/lib/storage/s3-storage.ts](file:///home/rgukt/Music/medserve/src/lib/storage/s3-storage.ts), [src/lib/storage/product-asset-storage.ts](file:///home/rgukt/Music/medserve/src/lib/storage/product-asset-storage.ts), [src/lib/domain/prescription-file.ts](file:///home/rgukt/Music/medserve/src/lib/domain/prescription-file.ts), [src/lib/domain/delivery-otp.ts](file:///home/rgukt/Music/medserve/src/lib/domain/delivery-otp.ts)
  - [src/app/api/health/route.ts](file:///home/rgukt/Music/medserve/src/app/api/health/route.ts), [src/app/api/health/live/route.ts](file:///home/rgukt/Music/medserve/src/app/api/health/live/route.ts), [src/app/api/health/ready/route.ts](file:///home/rgukt/Music/medserve/src/app/api/health/ready/route.ts), [src/app/api/auth/register/route.ts](file:///home/rgukt/Music/medserve/src/app/api/auth/register/route.ts), [src/app/api/prescriptions/route.ts](file:///home/rgukt/Music/medserve/src/app/api/prescriptions/route.ts), [src/app/api/prescriptions/[id]/file/route.ts](file:///home/rgukt/Music/medserve/src/app/api/prescriptions/[id]/file/route.ts), [src/app/api/product-assets/[...key]/route.ts](file:///home/rgukt/Music/medserve/src/app/api/product-assets/[...key]/route.ts)
  - [src/services/checkout.server.ts](file:///home/rgukt/Music/medserve/src/services/checkout.server.ts) (lines 1–80), [src/services/order.server.ts](file:///home/rgukt/Music/medserve/src/services/order.server.ts) (lines 1–80)
  - [scripts/reservation-worker.ts](file:///home/rgukt/Music/medserve/scripts/reservation-worker.ts), [scripts/check-npm-audit.mjs](file:///home/rgukt/Music/medserve/scripts/check-npm-audit.mjs)
  - [docs/KNOWN_ISSUES.md](file:///home/rgukt/Music/medserve/docs/KNOWN_ISSUES.md), [docs/DEPLOYMENT_RUNBOOK.md](file:///home/rgukt/Music/medserve/docs/DEPLOYMENT_RUNBOOK.md), [docs/CONTAINER_SECURITY.md](file:///home/rgukt/Music/medserve/docs/CONTAINER_SECURITY.md), [docs/CONTAINER_ARCHITECTURE.md](file:///home/rgukt/Music/medserve/docs/CONTAINER_ARCHITECTURE.md), [docs/CI_CD_ARCHITECTURE.md](file:///home/rgukt/Music/medserve/docs/CI_CD_ARCHITECTURE.md), [docs/SECURITY_AUDIT.md](file:///home/rgukt/Music/medserve/docs/SECURITY_AUDIT.md), [docs/PERFORMANCE_REPORT.md](file:///home/rgukt/Music/medserve/docs/PERFORMANCE_REPORT.md)
- **Checks Executed Directly vs. Could Not Be Verified:**
  - **Executed:** Live `npm run security:audit-deps` (networked + offline sandbox check revealing the `check-npm-audit.mjs` fail-open bug), `docker compose config --quiet` on both Compose files, repo-wide SQL/CSRF/rate-limit grep verification, Prettier/ESLint/TypeScript/Vitest unit runs (`51/51`), integration suite (`40/40` twice), production `next build`, and Playwright E2E suite (`16/17` full + `1/1` isolated re-run prior to final `artifacts.ts` ENOENT guard refinement).
  - **Not Verified:** Remote GitHub Actions pass on latest uncommitted local changes; fresh local Trivy image scan (`docs/CONTAINER_SECURITY.md` figures are from prior scan); live boot of `compose.prod.yml` after latest changes; live AWS RDS SSL, IAM Instance Profile S3 access, and backup/restore drills.
