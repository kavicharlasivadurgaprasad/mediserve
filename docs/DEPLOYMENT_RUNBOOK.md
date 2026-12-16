# MediServe — Container Operations & Deployment Runbook

---

## 1. Pre-Flight Checklist

1. Ensure `.env.docker` exists locally (copied from [`.env.docker.example`](../.env.docker.example)), with **two separate cryptographically random secrets** (`AUTH_SECRET` and `DELIVERY_OTP_SECRET`, each `>= 32` characters generated independently via `openssl rand -base64 32` — never repeated/predictable characters or shared values) and strong `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`, and `S3_SECRET_ACCESS_KEY`.
2. Stop any host Next.js server occupying port `3000` (or set `APP_PORT=3100` in `.env.docker` alongside matching `AUTH_URL` and `NEXT_PUBLIC_APP_URL`).
3. Verify no secret files exist in git: `git status`.

---

## 2. Database Migration Workflow (Non-Destructive Only)

- **Automatic Pre-Start Gate:** Starting `compose.prod.yml` runs `migrate` (`npx prisma migrate deploy` inside `mediserve-ops`) before `web` or `reservation-worker` can start.
- **Manual Pre-Upgrade Backup (Recommended before schema changes):**
  ```bash
  docker compose --env-file .env.docker -f compose.prod.yml exec -T postgres \
    pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom > mediserve_backup_$(date +%Y%m%d_%H%M%S).dump
  ```
- **Prohibited Commands in Production-Like Environments:** Never run `prisma migrate dev`, `prisma migrate reset`, `prisma db push`, or `docker compose down --volumes` on live data volumes.
- **Migration Failure Recovery:** If `migrate` exits non-zero, `web` stays blocked by `service_completed_successfully`. Inspect `docker compose -f compose.prod.yml logs migrate`, restore from the `.dump` backup if needed, fix schema drift, and re-run `docker compose --env-file .env.docker -f compose.prod.yml run --rm migrate`.

---

## 3. Staff Provisioning & Seeding via `ops` Target

Privileged staff accounts are **never** seeded automatically during `web` startup and zero default admin or demo credentials exist in the codebase or Docker images. Demo seeding (`prisma/seed.ts` and `prisma db seed`) is **for local development/test databases only** and **must NEVER be run against production**. It rejects `NODE_ENV=production`, never falls back to `DATABASE_URL`, permits only `DEMO_SEED_DATABASE_URL` targeting approved local hosts (`127.0.0.1`, `localhost`, `::1`) and approved dev/test DB names (`mediserve`, `mediserve_dev`, `mediserve_test`, `mediserve_e2e`), and requires an explicit operator-supplied `DEMO_ADMIN_PASSWORD` (`>= 12` chars with upper/lower/digit/symbol).

```bash
# Local development/test synthetic demo seed ONLY (replace placeholders with local dev credentials; NEVER run against production)
DEMO_SEED_DATABASE_URL="postgresql://mediserve:<local-dev-password>@127.0.0.1:5433/mediserve?schema=public" \
DEMO_ADMIN_PASSWORD="<OperatorLocalDevPass1!>" \
  npx prisma db seed

# Provision Administrator (create-only; existing emails are rejected without modification)
ADMIN_PROVISION_PASSWORD="<StrongAdminPass1!>" \
  docker compose --env-file .env.docker -f compose.prod.yml --profile ops run --rm \
  -e ADMIN_PROVISION_PASSWORD ops \
  npm run staff:provision-admin -- --email admin.ops@mediserve.local --name "Platform Admin"

# Provision Pharmacist
PHARMACIST_PROVISION_PASSWORD="<StrongPharmPass1!>" \
  docker compose --env-file .env.docker -f compose.prod.yml --profile ops run --rm \
  -e PHARMACIST_PROVISION_PASSWORD ops \
  npm run staff:provision-pharmacist -- --email pharm.ops@mediserve.local --name "Dr. Ananya Rao"

# Provision Delivery Partner
DELIVERY_PROVISION_PASSWORD="<StrongCourierPass1!>" \
  docker compose --env-file .env.docker -f compose.prod.yml --profile ops run --rm \
  -e DELIVERY_PROVISION_PASSWORD ops \
  npm run staff:provision-delivery -- --email courier.ops@mediserve.local --name "Vikram Rao" --phone "+919876500009"
```

---

## 4. Background Jobs, Health & Logs

- **Manual One-Off Reservation Expiration Sweep:**
  ```bash
  docker compose --env-file .env.docker -f compose.prod.yml --profile ops run --rm ops npm run checkout:expire
  ```
- **Inspect Container Health & Resource Usage:**
  ```bash
  docker compose --env-file .env.docker -f compose.prod.yml ps -a
  curl -sS http://127.0.0.1:${APP_PORT:-3000}/api/health/live
  curl -sS http://127.0.0.1:${APP_PORT:-3000}/api/health/ready
  docker stats --no-stream
  ```
- **Inspect Logs (JSON-File Rotation Configured: 10 MB x 3):**
  ```bash
  docker compose --env-file .env.docker -f compose.prod.yml logs -f web reservation-worker
  docker compose --env-file .env.docker -f compose.prod.yml logs --tail=50 migrate minio-init
  ```

---

## 5. Graceful Restarts, Rollback & Isolated Smoke Testing

- **Graceful Container Restart (Zero Data Loss):**
  ```bash
  docker compose --env-file .env.docker -f compose.prod.yml restart web
  ```
- **Image Rollback:** Re-set `IMAGE_TAG=<previous_sha>` in `.env.docker` and execute `docker compose --env-file .env.docker -f compose.prod.yml up -d --no-build web reservation-worker`.
- **Isolated Synthetic Smoke Stack (Preserves Existing Dev Volumes):**
  Use `-p mediserve-smoke` with a temporary env file on an alternate port (e.g., `APP_PORT=3140`), and pass `--volumes` **only** when tearing down `-p mediserve-smoke` (`docker compose -p mediserve-smoke -f compose.prod.yml down --volumes`).

---

## 6. Troubleshooting Notes

1. **`minio-init` Killed (`exit 137`):** `mc` client requires at least `256m` memory limit during policy attachment (`mem_limit: 256m` is configured in `compose.prod.yml`).
2. **React Hydration Error `#418` Under UTC Containers:** Date/time formatters must use deterministic `APP_TIMEZONE` (`Asia/Kolkata` / explicit `UTC` for batch expiries) from [src/lib/utils.ts](../src/lib/utils.ts) so container SSR matches host browser timezone formatting.
3. **Database Unavailable Recovery:** `web` `/api/health/live` stays `200` while `/api/health/ready` returns `503` (`database: "error"`) cleanly without crashing; readiness automatically returns to `200` once PostgreSQL recovers.
4. **Prisma `libssl` Detection Warning:** `ops` stage installs Debian `openssl` package so `prisma migrate deploy` operates cleanly without fallback warnings.
5. **Production Ingress, TLS, Proxy & S3 Guardrails:**
   - **Reverse Proxy / Ingress Upload Limit:** Configure Nginx `client_max_body_size 6m;` (or AWS WAF size inspection rule) in front of Next.js to drop oversized chunked/multipart payloads at the edge before Node.js processes them (`readBoundedMultipartFormData` additionally enforces `5 MB + 64 KB` in-process and `5 MB` per prescription file).
   - **Canonical Hosts, Reverse Proxy Boundary & Forwarded Headers:**
     - `compose.prod.yml` defaults `AUTH_TRUST_HOST` to `false`, `TRUST_PROXY` to `false`, leaves `TRUSTED_PROXY_HOPS` unset (`${TRUSTED_PROXY_HOPS:-}`), and binds `web` exclusively to `127.0.0.1:${APP_PORT:-3000}:3000` (loopback-only local Compose listener).
     - When `NODE_ENV=production` and `TRUST_PROXY=true`, **both** an explicitly supplied non-loopback `ALLOWED_HOSTS` (plus `AUTH_URL`) and an explicit integer `TRUSTED_PROXY_HOPS` (`1..5`) are required. `AUTH_URL` alone does **not** satisfy `ALLOWED_HOSTS`. Startup env validation (`src/instrumentation.ts` / `getEnv()`) and runtime validation (`hasTrustedProxyBoundaryConfig()` / `validateRequestHost()`) both fail closed if `ALLOWED_HOSTS` is missing, empty, malformed, or loopback-only, if `TRUSTED_PROXY_HOPS` is missing or invalid, or if **both** `X-Forwarded-Host` and `X-Forwarded-Proto` are absent or mismatched.
     - Loopback `Host` headers (`localhost`, `127.0.0.1`, `[::1]`) and loopback entries in `TRUSTED_PROXY_UPSTREAM_HOSTS` are **unconditionally rejected** under `TRUST_PROXY=true` — loopback `Host` values can never authenticate a proxy.
     - **Architecture A — Same-Host Nginx Reverse Proxy (Loopback Compose Upstream):**
       - `web` stays bound strictly to `127.0.0.1:3000` and inaccessible to external clients (enforced by loopback bind plus host firewall & AWS Security Group blocking external ingress to port `3000`).
       - On-host Nginx terminates TLS (`443`), exposes the only public listener, overwrites `Host`, `X-Forwarded-Host`, `X-Forwarded-Proto`, and `X-Forwarded-For` (`proxy_set_header Host app.mediserve.example.com;`, `proxy_set_header X-Forwarded-Host app.mediserve.example.com;`, `proxy_set_header X-Forwarded-Proto $scheme;`, `proxy_set_header X-Forwarded-For $remote_addr;`), and forwards to `http://127.0.0.1:3000`.
       - Set `TRUST_PROXY=true`, `TRUSTED_PROXY_HOPS=1`, `AUTH_TRUST_HOST=true`, and `ALLOWED_HOSTS=app.mediserve.example.com` (never loopback).
     - **Architecture B — Future AWS ALB Behind On-Host Private Reverse Proxy:**
       - Because `compose.prod.yml` binds `web` to `127.0.0.1:3000`, direct cross-host ALB-to-container loopback access is **not** supported by the current Compose stack.
       - Instead, the target AWS architecture places an AWS ALB in front of a **private on-host reverse proxy** (e.g., Nginx listening on the EC2 private VPC interface), which acts as the trusted normalization boundary and forwards locally to `http://127.0.0.1:3000`.
       - Require restrictive AWS Security Group ingress rules on the on-host proxy port (allowing traffic **only** from the ALB Security Group), **no public or external direct access** to application port `3000`, proxy header overwriting (`Host`, `X-Forwarded-Host`, `X-Forwarded-Proto`, `X-Forwarded-For`), explicit external `ALLOWED_HOSTS`, and exact `TRUSTED_PROXY_HOPS` matching the trusted proxy hops (`2` when both ALB and on-host Nginx append in order, or `1` if on-host Nginx replaces cleanly to its canonical boundary).
       - _(Status: Actual AWS ALB, VPC, Security Groups, host firewall rules, and TLS termination are future infrastructure work and have **not** been provisioned or verified live.)_
   - **RDS TLS & Prisma CLI Migrations:** Place the verified official AWS RDS CA bundle at `certs/rds/aws-rds-global-bundle.pem` (see [`certs/rds/README.md`](../certs/rds/README.md)), mounted read-only into `migrate`, `web`, `reservation-worker`, and `ops` at `/etc/ssl/rds`. Set `DATABASE_SSL_MODE=verify-full`, `DATABASE_SSL_CA_PATH=/etc/ssl/rds/aws-rds-global-bundle.pem`, and `DATABASE_URL=postgresql://<user>:<pass>@<rds-endpoint>:5432/<db>?schema=public&sslmode=verify-full&sslrootcert=/etc/ssl/rds/aws-rds-global-bundle.pem`. Both `buildPgPoolConfig()`, `scripts/worker-healthcheck.mjs`, and `prisma.config.ts` enforce `verify-full` + CA verification uniformly (`pg` connection strings strip client query overrides so `rejectUnauthorized: true` and `ca` cannot be downgraded, while Prisma CLI receives explicit `sslmode=verify-full` and `sslrootcert`).
   - **S3 Provisioning:** Pre-provision `S3_BUCKET` and `PRODUCT_ASSETS_BUCKET` via IaC with `S3_AUTO_CREATE_BUCKETS=false` and `S3_FORCE_PATH_STYLE=false` on AWS S3.
   - **Local `ops` Trivy Policy Verification:** Pass the exact built image reference as the second argument so `scripts/check-trivy-ops.mjs` verifies image identity and both target `Vulnerabilities` arrays cleanly:
     ```bash
     trivy image --severity HIGH,CRITICAL --format json --output docker-reports/trivy-ops-full-report.json mediserve-ops:local
     node scripts/check-trivy-ops.mjs docker-reports/trivy-ops-full-report.json mediserve-ops:local docker-reports/trivy-ops-policy-summary.json
     ```
