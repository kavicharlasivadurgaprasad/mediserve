# MediServe — Known Issues, Technical Debt & Production Deployment Blockers

This document transparently records all remaining limitations, non-production boundaries, dependency findings, and pre-deployment blockers identified during the complete four-role integration and security verification milestone.

---

## 1. Production Deployment Blockers (Do Not Deploy Live Without Resolving)

| ID       | Category                                | Description & Risk                                                                                                                                                                                                                      | Required Production Action                                                                                                                                 |
| -------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BLK-01` | **Online Payments Deferred**            | Cash on Delivery (`CASH_ON_DELIVERY`) is the sole active checkout method. Razorpay order creation, HMAC signature verification, and raw-body webhook idempotency (`WebhookEvent`) are deferred.                                         | Implement Razorpay Test/Live order & webhook pipeline (`crypto.timingSafeEqual` on raw request body + idempotency ledger).                                 |
| `BLK-02` | **Malware Scanning Boundary**           | Prescription uploads (`POST /api/prescriptions`) validate binary magic bytes (`PDF/JPEG/PNG`), size (`<= 5 MB`), and store files in private MinIO with `default-src 'none'`, but asynchronous virus/malware scanning is not yet active. | Quarantine new uploads in a staging S3 prefix and promote only after ClamAV or AWS GuardDuty Malware Protection clears `VERIFIED_SCAN`.                    |
| `BLK-03` | **In-Memory Rate Limiter**              | `src/lib/rate-limit.ts` uses a bounded per-process `Map` (`MAX_RATE_LIMIT_BUCKETS = 10_000`), which resets on container restarts and does not synchronize across horizontally scaled Next.js replicas.                                  | Back rate limiting with shared Redis / Upstash / API Gateway WAF rules in multi-instance or containerized production.                                      |
| `BLK-04` | **Scheduled Background Sweeps**         | `npm run checkout:expire` releases stale unpaid/uncommitted `StockReservation` holds (`CHECKOUT_RESERVATION_MINUTES=15`) when triggered via CLI or opportunistically during checkout reads/writes.                                      | Wire an EventBridge / CloudWatch cron trigger in Terraform + AWS milestone to execute expiration sweeps every 1–2 minutes even with zero customer traffic. |
| `BLK-05` | **Cloud IaC & TLS Not Yet Provisioned** | Multi-stage application `Dockerfile`, ECR push, Terraform VPC/RDS/S3/EC2/OIDC IaC, HTTPS/TLS certificates, and CloudWatch log shipping belong to upcoming DevOps/AWS milestones.                                                        | Complete containerization (`linux/amd64` + `linux/arm64` via Buildx) and Terraform IaC deployment with explicit user approval.                             |
| `BLK-06` | **Synthetic Data & Test Secrets Only**  | All seeded accounts, medicines, prescriptions, and OTP/encryption fallback keys are academic synthetic fixtures. Customer email/SMS alerts and live courier GPS tracking are intentionally absent.                                      | Rotate `AUTH_SECRET`, set dedicated `DELIVERY_OTP_SECRET` in AWS Secrets Manager / SSM, enforce TLS, and remove demo seed shortcuts in production builds.  |

---

## 2. Open Dependency Vulnerabilities (`npm audit`)

Verified directly via `npm audit` and `npm audit --omit=dev` (after compatible patch updates to `@aws-sdk/client-s3`, `motion`, `@radix-ui/*`, and `@types/node`):

- **Package Path:** `prisma` (`^7.10.1`) -> `@prisma/config` -> `effect@3.20.0` (`<=3.22.0`)
- **Advisory:** `GHSA-7589-6fvf-x4pw` (**High Severity** — ReDoS in `Schema.TemplateLiteral` compiled regex)
- **Vulnerability Count Reported:** `3 high severity vulnerabilities` (`0 critical`, identical across dev & production dependency trees because `@prisma/client` lists `prisma` as `peerOptional`)
- **Runtime Exposure Assessment:** Minimal CLI-only exposure — `@prisma/config` and `effect` execute exclusively during CLI schema/migration/config loading (`prisma.config.ts`), not inside Next.js HTTP API request handling or browser bundles.
- **Remediation Constraint:** `npm audit fix --force` proposes downgrading `prisma` to `6.12.0` (a breaking major-version downgrade conflicting with `@prisma/adapter-pg@7.10.1`), and `8.0.0-rc.43` is an unstable release candidate. Tracked upstream without suppression; CI enforces `npm audit --omit=dev --audit-level=critical` to block critical production CVEs.

---

## 3. Non-Blocking Code & Operational Observations

1. **Legacy Cancelled Checkout Draft Rows (`Order` without `Payment`):** Six early pre-COD `CANCELLED` orders (`paymentMethod = NULL`) created during Milestone 4 checkout draft testing remain in local development `mediserve` PostgreSQL (`ORD-20261210-*`, `ORD-20261211-05AE89`). Zero confirmed COD orders are missing `Payment` rows. Preserved intentionally to obey non-destructive dev DB policy.
2. **Delivery Partner Polling vs Push:** Customer tracking (`/orders/[id]`) polls `/api/orders/[id]` every 12 seconds for active orders rather than using WebSockets/SSE; adequate for academic milestone scope without persistent socket infrastructure.
3. **`pg` Query Deprecation Notice in Dev/Test Output:** Node 24 emits a non-fatal deprecation warning from `@prisma/adapter-pg` / `pg` (`Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0`). Tracked for future `@prisma/adapter-pg` + `pg@9` alignment.
4. **3D Hero Bundle Weight:** `.next/static` totals `3.9 MB` (driven primarily by Three.js + `@react-three/fiber` + `@react-three/drei` on `/`). Public route `/` automatically caches static shaders/geometry and offers `prefers-reduced-motion` + WebGL fallback to preserve responsiveness on low-power hardware (`AMD Ryzen 3 3250U`).
5. **App Router CSP Inline-Script Tradeoff:** `next.config.ts` enforces `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, omits `'unsafe-eval'`, and retains `script-src 'self' 'unsafe-inline'` so Next.js 16 RSC hydration executes without dynamic nonce injection across all pages. Tightening to per-request CSP nonces remains optional for stricter compliance targets.
6. **Direct Test Script Caveat on Shared Laptop:** Running the 6-minute video-recording 3D scroll test in `tests/e2e/homepage.spec.ts` back-to-back with all multi-role suites can exceed 360s under CPU thermal throttling on the dual-core AMD Ryzen 3 3250U (`--use-angle=swiftshader`); targeted landing-page CSP/WebGL/reduced-motion/responsive tests execute reliably in ~2 minutes.
