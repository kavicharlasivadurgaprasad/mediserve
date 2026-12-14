# MediServe — Container Security & Vulnerability Report

**Scope:** Multi-stage `Dockerfile`, `.dockerignore`, `compose.prod.yml`, runtime environment boundaries, and `aquasec/trivy` scans.

---

## 1. Runtime Hardening Controls

| Control                          | Implementation (`Dockerfile` / `compose.prod.yml`)                                                                                |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Non-root Execution               | `mediserve` (`uid 1001`, `/usr/sbin/nologin`) in `runner`; `node` (`uid 1000`) in `ops`                                           |
| Read-Only Root Filesystem        | `read_only: true` on `web`, `migrate`, `reservation-worker`, and `ops`                                                            |
| Minimal Writable Surface         | Bounded `tmpfs`: `/tmp` (`64m`, `noexec,nosuid`) and `/app/.next/cache` (`64m`, `uid=1001,gid=1001`, `noexec,nosuid`)             |
| Capability Dropping & Escalation | `cap_drop: ["ALL"]` and `security_opt: ["no-new-privileges:true"]`                                                                |
| Privileged / Socket Access       | Disabled (`privileged: false`, no `/var/run/docker.sock` mount inside app containers)                                             |
| Secret & Layer Hygiene           | Zero `.env*`, private keys, or `storage/` in build context; no secrets in `ARG` or `NEXT_PUBLIC_*`                                |
| Tooling Surface Reduction        | Global `npm`, `npx`, `corepack`, and `yarn` removed from final `runner` stage; Prisma CLI & `tsx` isolated in `ops` target only   |
| Structured Log Redaction         | `src/lib/logger.ts` automatically masks `password`, `secret`, `token`, `otp`, `pin`, `cookie`, `key`, `credential`, `databaseUrl` |

---

## 2. Trivy Scan Results (`aquasec/trivy`, Scanned 2026-12-14)

### Configuration & Secret Scan (`trivy config / trivy fs`)

- `Dockerfile`: **`0` Misconfigurations** (`MEDIUM`, `HIGH`, `CRITICAL`)
- Workspace secrets check (`git grep` + `git ls-files` + CI gate): **`0` tracked secrets**

### Image Vulnerability Scan (`HIGH` / `CRITICAL`, No Findings Suppressed)

| Target                                | Before Hardening                                                                    | After Debian Upgrade & Global `npm` Removal in `runner`                                           |
| ------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `mediserve-web:local` (**Node.js**)   | `22` `HIGH` (`tar@7.5.22` inside global `/usr/local/lib/node_modules/npm`)          | **`0` Node.js vulnerabilities (`CLEAN`)**                                                         |
| `mediserve-web:local` (**Debian OS**) | `25` findings (`16` fixable `libc6`, `util-linux`, `libpam*`, `libzstd1`, `zlib1g`) | **`9` upstream `no-fix` OS findings (`8 HIGH`, `1 CRITICAL` in `zlib1g`); `0` fixable remaining** |
| `mediserve-ops:local` (**Node.js**)   | `23` `HIGH` (`effect@3.20.0` in `@prisma/config` + global `npm` `tar@7.5.22`)       | **`23` `HIGH` (CLI-only container, not network-exposed)**                                         |
| `mediserve-ops:local` (**Debian OS**) | `25` findings                                                                       | **`9` upstream `no-fix` OS findings (`8 HIGH`, `1 CRITICAL`); `0` fixable remaining**             |

### Exposure & Mitigation Analysis

1. **Public Web Container (`mediserve-web`):** Contains **zero Node.js vulnerabilities**. Remaining `9` Debian Bookworm OS findings (`gzip@1.12-1`, `libacl1`, `libsystemd0`, `libtinfo6`, `libudev1`, `ncurses-*`, `perl-base`, `zlib1g@1:1.2.13.dfsg-1+deb12u1`) currently have `no-fix` upstream Debian patches; none expose unauthenticated MediServe attack paths, and base image rebuilds (`--pull`) will pick up upstream Debian patches immediately upon release.
2. **Operational CLI Container (`mediserve-ops`):** Runs only as an internal short-lived migration/CLI container or internal background DB worker (`reservation-worker`) with zero listening ports. `effect@3.20.0` (`GHSA-7589-6fvf-x4pw` ReDoS in `Schema.TemplateLiteral`) is pulled exclusively by `@prisma/config` during CLI schema/config loading and is unreachable from HTTP traffic.

---

## 3. Application Dependency Audit (`npm audit --omit=dev`)

- `npm audit --omit=dev` reports `3` `HIGH` findings in transitive `effect <=3.22.0` (`@prisma/config` -> `prisma@7.10.1`), which cannot be auto-fixed without breaking downgrade to `prisma@6.12.0` (`npm audit fix --force` intentionally avoided). Because `prisma` CLI is excluded from `runner` (`mediserve-web`), production HTTP request paths never load `effect`.
