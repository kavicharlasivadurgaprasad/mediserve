# MediServe — Security Verification Checklist

Verification checklist covering implemented security controls and release hygiene gates.

## Authentication & Session Security

- [x] Passwords hashed with `bcryptjs` cost factor `12` (`POST /api/auth/register`, `POST /api/profile/password`, Admin staff provisioning, CLI scripts).
- [x] Strong staff password requirements enforced (`ADMIN` >= 12 chars, staff/new passwords >= 10 chars, upper/lower/digit/symbol).
- [x] Sessions expire automatically (`maxAge: 7 days`, sliding `updateAge: 1 hour`) and cookie options pin `httpOnly: true`, `sameSite: "lax"`, `secure: useSecureCookies`.
- [x] Suspended users (`User.isActive = false`) rejected immediately across login AND active sessions via `getOptionalActor()` PostgreSQL check.
- [x] Login verification checks password hash BEFORE revealing `WORKSPACE_MISMATCH` to prevent unauthenticated account role enumeration.
- [x] Mandatory first-login password setup (`User.mustChangePassword`) redirects staff to `/change-password` cleanly.

## Patient & Employee Portal Separation

- [x] Public `/portal` gateway separates Patient Portal (`/login?portal=patient`, `/register`) from Employee Workspaces (`/portal?view=employee` -> `admin`, `pharmacist`, `delivery`).
- [x] Public registration strictly creates `CUSTOMER` accounts only; client `role` fields ignored and audited.
- [x] Employee workspace logins hide public signup and enforce `User.role` matching selected workspace inside `Credentials.authorize`.
- [x] All three CLI provisioning scripts (`scripts/provision-*.ts`) are strictly create-only inside `$transaction` and reject existing emails without modifying role or password.

## Authorization, Validation & Injection Protection

- [x] Server-side RBAC (`requireAuth`, `requireRole`, `requirePageAuth`, `assertOwnerOrRole`) enforced independently of middleware `src/proxy.ts`.
- [x] Open redirect prevention via strict `sanitizeCallbackUrl()` rejecting protocol-relative, backslash, and control-character tricks.
- [x] Request JSON size limits (`readBoundedJson` 64 KB default / 16 KB auth register -> `413 PAYLOAD_TOO_LARGE`) and streaming multipart body enforcement (`readBoundedMultipartFormData` `5 MB + 64 KB` request ceiling / `5 MB` max prescription file -> `413 FILE_TOO_LARGE` even without `Content-Length`), paired with upstream ingress body limits (`client_max_body_size 6m`).
- [x] Cross-origin mutation requests blocked across all 53 mutating API routes (`assertSameOriginRequest` -> `403 CSRF_ORIGIN_MISMATCH`).
- [x] Host-header injection & untrusted redirect prevention (`ALLOWED_HOSTS` + canonical `AUTH_URL`/`NEXT_PUBLIC_APP_URL` verification in `src/proxy.ts` and `src/lib/request-origin.ts`; forwarded headers ignored unless `TRUST_PROXY=true`).
- [x] Zero `$queryRawUnsafe` / `$executeRawUnsafe`, zero `dangerouslySetInnerHTML`, zero `eval` / `new Function`.
- [x] Path traversal blocked on `/api/product-assets/[...key]` via strict regex key allowlist.

## Headers, Rate Limiting, Storage & Financial Controls

- [x] Security headers active on all routes (`Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) plus conditional HTTPS `Strict-Transport-Security`.
- [x] Bounded sliding-window rate limiter (`MAX_RATE_LIMIT_BUCKETS = 10_000`) with anti-spoofing right-to-left `X-Forwarded-For` parsing (`TRUST_PROXY=true` + `TRUSTED_PROXY_HOPS`) protecting login, registration, Rx upload/decision, checkout, orders, OTP verify/regen, password change, cash handover, and admin mutations.
- [x] Private S3/MinIO storage (`anonymous: none`) isolates Rx uploads (`PDF/JPEG/PNG` magic bytes, `5 MB` limit, `default-src 'none'; sandbox`, `no-store`) from product assets, without auto-creating buckets on production or external S3 endpoints.
- [x] Production startup enforces non-empty independent CSPRNG secrets (`AUTH_SECRET >= 32` chars and dedicated `DELIVERY_OTP_SECRET >= 32` chars via `openssl rand -base64 32`; zero `AUTH_SECRET` OTP fallback in `NODE_ENV=production`) and `DATABASE_SSL_MODE=verify-full` for remote PostgreSQL.
- [x] Delivery OTP HMAC-SHA256 verification, 5-attempt lockout, single consumption, and exact integer-paise COD matching verified.
- [x] PostgreSQL `AuditLog` append-only trigger prevents `UPDATE` / `DELETE`, and audit serializers strip credentials/OTPs/tokens.
- [x] Fail-closed `npm audit` gate (`scripts/check-npm-audit.mjs`) and path/CVE-scoped Trivy `ops` image gate (`scripts/check-trivy-ops.mjs`) block unrelated HIGH/CRITICAL CVEs and audit-service failures.
