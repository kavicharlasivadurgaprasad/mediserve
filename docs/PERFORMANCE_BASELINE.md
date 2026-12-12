# MediServe — Application Performance Baseline

**Captured:** `2026-12-12T10:06:09Z` – `2026-12-12T10:09:00Z` on Git checkpoint `fa541fb` (`next start` production build on `http://127.0.0.1:3130`)  
**Environment:** AMD Ryzen 3 3250U (dual-core, ~7.4 GiB system RAM), Ubuntu Linux x64, Node.js `v24.23.0`, PostgreSQL 16 + Chainguard MinIO in Docker Compose, headless Chromium with `--use-angle=swiftshader` (`1440x900` desktop viewport).  
**Measurement Note:** All metrics below are **laboratory measurements** collected by [scripts/perf-measure.mjs](../scripts/perf-measure.mjs) and [scripts/perf-load-test.mjs](../scripts/perf-load-test.mjs). Real-user CrUX field metrics are unavailable in local academic hosting, and standalone Google `lighthouse` / `k6` binaries are not installed in this environment (so Chromium CDP `Performance.getMetrics`, `PerformanceObserver` LCP/CLS/LongTasks, and Node `perf_hooks` concurrency benchmarks were used instead).

---

## 1. Initial Laboratory Web Vitals & Bundle Metrics (`fa541fb`)

| Route         | TTFB (ms) | FCP (ms) | LCP (ms)  | CLS | Long Tasks (count / total ms) | Script Decoded (KB) | Total Transfer (KB) | JS Heap (MB) | DOM Nodes | Three.js Chunk Loaded             |
| ------------- | --------- | -------- | --------- | --- | ----------------------------- | ------------------- | ------------------- | ------------ | --------- | --------------------------------- |
| `/`           | 214       | 968      | 968       | 0   | 5 / 9,096                     | 1,774.5             | 697.1               | 9.12         | 185       | Lazy on demand (`hero-3d-canvas`) |
| `/portal`     | 77        | 26,052\* | 26,052\*  | 0   | 0 / 0                         | 736.0               | 18.9                | 10.82        | 409       | `false`                           |
| `/shop`       | 89        | 1,760    | **5,232** | 0   | 3 / 284                       | 847.1               | 141.1               | 12.32        | 2,208     | `false`                           |
| `/medicines`  | 222       | 984      | 984       | 0   | 6 / 528                       | 760.9               | 61.5                | 17.39        | 3,358     | `false`                           |
| `/pharmacist` | 226       | 804      | 804       | 0   | 1 / 51                        | 747.1               | 45.1                | 10.14        | 1,048     | `false`                           |
| `/admin`      | 106       | 624      | 624       | 0   | 1 / 72                        | 745.2               | 33.7                | 10.20        | 972       | `false`                           |
| `/delivery`   | 91        | 524      | 524       | 0   | 0 / 0                         | 800.2               | 25.3                | 9.88         | 738       | `false`                           |

\* `/portal` navigation directly followed `/` in the same Chromium context while SwiftShader WebGL shader teardown/GPU work queued on the shared renderer process.

- **3D Rendering Baseline (`/`):** 45 frames avg frame time `696.79 ms` (`p95: 2233.2 ms`, `~1.4 FPS` under CPU SwiftShader WebGL software rasterization).
- **Repeated Navigation Memory Cycle (`/` -> `/portal` -> `/login` -> `/` x 3):** JS Heap grew from `10.82 MB` to `20.14 MB` (`+9.31 MB`, `1,027` DOM nodes).
- **Server Process Memory (`next start` PID 58602):** `~68.0 MB` initial RSS -> `~64.2 MB` post-load RSS; host `perf-load-test.mjs` runner RSS `126.7 MB`; static `.next/static` footprint `3.9 MB`; `public/images/` `848 KB`.

---

## 2. Baseline Database Query Plans (`EXPLAIN (ANALYZE, BUFFERS)`)

| Query Identifier                  | Execution Time (ms) | Planning Time (ms) | Shared Hit Blocks | Observation                                                        |
| --------------------------------- | ------------------- | ------------------ | ----------------- | ------------------------------------------------------------------ |
| `catalogue_active_medicines`      | 0.294               | 3.121              | 7                 | Indexed `Medicine` + `Category` join                               |
| `fefo_active_batches_near_expiry` | 0.120               | 1.069              | 4                 | Filtered without composite quarantine/expiry index                 |
| `orders_status_queue`             | 0.081               | 1.597              | 4                 | Lacked composite `(status, createdAt)` index                       |
| `audit_logs_recent`               | **0.939**           | 1.094              | **54**            | Sequentially scanned & sorted `AuditLog` without `createdAt` index |
| `delivery_partner_queue`          | 0.075               | 0.962              | 1                 | Uses `Delivery_status_idx`                                         |

---

## 3. Baseline Bottlenecks Identified

1. **`/shop` High LCP (`5,232 ms`):** Hero studio image (`hero-care-composition.webp`, `28 KB`) and `<h1>` were wrapped inside `<BlurFade trigger="mount">` (`opacity: 0` initial state + blur transition + `delay: 0.1`), delaying LCP paint until client Framer Motion hydration completed.
2. **Continuous React Re-renders During `/` Scroll (`LandingExperience`):** `setScrollPercent(Math.round(progress * 100))` triggered full React root re-renders on every scroll pixel event and mutated layout `width` instead of DOM refs.
3. **Heavy Redundant Physical/Transmission Shading in 3D Scene:** Tiny instanced granules, molecules, platform base, and rings used `meshPhysicalMaterial` (clearcoat shaders), plus oversized procedural textures (`2048x256` brand texture, `512x512` roughness/bump maps) and `transmissionResolutionScale = 0.72` / desktop `dpr = 1.5`.
4. **Global `<CartDrawer />` in Root Layout (`src/app/layout.tsx`):** Forced cart drawer and `useCartStore` JS to load on `/`, `/portal`, `/login`, `/register`, `/admin`, `/pharmacist`, and `/delivery`.
5. **Overview API Alert Sync Overhead:** `GET /api/admin/overview` (`150.1 ms` p50 at VU=5) and `GET /api/pharmacist/overview` (`158.4 ms` p50 at VU=5) executed full batch scans + `staffNotification.createMany` database writes on every read request.
6. **Uncached Public Category List & Unindexed Audit Feed:** `GET /api/categories` hit PostgreSQL on every call, `AuditLog` scanned `54` buffer pages due to no `createdAt` index, and `src/lib/db.ts` relied on an untuned default `PrismaPg` pool.
7. **Always-On Order Tracking Polling:** Customer `OrderDetailView` polled `/api/orders/[id]` every 12 seconds even when browser tabs were hidden.
