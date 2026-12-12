# MediServe — Controlled Local Load Test Report

**Script:** [scripts/perf-load-test.mjs](../scripts/perf-load-test.mjs)  
**Environment:** Production `next start -p 3130`, AMD Ryzen 3 3250U (dual-core, ~7.4 GiB RAM), PostgreSQL 16 (`PG_POOL_MAX=10`).  
**Compliance:** Tested strictly against local synthetic fixtures with security rate limiting intact (`0` bypassed controls).

---

## 1. Public Endpoints (`VU = 1, 5, 10, 20`) — Before vs. After

| Endpoint & Concurrency                                   | Before RPS | After RPS | Before p50 (ms) | After p50 (ms) | Before p95 (ms) | After p95 (ms) | Error Rate |
| -------------------------------------------------------- | ---------- | --------- | --------------- | -------------- | --------------- | -------------- | ---------- |
| `GET /api/categories` (`VU=1`)                           | 43.9       | **45.8**  | 10.7            | **7.4**        | 71.9            | 79.4           | 0.00%      |
| `GET /api/categories` (`VU=5`)                           | 196.5      | **292.4** | 17.3            | **15.9**       | 69.8            | **19.1**       | 0.00%      |
| `GET /api/categories` (`VU=10`)                          | 200.8      | **296.3** | 45.7            | **35.1**       | 68.3            | **38.5**       | 0.00%      |
| `GET /api/categories` (`VU=20`)                          | 270.1      | **356.6** | 70.9            | **56.9**       | 91.2            | **67.1**       | 0.00%      |
| `GET /api/medicines?page=1&pageSize=12` (`VU=1`)         | 47.5       | **48.2**  | 12.7            | 15.0           | 46.9            | **43.4**       | 0.00%      |
| `GET /api/medicines?page=1&pageSize=12` (`VU=10`)        | 138.1      | 129.2     | 70.6            | 77.3           | 93.0            | **87.4**       | 0.00%      |
| `GET /api/medicines?page=1&pageSize=12` (`VU=20`)        | 140.2      | 137.5     | 134.3           | 139.4          | 187.3           | 200.3          | 0.00%      |
| `GET /api/medicines?search=Paracetamol` (`VU=5`)         | 119.6      | **121.7** | 43.7            | **39.7**       | 47.7            | 55.2           | 0.00%      |
| `GET /api/medicines?search=Paracetamol` (`VU=20`)        | 162.6      | 147.0     | 113.9           | 127.7          | 168.5           | 199.2          | 0.00%      |
| `GET /api/medicines/calciwell-d3-60k-softgels` (`VU=5`)  | 95.6       | **103.7** | 49.7            | **47.5**       | 67.1            | **58.0**       | 0.00%      |
| `GET /api/medicines/calciwell-d3-60k-softgels` (`VU=20`) | 140.6      | 136.0     | 138.6           | 142.8          | 165.3           | 174.0          | 0.00%      |

---

## 2. Authenticated Role Endpoints (`VU = 1, 5`) — Before vs. After

| Endpoint & Concurrency                             | Before RPS | After RPS | Before p50 (ms) | After p50 (ms) | Before p95 (ms) | After p95 (ms) | Error Rate |
| -------------------------------------------------- | ---------- | --------- | --------------- | -------------- | --------------- | -------------- | ---------- |
| `GET /api/orders` (`Customer VU=5`)                | 122.1      | **135.9** | 38.9            | **35.1**       | 48.9            | **41.0**       | 0.00%      |
| `GET /api/cart/eligibility` (`Customer VU=5`)      | 92.2       | **110.1** | 44.3            | 45.2           | 84.6            | **51.3**       | 0.00%      |
| `GET /api/pharmacist/overview` (`Pharmacist VU=1`) | 15.2       | **16.1**  | 53.0            | **44.8**       | 91.8            | 102.5          | 0.00%      |
| `GET /api/pharmacist/overview` (`Pharmacist VU=5`) | 30.0       | **44.4**  | 158.4           | **108.4**      | 214.6           | **126.5**      | 0.00%      |
| `GET /api/admin/overview` (`Admin VU=1`)           | 16.6       | **22.7**  | 48.9            | **24.5**       | 86.1            | **83.9**       | 0.00%      |
| `GET /api/admin/overview` (`Admin VU=5`)           | 32.0       | **48.4**  | 150.1           | **91.0**       | 166.1           | **129.8**      | 0.00%      |

---

## 3. Resource Telemetry Under Load

- **Next.js Server RSS (`next start`):** `69.5 MB` start (`PID 68003`) -> `65.5 MB` steady-state RSS after all 24 load stages (`0.3%` idle CPU after test).
- **Load Driver RSS:** `133.7 MB`.
- **PostgreSQL Active Connections:** `1` active / `21` total backend connections across pooled Next.js + client sessions (bounded via `PG_POOL_MAX=10`).
- **Observed Error Rate Across All Stages:** `0 / 888` failed HTTP requests (`0.00%`).
