# MediServe — Healthcare at Your Doorstep

Production-inspired academic full-stack medicine delivery platform designed with an interactive 3D public showcase (`/`), animated authentication (`/login`, `/register`), light emerald clinical marketplace (`/shop`), strict server-side prescription gating, and an AWS + Docker + Terraform engineering roadmap.

> **Current Phase:** **Frontend-First Milestone 0 / 0.5 (3D Showcase, Auth & Demo Marketplace)**  
> **Data & Payment Notice:** All product data, demo navigation, and cart interactions use synthetic mock data. No real PHI, production authentication, or live payments are active.

---

## Architecture & Standards

- [PROJECT_PLAN.md](./PROJECT_PLAN.md) — System architecture, PostgreSQL/Prisma schema, API contracts, frontend-first milestone roadmap, and AWS/Terraform blueprint
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) — Three-theme color system (Midnight 3D Showcase, Split-Screen Glass Auth, Light Emerald Marketplace), typography, motion tokens, and component specification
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

Routes active in this phase:

- `/` — Interactive Three.js / React Three Fiber 3D brand showcase & GSAP ScrollTrigger storytelling
- `/login` & `/register` — Animated split-screen authentication UI with Zod validation & demo marketplace entry
- `/shop` — Light emerald clinical medicine marketplace with search suggestions, categories, wishlist & Cart Drawer
- `/api/health` — Non-sensitive health endpoint

---

## Verification & Quality Scripts

```bash
npm run lint          # ESLint checks
npm run format:check  # Prettier formatting check
npm run typecheck     # TypeScript strict mode check
npm run test          # Vitest unit tests
npm run test:e2e      # Playwright WebGL, scroll, auth, shop & responsive browser tests
npm run build         # Production Next.js build
```
