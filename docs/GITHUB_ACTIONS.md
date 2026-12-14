# MediServe — GitHub Actions CI Workflow Guide

**Workflow File:** [`.github/workflows/ci.yml`](../.github/workflows/ci.yml)  
**Target Branch:** `main` (plus `develop` branch & `v*` tags)  
**Deployment Status:** CI & Release Preparation active; AWS ECR push and AWS infrastructure deployment are **not yet activated** (next milestone).

---

## 1. Workflow Triggers & Concurrency

- **`push`:** `main`, `develop`, and version tags (`v*`).
- **`pull_request`:** targeting `main` or `develop`. Never uses `pull_request_target` on untrusted PR code.
- **`workflow_dispatch`:** manual trigger with optional `run_e2e` boolean toggle (default `true`).
- **Concurrency:** `group: ci-${{ github.workflow }}-${{ github.ref }}` with `cancel-in-progress: true` cancels superseded commits cleanly.

---

## 2. Security & Least-Privilege Permissions

- Global workflow permissions are locked to **`contents: read`**. Zero `write` permissions or AWS deployment credentials exist in this milestone.
- Fork pull requests execute cleanly using synthetic test-only environment variables (`DATABASE_URL`, `AUTH_SECRET`, `DELIVERY_OTP_SECRET`, `ci_minio_root`) and never require repository secrets.
- Every third-party action is pinned to an **upstream-verified full 40-character commit SHA**:

| Action                       | Version   | Verified Commit SHA / Digest                                              | Purpose                                     |
| ---------------------------- | --------- | ------------------------------------------------------------------------- | ------------------------------------------- |
| `actions/checkout`           | `v6.0.3`  | `df4cb1c069e1874edd31b4311f1884172cec0e10`                                | Checkout code / full history                |
| `actions/setup-node`         | `v6.5.0`  | `249970729cb0ef3589644e2896645e5dc5ba9c38`                                | Node 24 LTS via `.nvmrc` + npm cache        |
| `actions/upload-artifact`    | `v7.0.2`  | `cf430e030ddbb5b0abf93d22962f4752f3646cd9`                                | Upload non-sensitive build/QA reports       |
| `docker/setup-buildx-action` | `v4.4.1`  | `f87e5991a6d7451dcb8d9637bfbc97413f497069`                                | Initialize BuildKit builder                 |
| `docker/metadata-action`     | `v6.2.0`  | `dc802804100637a589fabce1cb79ff13a1411302`                                | Generate `sha-<commit>` & semver tags       |
| `docker/build-push-action`   | `v7.4.0`  | `c3c9e263c25d99ce0380d002d59b67737d91b0dc`                                | Build & load `runner` image (`push: false`) |
| `aquasecurity/trivy-action`  | `v0.36.0` | `ed142fd0673e97e23eac54620cfb913e5ce36c25`                                | Config + container vulnerability scan       |
| `zricethezav/gitleaks`       | `v8.30.0` | `sha256:691af3c7c5a48b16f187ce3446d5f194838f91238f27270ed36eef6359a574d9` | Redacted Git history secret scan            |

---

## 3. Jobs Overview

1. **`quality-and-build`:** Installs via `npm ci`, generates & validates Prisma schema, runs `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test` (Vitest unit tests), and `npm run build` (`NEXT_PUBLIC_APP_MODE=full-stack`, no live DB/secrets). Uploads `quality-build-report` (`14` days).
2. **`security-audit-and-secrets`:** Checks tracked filenames for `.env*`/`.pem`/`.key`, runs [check-npm-audit.mjs](../scripts/check-npm-audit.mjs) (`npm audit` + `npm audit --omit=dev`), and executes Gitleaks full-history scan with `--redact` using [`.gitleaks.toml`](../.gitleaks.toml) and [`.gitleaksignore`](../.gitleaksignore). Uploads redacted `dependency-and-secret-reports` (`14` days).
3. **`integration-tests` (`needs: quality-and-build`):** Spins up isolated `postgres:16-alpine` and pinned `cgr.dev/chainguard/minio` services, applies `prisma migrate deploy` + `prisma db seed`, creates CI S3 buckets, and runs `npm run test:integration`.
4. **`e2e-browser-tests` (`needs: quality-and-build`):** Installs Playwright Chromium (`--with-deps chromium`), runs `prisma migrate deploy` + `seed` + `npm run build` on `127.0.0.1:3100`, executes `portal-auth-and-staff.spec.ts`, `orders-cod.spec.ts`, `four-role-rx-and-regression.spec.ts`, and `homepage.spec.ts` (`--workers=1`), and uploads `playwright-e2e-report` (`14` days).
5. **`docker-build-and-scan` (`needs: quality-and-build`):** Validates `compose.yml` + `compose.prod.yml`, builds `target: runner` cleanly via Buildx with fork-PR-safe GHA caching (`cache-to` disabled on forks), asserts `/app/server.js`, `@prisma/client`, `sharp`, `/app/public/images/medicines`, and zero `.env*` files, runs Trivy config (`exit-code: 1`) + unmasked JSON report + fixable `HIGH,CRITICAL` (`exit-code: 1`), and uploads `docker-build-and-trivy-reports`.
6. **`ci-summary` (`if: always()`):** Publishes final GitHub Step Summary table and exits non-zero if any required gate fails or is cancelled.

---

## 4. Documented Vulnerability Exception (`scripts/check-npm-audit.mjs`)

- **Package:** `effect@<=3.22.0` (pulled via `prisma@7.10.1` -> `@prisma/config`)
- **Advisory:** `GHSA-7589-6fvf-x4pw` (`High`, ReDoS in `Schema.TemplateLiteral`)
- **Rationale:** Strictly CLI-only; `runner` runtime strips `npm` and excludes `prisma` CLI completely. Resolving via `npm audit fix --force` breaks `@prisma/adapter-pg@7.10.1` by downgrading Prisma to `6.12.0`.
- **Review Date:** `2027-03-31` (enforced by script expiration check).

---

## 5. Local Reproduction & Troubleshooting

```bash
# Reproduce quality + security gates locally
npm run lint
npm run format:check
npm run typecheck
npm run test
npm run security:audit-deps
docker compose -f compose.yml config --quiet
docker compose --env-file .env.docker.example -f compose.prod.yml config --quiet
npm run build
```

- **Note on Live GitHub Run Verification:** This local repository has no configured `git remote` yet; workflow YAML and every local script/scanner check passed locally via `rhysd/actionlint`, `npm run security:audit-deps`, Gitleaks, and Trivy. Live GitHub Actions execution verification occurs automatically once pushed to GitHub.
