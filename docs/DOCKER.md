# MediServe — Docker Build & Container Guide

This guide documents the production container image build (`Dockerfile`), standalone Next.js runtime packaging, and local development vs. production-like Docker Compose workflows.

---

## 1. Base Image Evaluation & Provenance

- **Selected Base Image:** `docker.io/library/node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8`
- **Architecture Index:** Multi-architecture OCI index (`linux/amd64` + `linux/arm64/v8`), built on Debian 12 Bookworm (`glibc` + OpenSSL 3).
- **Why Debian Slim Over Alpine (`node:24-alpine`):**
  1. Next.js 16 Image Optimization (`next/image` with AVIF/WebP via `sharp@0.35.6`) relies on native `libvips` prebuilds compiled against `glibc`.
  2. Prisma 7 (`@prisma/client`, `@prisma/adapter-pg`, and Prisma CLI schema engine in `ops`) requires compatible OpenSSL 3 (`openssl`, `libssl3`) and `glibc` runtime linking without `musl` compatibility shims.
  3. Reliability across both local `linux/amd64` hardware and future `linux/arm64` AWS Graviton targets takes priority over raw base-image compression size.

---

## 2. Multi-Stage `Dockerfile` Design

| Stage     | Parent   | Purpose                                                                                                                                  | Included in Final `runner`? |
| --------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `base`    | Pin Base | Upgrades Bookworm security packages (`apt-get upgrade`) and installs `ca-certificates` for future AWS S3 HTTPS verification.             | Inherited                   |
| `deps`    | `base`   | Deterministic `npm ci --no-audit --no-fund` using `package-lock.json`; executes `postinstall` (`prisma generate`).                       | No                          |
| `builder` | `deps`   | Compiles `NEXT_OUTPUT_STANDALONE=1` production bundle with public build args (`NEXT_PUBLIC_APP_*`) and **zero database/secrets**.        | Outputs `.next/standalone`  |
| `ops`     | `deps`   | Separate operational image (`prisma`, `tsx`, `openssl`, `prisma/migrations`, `scripts/`) for migrations, seeding, provisioning & worker. | No (separate `ops` target)  |
| `runner`  | `base`   | Minimal production `mediserve-web` runtime (`uid 1001` non-root, root-owned code, global `npm`/`corepack`/`yarn` removed).               | Yes (`node server.js`)      |

### Verified Image Sizes & Build Timings (Ryzen 3 3250U Host)

- **`mediserve-web:local` (`target: runner`):** **`461 MB`** (`146s` cold build / `96s` cached build)
- **`mediserve-ops:local` (`target: ops`):** **`1.99 GB`** (`106s` cold build / `14s` cached build)

---

## 3. Next.js Standalone Output & Build-Time Isolation

- [next.config.ts](../next.config.ts) sets `output: process.env.NEXT_OUTPUT_STANDALONE === "1" ? "standalone" : undefined`.
  - Host workflows (`npm run build` + `npm run start` + Playwright) continue working without warnings.
  - Docker `builder` sets `NEXT_OUTPUT_STANDALONE=1` so `.next/standalone/server.js` traces only runtime dependencies (`.prisma/client`, `@prisma/client`, `pg`, `sharp`, `@aws-sdk/client-s3`, `bcryptjs`, `next-auth`).
- **Build-Time Secret Isolation:** [src/lib/env.ts](../src/lib/env.ts) validates runtime secrets lazily via `getEnv()` during request execution—never at import time. Docker image builds succeed without `.env`, `DATABASE_URL`, `AUTH_SECRET`, or S3 keys.
- **Exclusion Rules ([.dockerignore](../.dockerignore)):** Excludes `.git`, `node_modules`, `.next`, `.env*`, `*.pem`, `*.key`, `storage/`, `uploads/`, `tests/`, `docs/`, `playwright-report/`, `test-results/`, and benchmark scripts.

---

## 4. Dual Local Workflows (No Port or Volume Collisions)

### A. Development Mode (Hot Reload on Host)

- **Stack:** `compose.yml` runs `postgres` (`127.0.0.1:5433`) and `minio` (`127.0.0.1:9000-9001`); Next.js runs on host.
- **Start:**
  ```bash
  docker compose up -d postgres minio minio-init
  npm run dev
  ```
- **Stop:** `docker compose down` (preserves named volumes `mediserve_pgdata` and `mediserve_minio_data`).

### B. Production-Like Mode (Full Container Stack)

- **Stack:** [compose.prod.yml](../compose.prod.yml) runs `postgres`, `minio`, `minio-init`, `migrate`, `web`, `reservation-worker`, plus opt-in `ops` profile.
- **Configure:** Copy [`.env.docker.example`](../.env.docker.example) to `.env.docker` (gitignored) and populate random secrets (`openssl rand -base64 32`).
- **Build & Start (taggable with Git commit SHA for future ECR CI):**
  ```bash
  IMAGE_TAG=$(git rev-parse --short HEAD)
  docker compose --env-file .env.docker -f compose.prod.yml build \
    --build-arg VCS_REF="$IMAGE_TAG" \
    --build-arg BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  IMAGE_TAG="$IMAGE_TAG" docker compose --env-file .env.docker -f compose.prod.yml up -d
  ```
- **Multi-Arch Buildx Verification (Future Amazon ECR Target):**
  ```bash
  docker buildx build --platform linux/amd64,linux/arm64 --target runner \
    --build-arg VCS_REF="$(git rev-parse --short HEAD)" .
  ```
- **Stop (Never pass `--volumes` on live data):**
  ```bash
  docker compose --env-file .env.docker -f compose.prod.yml down
  ```
