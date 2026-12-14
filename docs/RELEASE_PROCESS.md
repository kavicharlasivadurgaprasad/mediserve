# MediServe — Release & Tagging Process

---

## 1. Pre-Release Checklist

1. Confirm working tree is clean of `.env`, private keys, or test captures (`git status -sb`).
2. Confirm all local checks pass against PostgreSQL & MinIO:
   ```bash
   npm run lint && npm run format:check && npm run typecheck
   npm run test && npm run test:integration
   npm run security:audit-deps
   npm run build
   ```
3. Ensure database schema changes have committed forward-only Prisma migrations under `prisma/migrations/` (never modify already-deployed historical migrations).

---

## 2. Deterministic Versioning & Image Tagging

- Every commit produces an immutable commit-derived image identifier via `docker/metadata-action`:
  - Commit SHA tag: `sha-<commit>` (e.g., `sha-6859915`)
  - Semver release tags on Git `vX.Y.Z` tags: `v0.1.0`, `0.1`, etc.
- Both `Dockerfile` targets (`runner` -> `mediserve-web`, `ops` -> `mediserve-ops`) embed OCI labels (`org.opencontainers.image.revision`, `org.opencontainers.image.created`).

```bash
# Create an annotated release tag after CI is green on main
git tag -a v0.1.0 -m "MediServe release v0.1.0 — full-stack COD & Docker baseline"
git push origin main --tags
```

---

## 3. Production Compose Cutover & Rollback (Local / Future Single-Host)

1. Always capture a PostgreSQL custom backup before schema migrations:
   ```bash
   docker compose --env-file .env.docker -f compose.prod.yml exec -T postgres \
     pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom > mediserve_pre_release.dump
   ```
2. Set `IMAGE_TAG=sha-<target>` in `.env.docker` and start `migrate` before restarting `web` and `reservation-worker`:
   ```bash
   docker compose --env-file .env.docker -f compose.prod.yml up -d
   ```
3. Verify `/api/health/ready` returns `HTTP 200` (`database: "ok"`, `storage: "ok"`).
4. **Rollback:** Restore `IMAGE_TAG=<previous_sha>` and run `docker compose --env-file .env.docker -f compose.prod.yml up -d --no-build web reservation-worker`. (Restore database from `.dump` first if a forward migration introduced breaking schema changes.)
