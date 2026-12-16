# syntax=docker/dockerfile:1.7

# ==============================================================================
# MediServe — Production Multi-Stage Dockerfile (Node.js 24 LTS, Debian Slim)
# Provenance: docker.io/library/node:24-bookworm-slim (glibc + OpenSSL 3)
# Pinned multi-arch OCI digest (linux/amd64 + linux/arm64/v8) verified 2026-12-09
# ==============================================================================

FROM docker.io/library/node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Apply upstream Debian Bookworm security patches once across all downstream targets
# Include ca-certificates so TLS calls to AWS S3/HTTPS endpoints verify cleanly, and
# prepare a predictable read-only mount point for the AWS RDS global CA bundle.
RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /etc/ssl/rds \
 && chmod 0755 /etc/ssl/rds

# ------------------------------------------------------------------------------
# Stage 1: Deterministic Dependency Install & Prisma Client Generation
# ------------------------------------------------------------------------------
FROM base AS deps

COPY package.json package-lock.json ./
COPY prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY src/lib/db-tls.mjs ./src/lib/db-tls.mjs
COPY src/lib/seed-config.mjs ./src/lib/seed-config.mjs

# Package install scripts execute only allowlisted Prisma/esbuild setup (`allowScripts`)
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

# ------------------------------------------------------------------------------
# Stage 2: Next.js Standalone Production Build (No DB or runtime secrets needed)
# ------------------------------------------------------------------------------
FROM deps AS builder

ARG NEXT_PUBLIC_APP_NAME=MediServe
ARG NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000
ARG NEXT_PUBLIC_APP_MODE=full-stack

ENV NODE_ENV=production \
    NEXT_OUTPUT_STANDALONE=1 \
    NEXT_PUBLIC_APP_NAME=${NEXT_PUBLIC_APP_NAME} \
    NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL} \
    NEXT_PUBLIC_APP_MODE=${NEXT_PUBLIC_APP_MODE}

COPY next.config.ts postcss.config.mjs tsconfig.json ./
COPY prisma ./prisma
COPY public ./public
COPY src ./src

RUN npx prisma generate && npm run build

# ------------------------------------------------------------------------------
# Stage 3: Operational Target (Migrations, Seeding, Staff Provisioning, Worker)
# Dedicated image target keeps Prisma CLI, tsx, and seed scripts out of `runner`.
# ------------------------------------------------------------------------------
FROM deps AS ops

# Install openssl CLI/runtime for Prisma schema-engine libssl detection in ops/migrate container
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*

ARG VCS_REF=unknown
ARG BUILD_DATE=unknown

LABEL org.opencontainers.image.title="MediServe Ops" \
      org.opencontainers.image.description="MediServe Prisma migrations, staff provisioning, and reservation worker" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}"

ENV NODE_ENV=production \
    HOME=/tmp

COPY tsconfig.json package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
COPY src/data ./src/data
COPY src/lib ./src/lib
COPY src/services ./src/services
COPY src/types ./src/types
COPY --chown=root:root scripts ./scripts

# Remove test, lint, and WebGL/UI packages not required by Prisma migrations, provisioning, or checkout worker
RUN rm -rf \
      node_modules/three \
      node_modules/three-stdlib \
      node_modules/stats-gl \
      node_modules/hls.js \
      node_modules/@mediapipe \
      node_modules/@react-three \
      node_modules/lucide-react \
      node_modules/@playwright \
      node_modules/playwright \
      node_modules/playwright-core \
      node_modules/vitest \
      node_modules/@vitest \
      node_modules/jsdom \
      node_modules/prettier \
      node_modules/prettier-plugin-tailwindcss \
      node_modules/eslint \
      node_modules/eslint-config-next \
      node_modules/@eslint \
      node_modules/framer-motion \
      node_modules/motion \
      node_modules/gsap \
      node_modules/@gsap \
      node_modules/@fontsource \
      node_modules/@tailwindcss \
      node_modules/tailwindcss \
      node_modules/@types \
      node_modules/typescript

USER node

CMD ["npx", "prisma", "migrate", "status"]

# ------------------------------------------------------------------------------
# Stage 4: Hardened Production Web Runtime (`mediserve-web` standalone server)
# ------------------------------------------------------------------------------
FROM base AS runner

ARG VCS_REF=unknown
ARG BUILD_DATE=unknown

LABEL org.opencontainers.image.title="MediServe Web" \
      org.opencontainers.image.description="MediServe — Healthcare at Your Doorstep production web server" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}"

ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    HOME=/tmp

# Dedicated non-root runtime user (uid 1001) and removal of unused npm/corepack/yarn tooling
# (`server.js` runs directly via `node`; removing global npm eliminates node-tar CVEs from runtime).
RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs --home-dir /nonexistent --shell /usr/sbin/nologin mediserve \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn*

# Standalone server + traced runtime dependencies (Prisma, pg, bcryptjs, sharp, AWS SDK)
COPY --from=builder --chown=root:root /app/.next/standalone ./
COPY --from=builder --chown=root:root /app/.next/static ./.next/static
COPY --from=builder --chown=root:root /app/public ./public

# Next.js image optimization / ISR cache directory (only writable app path alongside /tmp)
RUN mkdir -p /app/.next/cache \
 && chown -R mediserve:nodejs /app/.next/cache \
 && chmod 0755 /app/.next/cache

USER mediserve

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/api/health/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "server.js"]
