# MediServe — Healthcare at Your Doorstep

Production-inspired academic full-stack medicine delivery platform designed with a clinical minimalist aesthetic, strict server-side prescription gating, and an AWS + Docker + Terraform engineering roadmap.

> **Current Phase:** **Milestone 0 (Frontend-First Foundation & Animated Homepage)**  
> **Data & Payment Notice:** All product data, delivery slots, and cart interactions in this preview use synthetic mock data. No real PHI, real prescriptions, or live payments are used.

---

## Architecture & Standards

- [PROJECT_PLAN.md](./PROJECT_PLAN.md) — System architecture, PostgreSQL/Prisma schema, API contracts, frontend-first milestone roadmap, and AWS/Terraform blueprint
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) — Color palette, typography (`Plus Jakarta Sans`, `Manrope`, `JetBrains Mono`), motion tokens, and component specification
- [AGENTS.md](./AGENTS.md) — Security invariants, code quality conventions, and DevOps guardrails

---

## Prerequisites

- **Node.js 24 LTS** (`24.x` — pinned in [.nvmrc](./.nvmrc))
- **npm 10+** (maintains `package-lock.json`)

```bash
nvm use 24
node -v   # v24.x
npm -v    # 10+ / 11+
```

---

## Local Development

```bash
# 1. Copy environment template
cp .env.example .env.local

# 2. Install dependencies
npm ci

# 3. Start development server
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000) for the storefront and [http://localhost:3000/api/health](http://localhost:3000/api/health) for the health probe.

---

## Verification & Quality Scripts

```bash
npm run lint          # ESLint checks
npm run format:check  # Prettier formatting check
npm run typecheck     # TypeScript strict mode check
npm run test          # Vitest unit tests
npm run test:e2e      # Playwright smoke & responsive browser tests
npm run build         # Production Next.js standalone build
```
