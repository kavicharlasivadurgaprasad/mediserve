# MediServe — Container & Network Architecture

---

## 1. Service Topology (`compose.prod.yml`)

```mermaid
flowchart LR
  Host["Host Browser / Playwright (127.0.0.1:APP_PORT)"] -->|HTTP :3000| Web["web (mediserve-web: runner, uid 1001, read-only)"]
  Web -->|TCP postgres:5432| PG["postgres (postgres:16-alpine)"]
  Web -->|HTTP http://minio:9000| MinIO["minio (Chainguard Wolfi MinIO)"]
  Migrate["migrate (mediserve-ops, one-shot)"] -->|prisma migrate deploy| PG
  Worker["reservation-worker (mediserve-ops, 60s lock sweep)"] -->|pg_try_advisory_lock + TX| PG
  MinIOInit["minio-init (one-shot private bucket setup)"] -->|mc policy + mb| MinIO
```

---

## 2. Networking & Port Exposure Policy

- **Internal Bridge Network (`mediserve_internal`):**
  - `web`, `migrate`, `reservation-worker`, and `ops` reach PostgreSQL via `postgres:5432` and MinIO via `http://minio:9000`—never `127.0.0.1` across containers.
- **Port Publication Restrictions:**
  - `compose.prod.yml` publishes **only** `127.0.0.1:${APP_PORT:-3000}:3000` on `web`. `postgres:5432` and `minio:9000` use internal `expose` only.
  - `compose.yml` (host hot-reload development mode) keeps `127.0.0.1:5433` (`postgres`) and `127.0.0.1:9000-9001` (`minio`) bound exclusively to loopback.

---

## 3. Health Checks & Dependency Ordering

| Endpoint / Check    | Implementation                                                                        | Status Codes  |
| ------------------- | ------------------------------------------------------------------------------------- | ------------- |
| `/api/health/live`  | Fast process liveness response (`status: "ok"`, `uptimeSeconds`), zero external calls | `200`         |
| `/api/health/ready` | Bounded `2500ms` PostgreSQL `SELECT 1` + S3 `HeadBucket` (`S3_BUCKET` & asset bucket) | `200` / `503` |
| `/api/health`       | Backward-compatible DB check used by CI/Playwright                                    | `200` / `503` |

- `migrate` waits for `postgres` (`service_healthy`).
- `minio-init` waits for `minio` (`service_healthy`).
- `web` starts only after `postgres`, `minio` (`service_healthy`), `minio-init`, and `migrate` (`service_completed_successfully`).
- Docker `HEALTHCHECK` runs inside `runner` using built-in Node 24 `fetch()` (`node -e ...`) without requiring `curl` or `wget`.

---

## 4. Background Reservation Expiration Worker

- [scripts/reservation-worker.ts](../scripts/reservation-worker.ts) (`npm run checkout:worker`) runs inside the `reservation-worker` service (`EXPIRATION_SWEEP_INTERVAL_SECONDS=60`).
- Uses PostgreSQL session advisory lock `88421001` (`pg_try_advisory_lock`) on a pinned pool client combined with atomic `UPDATE "StockReservation" ... WHERE status = 'ACTIVE' AND expiresAt <= now` in [checkout.server.ts](../src/services/checkout.server.ts).
- **Invariants:** Overlapping sweeps skip safely, `COMMITTED` order reservations are never touched, and `SIGINT`/`SIGTERM` drain in-flight sweeps before disconnecting.

---

## 5. Observed Container Resource Consumption (`8 GB` Host)

Measured via `docker stats --no-stream` on `mediserve-smoke` (`Ryzen 3 3250U`, ~7.4 GiB RAM):

| Container            | Memory Limit | Measured Steady RSS | Active E2E Load Peak | Idle CPU |
| -------------------- | ------------ | ------------------- | -------------------- | -------- |
| `web`                | `512 MiB`    | `114.4 – 117.1 MiB` | `381.3 MiB`          | `0.00%`  |
| `reservation-worker` | `256 MiB`    | `141.8 – 177.1 MiB` | `142.3 MiB`          | `0.09%`  |
| `postgres`           | `384 MiB`    | `26.57 – 34.71 MiB` | `34.71 MiB`          | `0.01%`  |
| `minio`              | `256 MiB`    | `46.54 – 57.53 MiB` | `57.53 MiB`          | `0.03%`  |

Total stack footprint stays under **`~340 – 610 MiB`**, comfortably leaving memory for the Ubuntu host.

---

## 6. Future AWS Deployment Alignment (Not Yet Provisioned)

1. **Images & Registry:** Multi-arch `runner` and `ops` targets (`linux/amd64` + `linux/arm64`) tagged with Git commit SHA for Amazon ECR.
2. **Configuration & Secrets:** Inject `DATABASE_URL`, `AUTH_SECRET`, `DELIVERY_OTP_SECRET`, and `LOG_LEVEL` via AWS Secrets Manager / SSM Parameter Store; omit static `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` when using EC2/ECS IAM Task Roles (`createS3Client()` automatically uses default IAM credential chain when static keys are absent).
3. **Database & Storage:** Private RDS PostgreSQL subnet (`5432`) and private encrypted S3 buckets (`BlockPublicAccess = true`).
4. **Scheduled Jobs:** Run `npm run checkout:expire` via EventBridge Scheduler (1–2 min) or ECS Scheduled Task rather than an always-on TS dev runtime loop.
5. **Logs:** Forward JSON `stdout`/`stderr` container logs (`14`-day CloudWatch Logs retention policy per `AGENTS.md`).
