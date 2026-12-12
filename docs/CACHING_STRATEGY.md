# MediServe — Caching Policy & Privacy Boundaries

**Implementation:** [src/lib/cache.ts](../src/lib/cache.ts)  
**Target Topology:** Single-instance Node.js 24 LTS process (no Redis required for academic single-host milestone).

---

## 1. What IS Cached (Public / Non-Sensitive Only)

| Cache Key / Task                    | TTL                    | Invalidation Triggers                                                                                | Security Boundary                                                             |
| ----------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `catalogue:categories:active`       | `30 s`                 | Invalidated via tag `"catalogue:categories"` on `adminServerService` category/medicine create/update | Public active category metadata & active SKU counts only                      |
| `sync:admin-alerts` (debounce)      | `20 s`                 | Cleared via `clearSyncTask` on admin medicine/batch/settings updates                                 | Gates idempotent background notification inserts only; returns zero user data |
| `sync:pharmacist-alerts` (debounce) | `20 s`                 | Cleared via `clearSyncTask` on admin medicine/batch/settings updates                                 | Gates idempotent background notification inserts only; returns zero user data |
| `/api/product-assets/[...key]` HTTP | `1 year` (`immutable`) | Content-addressed UUID object keys per upload                                                        | Public product asset bucket ONLY (`mediserve-product-assets-dev`)             |

---

## 2. What MUST NEVER Be Cached

Every sensitive query bypasses the cache layer and executes directly against PostgreSQL with `Cache-Control: no-store`:

- Authenticated user sessions & `User.isActive` checks (`getOptionalActor()`).
- Private prescription documents (`/api/prescriptions/[id]/file`: `Cache-Control: private, no-store, max-age=0`).
- Customer shopping carts, wishlist items, delivery addresses, and checkout pricing (`Medicine.pricePaise` re-read fresh in `$transaction`).
- FEFO inventory availability during checkout reservation (`SELECT ... FOR UPDATE`), `Order` placement, `Prescription` approval/expiry validation, `Delivery` OTP verification (`deliveryPinHash`), and `CodSettlement` reconciliation.

Verified by integration suite [tests/integration/performance-cache-and-pool.test.ts](../tests/integration/performance-cache-and-pool.test.ts).
