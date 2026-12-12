# MediServe — Application Performance Optimization Report

**Milestone:** Pre-Containerization Application Performance Optimization & Resource Efficiency  
**Test Environment:** AMD Ryzen 3 3250U (dual-core), ~7.4 GiB RAM, Ubuntu x64, Node.js `v24.23.0`, PostgreSQL 16 + MinIO (Docker), production `next start -p 3130`.

---

## 1. Summary of Optimizations & Measured Before/After Impact

### Optimization 1: Customer `/shop` LCP Unblocking & Card Memoization

- **Original Problem:** `/shop` LCP measured `5,232 ms` because the hero `<h1>`, subtitle, and `/images/marketplace/hero-care-composition.webp` (`28 KB` WebP) were gated behind `<BlurFade>` (`opacity: 0` + blur filter) until client Framer Motion hydration; sibling `MedicineCard` items re-rendered together on any cart change.
- **Files Modified:** [hero-section.tsx](file:///home/rgukt/Music/medserve/src/components/home/hero-section.tsx), [medicine-card.tsx](file:///home/rgukt/Music/medserve/src/components/catalogue/medicine-card.tsx).
- **Optimization Implemented:** Removed `opacity: 0` blur wrapper from Hero `<h1>`, intro paragraph, and hero composition image, added `fetchPriority="high"` alongside `priority` (`sizes="(max-width: 1024px) 100vw, 560px"`), and wrapped `MedicineCard` in `React.memo`.
- **Before -> After Measurement:** `/shop` LCP dropped **`5,232 ms` -> `3,960 ms`** (**-24.3%**, saving `1.27 s`).
- **Regression Test:** [orders-cod.spec.ts](file:///home/rgukt/Music/medserve/tests/e2e/orders-cod.spec.ts) (`54.9s` passed), `tests/unit/*` (`42/42`).

### Optimization 2: Root Bundle Splitting (`CartDrawer` Relocated Out of `RootLayout`)

- **Original Problem:** Mounting `<CartDrawer />` inside global `RootLayout` forced cart drawer JS onto `/`, `/portal`, `/login`, `/register`, `/admin/**`, `/pharmacist/**`, and `/delivery/**`.
- **Files Modified:** [layout.tsx](file:///home/rgukt/Music/medserve/src/app/layout.tsx), [navbar.tsx](file:///home/rgukt/Music/medserve/src/components/layout/navbar.tsx).
- **Optimization Implemented:** Removed `<CartDrawer />` from `RootLayout` and dynamically loaded `CartDrawer` (`next/dynamic`, `ssr: false`) exclusively inside customer `<Navbar />`.
- **Before -> After Measurement (Decoded Script Bytes):**
  - `/portal`: `736.0 KB` -> **`656.4 KB`** (**-79.6 KB**)
  - `/admin`: `745.2 KB` -> **`678.6 KB`** (**-66.6 KB**)
  - `/pharmacist`: `747.1 KB` -> **`680.9 KB`** (**-66.2 KB**)
  - `/delivery`: `800.2 KB` -> **`733.0 KB`** (**-67.2 KB**)
  - `/admin` & `/medicines` Long Tasks dropped from `72 ms` / `528 ms` -> **`0 ms`**.
- **Regression Test:** `portal-auth-and-staff.spec.ts`, `orders-cod.spec.ts`.

### Optimization 3: 3D WebGL, Procedural Canvas & Scroll State Tuning

- **Original Problem:** Every scroll pixel on `/` triggered `setScrollPercent` (full React root re-render), instanced micro-particles & gateway rings ran `meshPhysicalMaterial` clearcoat shaders alongside the `transmission` crystal shell, procedural canvas textures were up to `2048x256`, and repeated navigation accumulated `+9.31 MB` heap.
- **Files Modified:** [landing-experience.tsx](file:///home/rgukt/Music/medserve/src/components/landing/landing-experience.tsx), [hero-3d-canvas.tsx](file:///home/rgukt/Music/medserve/src/components/landing/hero-3d-canvas.tsx), [mediserve-3d-rig.tsx](file:///home/rgukt/Music/medserve/src/components/landing/mediserve-3d-rig.tsx), [webgl.ts](file:///home/rgukt/Music/medserve/src/lib/webgl.ts).
- **Optimization Implemented:**
  - Replaced per-scroll `setState(scrollPercent)` with direct DOM ref (`progressBarRef`) updates and threshold-only `isPearlStage` toggle (`progress >= 0.8`), eliminating continuous React re-renders during scroll.
  - Tuned `dpr` (`[1, 1.25]` desktop / `[1, 1.15]` mobile), `transmissionResolutionScale` (`0.45` desktop / `0.32` mobile), disabled WebGL `stencil`, optimized geometry segments (`radialSegments = 40/28`, `domeSteps = 22`), switched micro-granules/molecules/platform/rings to `meshStandardMaterial` (preserving `meshPhysicalMaterial` transmission solely on the Sapphire Crystal upper capsule half), and scaled canvas texture generation (`1024x128` brand, `256x256` roughness/bump).
- **Before -> After Measurement:**
  - `/` script decoded: `1,774.5 KB` -> **`1,689.6 KB`** (`-84.9 KB`); long tasks total: `9,096 ms` (`8,330 ms` max) -> **`8,675 ms` (`7,423 ms` max)**.
  - 3x Navigation Memory Cycle (`/` -> `/portal` -> `/login` -> `/`): heap delta dropped **`+9.31 MB` (`1,027` DOM nodes) -> `+2.04 MB` (`816` DOM nodes)** (**-78.1% retained heap growth**).
  - Software SwiftShader FPS remained `1.4 FPS` (`~723 ms/frame`) because `transmission: 0.9` requires an off-screen FBO pass in CPU rasterization; preserved intentionally to keep approved Sapphire Crystal refraction intact (`docs/PERFORMANCE_REPORT.md` limitation documented).
- **Regression Test:** `homepage.spec.ts` (`6/6` passed: `/api/health`, reduced motion, `1440px`/`1024px`/`768px`/`390px` horizontal overflow checks) + visual check of [scene-00-390.png](file:///home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11/scratch/scene-00-390.png).

### Optimization 4: PostgreSQL Connection Pool & Composite Indexes

- **Original Problem:** `src/lib/db.ts` relied on an implicit `pg.Pool` without bounds/timeouts, and `AuditLog`, `Order`, `InventoryBatch`, and `Delivery` lacked composite sort/filter indexes (`audit_logs_recent` scanned `54` pages).
- **Files Modified:** [db.ts](file:///home/rgukt/Music/medserve/src/lib/db.ts), [env.ts](file:///home/rgukt/Music/medserve/src/lib/env.ts), [.env.example](file:///home/rgukt/Music/medserve/.env.example), [schema.prisma](file:///home/rgukt/Music/medserve/prisma/schema.prisma), [20261212160000_add_performance_indexes/migration.sql](file:///home/rgukt/Music/medserve/prisma/migrations/20261212160000_add_performance_indexes/migration.sql).
- **Optimization Implemented:** Explicit singleton `pg.Pool` (`max: PG_POOL_MAX ?? 10`, `min: 0`, `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 5_000`, `allowExitOnIdle: true`) plus 5 non-destructive composite indexes.
- **Before -> After Measurement (`EXPLAIN (ANALYZE, BUFFERS)`):**
  - `audit_logs_recent`: `0.939 ms` / **`54` buffer hits** -> **`0.404 ms`** / **`5` buffer hits** (**-57.0% execution time**, **-90.7% page reads**).
  - `orders_status_queue`: `0.081 ms` -> **`0.072 ms`**.
  - `delivery_partner_queue`: `0.075 ms` -> **`0.071 ms`** (`1` buffer hit).

### Optimization 5: Tag-Invalidatable Public Category Cache & Dashboard Sync Debouncing

- **Original Problem:** Public category queries hit PostgreSQL on every request, while Admin & Pharmacist overview endpoints ran full inventory alert scans & `staffNotification.createMany` writes on every `GET`.
- **Files Modified:** [cache.ts](file:///home/rgukt/Music/medserve/src/lib/cache.ts), [catalogue.server.ts](file:///home/rgukt/Music/medserve/src/services/catalogue.server.ts), [admin.server.ts](file:///home/rgukt/Music/medserve/src/services/admin.server.ts), [pharmacist.server.ts](file:///home/rgukt/Music/medserve/src/services/pharmacist.server.ts).
- **Optimization Implemented:** Added `30s` TTL `catalogue:categories` cache invalidated atomically on Admin category/medicine mutations; added `20s` alert-sync debouncing (`shouldRunSyncTask`) cleared immediately on Admin inventory/medicine/batch writes.
- **Before -> After Measurement:**
  - `GET /api/categories` (`VU=5`): `196.5 RPS` (`p95: 69.8 ms`) -> **`292.4 RPS` (`p95: 19.1 ms`, +48.8% RPS, -72.6% p95)**.
  - `GET /api/categories` (`VU=20`): `270.1 RPS` (`p95: 91.2 ms`) -> **`356.6 RPS` (`p95: 67.1 ms`, +32.0% RPS)**.
  - `GET /api/admin/overview` (`VU=5`): `32.0 RPS` (`p50: 150.1 ms, p95: 166.1 ms`) -> **`48.4 RPS` (`p50: 91.0 ms, p95: 129.8 ms`, +51.3% RPS)**.
  - `GET /api/pharmacist/overview` (`VU=5`): `30.0 RPS` (`p50: 158.4 ms, p95: 214.6 ms`) -> **`44.4 RPS` (`p50: 108.4 ms, p95: 126.5 ms`, +48.0% RPS)**.
- **Regression Test:** [performance-cache-and-pool.test.ts](file:///home/rgukt/Music/medserve/tests/integration/performance-cache-and-pool.test.ts).

### Optimization 6: Visibility-Aware Customer Order Tracking Polling

- **Original Problem:** Customer order detail page polled `/api/orders/[id]` every 12 seconds even in background/hidden tabs.
- **Files Modified:** [order-detail-view.tsx](file:///home/rgukt/Music/medserve/src/components/customer/order-detail-view.tsx).
- **Optimization Implemented:** Added `document.visibilityState === "visible"` check + `visibilitychange` listener and adjusted interval to `15,000 ms`, halting background-tab polling completely.

---

## 2. Image, Font & Stylesheet Verification

- **Product & Category Images:** All 35 medicine product renders (`public/images/medicines/*.webp`), 8 category renders (`public/images/categories/*.webp`, `120 KB` total), and 2 storefront banners (`68 KB` total; `848 KB` total across `public/images/`) use compressed WebP with responsive `sizes` and `loading="lazy"` below the fold, avoiding duplicate assets and layout shift (`CLS = 0` on every measured route).
- **Fonts & CSS:** Plus Jakarta Sans, Manrope, and JetBrains Mono are loaded via self-hosted `@fontsource` `.woff2` files using `next/font/local` with `display: "swap"` (`layout.tsx`), producing zero external Google Fonts network requests and `CLS = 0`.

---

## 3. Remaining Limitations & Cloud Deployment Recommendations

1. **`/shop` LCP Above `2.5s` Goal on Dual-Core CPU (`3,960 ms`):** Reduced by `1.27 s`, yet hydrating the full 35-item storefront DOM (`2,199` nodes) + `MotionConfig` + header search/cart controls on an already-busy dual-core host causes React hydration to settle near ~`3.9s` in headless Chromium. Further reducing initial serialized `/shop` medicine payload (e.g., splitting featured 8 items from secondary carousels) can lower `/shop` LCP cleanly under `2.5s` if needed.
2. **SwiftShader Software WebGL FPS (`~1.4 FPS`):** Headless Chromium without hardware GPU acceleration rasterizes `MeshPhysicalMaterial` transmission passes on CPU (`~723 ms/frame`); hardware GPUs render smoothly at native refresh rate, while non-WebGL / `prefers-reduced-motion` devices fall back automatically via [webgl-fallback.tsx](file:///home/rgukt/Music/medserve/src/components/landing/webgl-fallback.tsx).
3. **Production Container / AWS RDS Tuning:** Set `PG_POOL_MAX=10` (or `5` per ECS/EC2 worker when scaling multiple Node replicas) behind RDS connection limits (`max_connections`), keep `AUTH_SECRET >= 32` chars and dedicated `DELIVERY_OTP_SECRET`, and replace in-memory `src/lib/cache.ts` + `src/lib/rate-limit.ts` with Redis when scaling past a single EC2 instance.
