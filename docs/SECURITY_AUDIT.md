# MediServe — Application Security Audit & Remediation Report

**Audit Date:** 2026-12-12  
**Scope:** MediServe Full-Stack Medicine Delivery Platform (Next.js 16.5.1 App Router, Auth.js v5, PostgreSQL 16 + Prisma 7.10.1, MinIO private S3 object storage, Cash on Delivery & Doorstep OTP workflows)  
**Reference Standard:** OWASP Top 10 (2021/2025 candidates) & OWASP ASVS Level 2 controls for healthcare e-commerce prototypes.  
**Operational Mode:** Academic synthetic data only (`CASH_ON_DELIVERY` enabled; Razorpay/online payments and AWS infrastructure provisioning deferred).

---

## 1. Executive Summary

Following completion of the four-role marketplace (`CUSTOMER`, `PHARMACIST`, `ADMIN`, `DELIVERY_PARTNER`) and the Patient/Employee Portal separation (`fda441c`), a comprehensive source-code, dependency, configuration, and browser security audit was performed.

All identified application-level security gaps have been remediated and verified with dedicated automated tests (`tests/integration/security-hardening.test.ts`, `tests/integration/portal-and-provisioning.test.ts`, and `tests/e2e/portal-auth-and-staff.spec.ts`). Unresolved framework-CLI transitive dependency advisories (`effect <=3.22.0` under `@prisma/config`) and production infrastructure prerequisites (Redis rate limiting, malware scanning, TLS/HTTPS, online payment HMAC webhooks) are transparently documented as non-suppressed risks and production blockers.

**Production Readiness Verdict:** **NOT PRODUCTION-READY** for live patient PHI or real money without clearing `BLK-01` through `BLK-06` in [`docs/KNOWN_ISSUES.md`](./KNOWN_ISSUES.md). Approved for academic demonstration and upcoming performance/containerization milestones.

---

## 2. Dependency Vulnerability Audit (`npm audit`)

### Before & After Remediation Comparison

| Check                              | Before Patch Updates         | After Compatible Patch Updates | Critical | High | Moderate | Low |
| ---------------------------------- | ---------------------------- | ------------------------------ | -------- | ---- | -------- | --- |
| `npm audit` (all deps)             | `3 high` (`effect <=3.22.0`) | `3 high` (`effect <=3.22.0`)   | `0`      | `3`  | `0`      | `0` |
| `npm audit --omit=dev` (prod tree) | `3 high` (`effect <=3.22.0`) | `3 high` (`effect <=3.22.0`)   | `0`      | `3`  | `0`      | `0` |

### Compatible Updates Applied

Applied safely without major breaking upgrades or `npm audit fix --force`:

- Updated `@aws-sdk/client-s3` (`3.1188.0` -> `3.1189.0`)
- Updated `motion` (`15.0.1` -> `15.0.2`)
- Updated `@radix-ui/react-accordion`, `@radix-ui/react-dialog`, `@radix-ui/react-slot` (patch releases)
- Updated `@types/node` (`26.6.11` -> `26.6.12`)

### Unresolved Transitive Advisory Details

- **Package & Version:** `effect@3.20.0` (`effect <=3.22.0`)
- **Advisory:** `GHSA-7589-6fvf-x4pw` — ReDoS in `Schema.TemplateLiteral` compiled regex (**High**)
- **Dependency Path (`npm explain effect`):** `prisma@7.10.1` (devDependency; also traversed as `peerOptional` from `@prisma/client@7.10.1`) -> `@prisma/config@7.10.1` -> `effect@3.20.0`
- **Exposure Assessment:** Minimal/CLI-only runtime exposure. `@prisma/config` and `effect` execute strictly during local/CI Prisma CLI invocations (`prisma.config.ts` during `migrate`, `validate`, `generate`), not inside Next.js API routes, Server Actions, or client browser bundles.
- **Remediation Constraint:** `npm audit fix --force` proposes downgrading `prisma` to `6.12.0` (breaking change incompatible with `@prisma/adapter-pg@7.10.1`), and `prisma` latest stable is `7.10.1` (`8.0.0-rc.43` is an unstable release candidate). Kept on `prisma@7.10.1` cleanly without hiding the warning.

---

## 3. Identified Findings & Implemented Remediations

| ID       | Severity | Affected Component                                                                                                          | Vulnerability / Risk                                                                                                                                                                  | Implemented Remediation                                                                                                                                                                                                                   | Regression Verification                                                                            |
| -------- | -------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `SEC-01` | High     | `scripts/provision-admin.ts`, `scripts/provision-pharmacist.ts`, `scripts/provision-delivery-partner.ts` (`< fda441c`)      | Provisioning CLI scripts used `prisma.user.upsert`, risking silent role promotion or password overwrite of an existing customer/staff account sharing the email.                      | Replaced with atomic create-only `provisionStaffMemberCreateOnly` inside `prisma.$transaction` (`scripts/lib/provision-user.ts`) rejecting duplicate emails and logging rejected attempts.                                                | `tests/integration/portal-and-provisioning.test.ts`                                                |
| `SEC-02` | High     | `src/lib/domain/delivery-otp.ts`, `src/lib/env.ts`                                                                          | `deriveServerOtpKey()` fell back to a hardcoded string (`mediserve-dev-only-ephemeral-fallback-key`) even if run with `NODE_ENV=production`; `AUTH_SECRET` min length was 16 in prod. | Production (`NODE_ENV === "production"`) strictly requires dedicated `DELIVERY_OTP_SECRET` (>= 32 CSPRNG chars, separate from `AUTH_SECRET`); `parseEnv` enforces `AUTH_SECRET >= 32` and `DELIVERY_OTP_SECRET >= 32` in prod full-stack. | `tests/integration/security-hardening.test.ts`                                                     |
| `SEC-03` | Medium   | `src/app/api/auth/register/route.ts`                                                                                        | Used raw `request.json()` without `assertSameOriginRequest` CSRF origin check or payload size bound.                                                                                  | Enforced `assertSameOriginRequest(request)` and `readBoundedJson(request, 16 * 1024)` (`413 PAYLOAD_TOO_LARGE` above 16 KB).                                                                                                              | `tests/integration/security-hardening.test.ts`, `tests/integration/role-permission-matrix.test.ts` |
| `SEC-04` | Medium   | `src/lib/api-response.ts` (`parseJsonBody`)                                                                                 | Lacked an explicit byte cap on JSON bodies, allowing large chunked/transfer-encoded JSON payloads to buffer unnecessarily.                                                            | Added `readBoundedJson` (`64 KB` default cap) checking both declared `Content-Length` and actual UTF-8 byte length before `JSON.parse`.                                                                                                   | `tests/integration/security-hardening.test.ts`                                                     |
| `SEC-05` | Medium   | `next.config.ts`                                                                                                            | App routes lacked a `Content-Security-Policy` header and HTTPS `Strict-Transport-Security` header configuration.                                                                      | Added `Content-Security-Policy` (`default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, no `'unsafe-eval'`, Three.js/blob compatible) + conditional production-HTTPS `HSTS`.                                                | `tests/e2e/portal-auth-and-staff.spec.ts`, `tests/e2e/homepage.spec.ts`                            |
| `SEC-06` | Medium   | `src/app/login/page.tsx` (`resolveSafeCallbackUrl`)                                                                         | Simple `startsWith("//")` callback check could miss backslash (`/\evil.com`) or control-character variants in redirect normalization.                                                 | Extracted `sanitizeCallbackUrl()` in `src/lib/auth-portal.ts` rejecting backslashes, control characters, protocol-relative URLs, and verifying `new URL(..., "http://mediserve.local").origin`.                                           | `tests/integration/security-hardening.test.ts`                                                     |
| `SEC-07` | Medium   | `src/app/api/admin/{deliveries,inventory,orders/*/intervene,settings}`, `delivery/wallet/handover`, `pharmacist/*/decision` | Sensitive administrative, dispatch, inventory adjustment, and handover/decision mutation endpoints lacked per-actor rate limiting.                                                    | Added `enforceRateLimit()` helper in `src/lib/rate-limit.ts` with `MAX_RATE_LIMIT_BUCKETS = 10_000` stale-bucket pruning and applied per-actor rate limits across all 8 routes.                                                           | `tests/integration/security-hardening.test.ts`                                                     |
| `SEC-08` | Low      | `src/lib/auth.config.ts`                                                                                                    | Relied on Auth.js implicit cookie defaults instead of explicitly pinning cookie attributes and sliding refresh `updateAge`.                                                           | Explicitly configured `sessionToken.options` (`httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `secure: useSecureCookies`) and `session.updateAge: 3600`.                                                                                | Verified via Playwright HTTP login, refresh persistence, and logout flows                          |
| `SEC-09` | Low      | `compose.yml`, `.github/workflows/ci.yml`                                                                                   | Compose containers lacked explicit `no-new-privileges:true`; CI masked production audit exit status unconditionally via `                                                             |                                                                                                                                                                                                                                           | true`.                                                                                             | Added `security_opt: ["no-new-privileges:true"]` to `postgres` and `minio`; CI now runs tracked-secret grep checks and enforces non-zero failure on `critical` prod CVEs while logging all advisories. | `docker compose config --quiet` passed; workflow syntax verified |

---

## 4. Static, Injection, RBAC, Storage & Financial Security Verification

- **Raw SQL & Injection Safety:** Repository-wide grep confirmed zero `$queryRawUnsafe` or `$executeRawUnsafe` calls across `src/`, `scripts/`, and `prisma/`. All database raw queries (`FOR UPDATE` row locks, FEFO allocations, atomic reservation claims) use Prisma tagged templates (`tx.$queryRaw\`...\``) or parameterized `Prisma.sql`.
- **XSS & Unsafe HTML Sinks:** Zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, or runtime `child_process` inside `src/`.
- **Workspace & Portal Enforcement:** Selected portal/workspace (`patient | admin | pharmacist | delivery`) is validated server-side against trusted PostgreSQL `User.role` only after verifying `bcrypt` password correctness (preventing unauthenticated role enumeration) and `User.isActive`. Denied cross-workspace attempts append `LOGIN_WORKSPACE_DENIED` to `AuditLog` without minting a session cookie.
- **Role-Based Access Control & Ownership:** All 53 mutating API routes enforce `assertSameOriginRequest(req)`, server session lookup (`getOptionalActor()` querying live `User.isActive` in PostgreSQL), and role/ownership assertions. Prescription files stream strictly via `/api/prescriptions/[id]/file` (owning `CUSTOMER` or `PHARMACIST` only; `ADMIN` and `DELIVERY_PARTNER` blocked with `403`).
- **Path Traversal Prevention:** `/api/product-assets/[...key]` enforces strict regex `^products\/[a-z0-9-]+\/[a-f0-9-]+\.(webp|png|jpg)$`, returning `404` for `..` traversal segments (`security-hardening.test.ts`).
- **OTP & COD Financial Integrity:** 6-digit OTPs are generated via `crypto.randomInt`, stored via domain-separated HMAC-SHA256 digests (`hashDeliveryOtp`), encrypted separately with AES-256-GCM solely for owning-customer retrieval, bound to `(orderId, customerId, partnerId)`, limited to 5 wrong attempts (15-min lockout), single-use consumed atomically during delivery completion, and strictly matched against server-authoritative `Payment.amountPaise`.

---

## 5. Remaining Risks & Next Milestones

1. **In-Memory Rate Limiting (`BLK-03`):** Single-process `Map` with 10,000-bucket pruning resets on restart; must be migrated to Redis / Upstash before multi-instance production deployment.
2. **Asynchronous Malware Scanning (`BLK-02`):** Magic-byte inspection + private S3 storage + sandboxed streaming CSP (`default-src 'none'; sandbox`) are active; quarantine bucket + ClamAV/GuardDuty scanning must be wired during AWS infrastructure setup.
3. **Inline Script CSP Tradeoff:** App pages allow `'unsafe-inline'` in `script-src` so Next.js 16 RSC hydration executes without per-request dynamic nonces while maintaining `object-src 'none'`, `frame-ancestors 'none'`, and omitting `'unsafe-eval'`. Strict nonce-based CSP can be introduced if compliance mandates zero `'unsafe-inline'`.
4. **Prisma `@prisma/config -> effect` High CVE:** Tracked upstream for Prisma 7.x patch or Prisma 8 stable release (`BLK` non-runtime CLI exposure).
