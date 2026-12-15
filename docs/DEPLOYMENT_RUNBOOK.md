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

Privileged staff accounts are **never** seeded automatically during `web` startup and zero default admin credentials are baked into Docker images.

```bash
# Synthetic development catalogue & demo accounts (only if bootstrapping an empty sandbox DB)
docker compose --env-file .env.docker -f compose.prod.yml --profile ops run --rm ops npx prisma db seed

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
   - **Canonical Hosts & Proxy Headers:** Set `ALLOWED_HOSTS` (plus canonical `AUTH_URL` / `NEXT_PUBLIC_APP_URL`) and enable `TRUST_PROXY=true` + `AUTH_TRUST_HOST=true` + accurate `TRUSTED_PROXY_HOPS` **only** behind a trusted reverse proxy normalizing `Host` and `X-Forwarded-For`.
   - **RDS TLS & S3 Provisioning:** Set `DATABASE_SSL_MODE=verify-full` and `DATABASE_SSL_CA_PATH=/etc/ssl/certs/aws-rds-global-bundle.pem` for remote PostgreSQL; pre-provision `S3_BUCKET` and `PRODUCT_ASSETS_BUCKET` via IaC with `S3_AUTO_CREATE_BUCKETS=false` and `S3_FORCE_PATH_STYLE=false` on AWS S3.
   - **Local `ops` Trivy Policy Verification:** Pass the exact built image reference as the second argument so `scripts/check-trivy-ops.mjs` verifies image identity and both target `Vulnerabilities` arrays cleanly:
     ```bash
     trivy image --severity HIGH,CRITICAL --format json --output docker-reports/trivy-ops-full-report.json mediserve-ops:local
     node scripts/check-trivy-ops.mjs docker-reports/trivy-ops-full-report.json mediserve-ops:local docker-reports/trivy-ops-policy-summary.json
     ```
