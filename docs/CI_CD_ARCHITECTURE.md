# MediServe — CI/CD Architecture & Future AWS Delivery Plan

---

## 1. Pipeline Execution Graph

```mermaid
flowchart TD
  Trigger["push (main, develop, v*) / pull_request / workflow_dispatch"]
  Trigger --> QB["quality-and-build\n(Prisma, ESLint, Prettier, tsc, Vitest unit, next build)"]
  Trigger --> SEC["security-audit-and-secrets\n(npm audit policy + Gitleaks full history)"]
  QB --> INT["integration-tests\n(PostgreSQL 16 + MinIO: 11 suites)"]
  QB --> E2E["e2e-browser-tests\n(Playwright Chromium 4-role + 3D smoke)"]
  QB --> DOC["docker-build-and-scan\n(Buildx runner image + Trivy config & CVE gates)"]
  QB --> SUM["ci-summary (Mandatory Merge Gate)"]
  SEC --> SUM
  INT --> SUM
  E2E --> SUM
  DOC --> SUM
```

---

## 2. Optimization & Cost Efficiency Decisions

1. **Fail-Fast Gating (`needs: [quality-and-build]`):** Heavy database service containers, Playwright Chromium installs, and Docker Buildx only execute after lint, typecheck, unit tests, and Next.js compilation succeed.
2. **Parallel Fan-Out:** Once `quality-and-build` passes, `integration-tests`, `e2e-browser-tests`, and `docker-build-and-scan` execute concurrently on `ubuntu-latest`.
3. **Browser-Only Playwright Install:** `npx playwright install --with-deps chromium` avoids downloading Firefox/WebKit (~500 MB+ saved per run).
4. **Fork-Safe Docker BuildKit Caching:**
   - `cache-from` reads branch-scoped and `main`-scoped GHA caches.
   - `cache-to` writes `type=gha,mode=max` **only** when the event is a push/dispatch or a same-repository pull request (`head.repo.full_name == github.repository`), preventing fork PR permission failures.
5. **14-Day Artifact Retention:** Reports (`quality-build-report`, `dependency-and-secret-reports`, `playwright-e2e-report`, `docker-build-and-trivy-reports`) expire cleanly after 14 days and never contain `.env` files, cookies, OTPs, or prescription documents.

---

## 3. Repository Settings & Branch Protection Checklist

_(Repository settings live on GitHub and have **not** been modified locally; apply once pushed to GitHub.)_

Configure Branch Protection on `main` (**Settings -> Branches -> Add branch protection rule**):

- [x] Require a pull request before merging (`1` approval recommended).
- [x] Require status checks to pass before merging + require branches to be up to date:
  - `CI Pipeline Verification Gate` (`ci-summary`) — _single aggregate gate covering all 5 jobs_, or select individual checks:
  - `Lint, Typecheck, Unit Tests & Next.js Build`
  - `Dependency Audit & Secret Scanning`
  - `PostgreSQL 16 & MinIO Integration Tests`
  - `Playwright Browser Smoke & 4-Role Tests`
  - `Docker Build, Compose Validation & Trivy Scan`
- [x] Disallow bypassing without review (`Do not allow bypassing the above settings`).
- [x] Keep GitHub Actions `Workflow permissions` set to **Read repository contents and packages permissions**.

---

## 4. Future AWS & Amazon ECR Delivery Design (Not Activated)

When the Terraform & AWS Infrastructure milestone begins:

1. A separate **`cd-deploy.yml`** (or post-CI workflow triggered on `push` to `main` / manual approval environment) will authenticate via **GitHub Actions OIDC** (`aws-actions/configure-aws-credentials`, zero long-lived IAM access keys).
2. Re-use `Dockerfile` with multi-arch `linux/amd64,linux/arm64` tags (`sha-<commit>` + release tag) and `push: true` to **Amazon ECR**.
3. Run controlled `ops` `prisma migrate deploy` prior to health-checked container replacement on the EC2 host with automatic rollback if `/api/health/ready` fails.
