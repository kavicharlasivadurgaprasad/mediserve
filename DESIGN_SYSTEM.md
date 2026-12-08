# MediServe — UI/UX Design System & Component Specification

> **Brand:** MediServe — Healthcare at Your Doorstep  
> **Aesthetic Philosophy:** _Clinical Minimalism & Calm Trust_ — crisp editorial spacing, high-contrast midnight typography, restorative emerald & soft mint accents, tactile hairline borders, and restrained motion that respects accessibility.

---

## 1. Visual Design Principles

1. **Trust Over Flash:** Medical interfaces must feel dependable, calm, and legible. Avoid dark neon gradients, heavy drop shadows, floating blobs, or decorative clutter.
2. **Information Hierarchy:** Medicine cards and clinical queues prioritize _medicine name_, _generic composition + strength_, _Rx vs. OTC regulatory badge_, _stock availability_, and _price_ with unambiguous scannability.
3. **Generous Whitespace:** Maintain 24–32px internal card/panel padding and wide section gutters so dense clinical data (batch numbers, dosages, prescription queues) breathes cleanly.
4. **Restrained Glassmorphism:** Use subtle translucent frosted surfaces (`bg-white/80 backdrop-blur-md border-slate-200/70`) strictly for sticky navigation bars, floating checkout/cart summary bars, and overlay drawers.
5. **Accessible by Default:** WCAG 2.1 AA minimum (AAA targeted for body text), 44×44px minimum touch targets on mobile, visible focus rings (`2px solid #059669`), and full `prefers-reduced-motion` compliance.

---

## 2. Three-Theme Architecture & Color System

MediServe intentionally separates its visual atmosphere across its three core user journeys:

### Theme A: Public 3D Brand Showcase (`/`) — Midnight Clinical Immersion

Inspired by Apple product showcases and luxury pharmaceutical hardware:

- **Canvas:** Deep midnight green (`#031410` -> `#051B16`)
- **Surfaces:** Translucent smoked emerald glass (`rgba(6, 33, 26, 0.62)`, `backdrop-blur-xl`, `border: 1px solid rgba(110, 231, 183, 0.16)`)
- **Lighting & Accents:** Mint bioluminescent rim highlights (`#6EE7B7`, `#A7F3D0`), dark emerald (`#064E3B`), brushed silver (`#CBD5E1`)
- **Typography:** Soft clinical white (`#F8FAFC`) and muted sage-silver (`#94A3B8`)

### Theme B: Authentication Pages (`/login`, `/register`) — Split-Screen Clinical Glass

- **Left Stage:** Midnight green editorial showcase with subtle animated medical emblem/orbital accents
- **Right Form Surface:** Elevated crisp glass/surface card with smooth staggered field focus states, password visibility toggles, and clearly labeled academic demo entry to `/shop`

### Theme C: Post-Login Marketplace (`/shop` & Portals) — Light Emerald Clinical Clarity

### Brand & Surface Palette (Theme C)

| Token              | Hex       | Tailwind Role           | Usage                                                           |
| :----------------- | :-------- | :---------------------- | :-------------------------------------------------------------- |
| `--ms-bg-canvas`   | `#F8FAF9` | Canvas Background       | Global page off-white surface (soft clinical warmth)            |
| `--ms-bg-surface`  | `#FFFFFF` | Card / Panel Surface    | Product cards, checkout panels, clinical review cards           |
| `--ms-bg-subtle`   | `#F1F5F3` | Secondary Surface       | Table headers, filter wells, disabled inputs                    |
| `--ms-mint-50`     | `#ECFDF5` | Soft Mint Highlight     | Trust banners, active sidebar items, OTC/verified tint          |
| `--ms-mint-100`    | `#D1FAE5` | Soft Mint Border / Chip | Selected filter pills, subtle hover fills                       |
| `--ms-emerald-600` | `#059669` | Primary Brand Action    | Primary CTAs, active progress steps, focus rings                |
| `--ms-emerald-700` | `#047857` | Primary Hover / Text    | Button hover state, accessible emerald text on white (`5.48:1`) |
| `--ms-emerald-900` | `#064E3B` | Deep Clinical Accent    | Hero accent badges, high-contrast emerald headers               |
| `--ms-ink-900`     | `#0F172A` | Midnight Primary Text   | Headings, medicine titles, prices (`17.8:1` on `#F8FAF9`)       |
| `--ms-ink-600`     | `#475569` | Secondary Slate Text    | Generic names, pack sizes, metadata (`7.1:1` on `#FFFFFF`)      |
| `--ms-ink-400`     | `#94A3B8` | Muted Placeholder       | Input placeholders, disabled icons                              |
| `--ms-border`      | `#E2E8F0` | Hairline Divider        | `1px` crisp borders on cards, tables, and inputs                |

### Clinical & Order Semantic Status Tokens

| Status                              | Background | Text / Icon | Border    | Usage                                                          |
| :---------------------------------- | :--------- | :---------- | :-------- | :------------------------------------------------------------- |
| **Rx Required / Pending**           | `#FEF3C7`  | `#92400E`   | `#FDE68A` | `Rx Required` medicine badge, `PENDING_PHARMACIST_APPROVAL`    |
| **Approved / Verified / Delivered** | `#ECFDF5`  | `#047857`   | `#A7F3D0` | `Pharmacist Approved`, `CONFIRMED`, `DELIVERED`, In Stock      |
| **OTC / Safe Info**                 | `#EFF6FF`  | `#1D4ED8`   | `#BFDBFE` | `OTC` badge, `OUT_FOR_DELIVERY`, clinical info callouts        |
| **Rejected / Out of Stock / Alert** | `#FEF2F2`  | `#B91C1C`   | `#FECACA` | `REJECTED` prescription, `Out of Stock`, expired batch warning |

---

## 3. Typography System

Self-hosted via `@fontsource` + `next/font/local` for deterministic offline builds and zero layout shift (CLS = 0):

- **Display & UI Headings:** `Plus Jakarta Sans` (weights `500`, `600`, `700`) — geometric warmth with clean medical precision.
- **Body & Dense UI Data:** `Manrope` (weights `400`, `500`, `600`, `700`) — exceptional legibility at small sizes (`13px–16px`) and built-in numeric clarity.
- **Technical / Clinical Identifiers:** `JetBrains Mono` (weights `400`, `500`) — Order numbers (`MS-20261207-0042`), Prescription IDs, Batch numbers, 4-digit Delivery PINs.

### Type Scale & Rules

- **Hero Display (`H1`):** `clamp(2.25rem, 4vw, 3.5rem)` / `line-height: 1.1` / `tracking: -0.025em` / `Plus Jakarta Sans 700`
- **Page Title (`H2`):** `1.875rem (30px)` / `line-height: 1.2` / `tracking: -0.02em` / `Plus Jakarta Sans 700`
- **Section Heading (`H3`):** `1.25rem (20px)` / `line-height: 1.3` / `Plus Jakarta Sans 600`
- **Card Title (`H4`):** `1rem (16px)` / `line-height: 1.4` / `Plus Jakarta Sans 600`
- **Body Regular:** `0.9375rem (15px)` / `line-height: 1.6` / `Manrope 400`
- **Metadata / Caption:** `0.8125rem (13px)` / `line-height: 1.4` / `Manrope 500`
- **Numeric Discipline:** All prices (`₹245.00`), quantities, stock counts, and KPI counters MUST apply `tabular-nums` (`font-variant-numeric: tabular-nums`) so numbers never jitter during updates.

---

## 4. Layout, Spacing, Radii & Elevation

- **Container Widths:** `max-w-7xl (1280px)` centered with `px-4 sm:px-6 lg:px-8` gutters for storefront; full-bleed fluid `max-w-[1440px]` workspace for Pharmacist, Admin, and Delivery portals.
- **Spacing Scale:** Strict 4px/8px grid (`4, 8, 12, 16, 24, 32, 48, 64, 96px`).
- **Border Radius:**
  - Cards & Containers: `rounded-2xl` (`16px`)
  - Buttons, Inputs & Select Menus: `rounded-xl` (`12px`)
  - Status Badges & Filter Chips: `rounded-full` (`9999px`)
- **Elevation Hierarchy:**
  - Base Cards: `border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]`
  - Interactive Hover: `hover:border-emerald-300 hover:shadow-[0_8px_24px_-6px_rgba(5,150,105,0.12)] transition-all duration-200`
  - Drawers / Modals / Popovers: `shadow-[0_20px_50px_-12px_rgba(15,23,42,0.16)]`

---

## 5. Motion & Micro-Interaction Specification

Powered by **Motion for React (`motion/react`)** wrapped globally at the root layout with:

```tsx
<MotionConfig reducedMotion="user">
```

### Standard Motion Tokens

- **Clinical Spring (Drawers, Steppers, Modals):** `{ type: "spring", stiffness: 320, damping: 30, mass: 0.8 }`
- **Micro-Press (Buttons, Add-to-Cart):** `whileTap={{ scale: 0.98 }}`
- **Card Reveal (Catalogue Grid):** `initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}` with `duration: 0.28`, `ease: [0.22, 1, 0.36, 1]` and capped stagger (`<= 0.04s` per item, max 8 items staggered).
- **Reduced Motion Fallback:** When `prefers-reduced-motion: reduce` is active, positional translations (`y`, `x`, `scale`) collapse to instant or gentle opacity fades only.

---

## 6. Curated Component Library Mapping

To achieve startup-grade polish without visual bloat, third-party UI kits are mapped intentionally:

| Library           | Selected Components                                                                                                               | MediServe Usage                                                                                                                                                                                              |
| :---------------- | :-------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **shadcn/ui**     | `Button`, `Input`, `Select`, `Dialog`, `Sheet`, `Badge`, `Card`, `Table`, `Tabs`, `Command`, `DropdownMenu`, `Skeleton`, `Sonner` | Core accessible UI primitives across storefront, forms, slide-over cart, and role dashboards                                                                                                                 |
| **Magic UI**      | `BlurFade`, `NumberTicker`, `AnimatedList`, `BorderBeam`                                                                          | `BlurFade` for calm hero/section entrances; `NumberTicker` for Admin KPIs & savings; `AnimatedList` for live order/pharmacist queue items; `BorderBeam` subtly on the active Pharmacist Rx Verification card |
| **Aceternity UI** | `Spotlight` (subtle clinical mint radial accent), clean editorial split panels                                                    | Subtle ambient light on hero surface — avoiding repetitive bento grids or dark neon glow                                                                                                                     |
| **React Bits**    | `SplitText` / `CountUp`                                                                                                           | Subtle hero headline entrance (`SplitText` with reduced-motion guard) and operational metrics (`CountUp`)                                                                                                    |
| **Lucide React**  | `Pill`, `Stethoscope`, `ShieldCheck`, `FileCheck2`, `Truck`, `Clock`, `Heart`, `ShoppingBag`, `Search`, `AlertTriangle`           | Consistent 1.75px stroke iconography across all navigation, badges, and empty states                                                                                                                         |

---

## 7. Complete Page & Route Inventory

### Public, Auth & Customer Storefront

1. **`/` — Cinematic 3D Landing Page (Theme A):** Full-viewport interactive React Three Fiber WebGL scene (branded MediServe bottle, two-tone floating capsules, orbital platform, pointer parallax, drag rotation), GSAP cinematic intro (`Healthcare. Reimagined.`) with instant Login / Skip Intro controls, GSAP ScrollTrigger camera & composition storytelling across discovery, Rx verification, ordering, and delivery, plus WebGL fallback and reduced-motion mode.
2. **`/login` & `/register` — Animated Authentication (Theme B):** Cinematic split-screen layout with glass-inspired form controls, staggered Motion inputs, password visibility toggle, inline Zod validation, and an explicitly labeled Demo Marketplace preview entry to `/shop`.
3. **`/shop` — Post-Login Medicine Marketplace (Theme C):** Light emerald clinical storefront preserving search suggestions, therapeutic categories, interactive product cards with hover micro-interactions, animated wishlist controls, skeleton loading states, Cart Drawer, mobile navigation, and FAQ (no heavy WebGL scenes inside `/shop`).
4. **`/medicines` & `/medicines/[slug]` — Extended Catalogue & Detail (M1-FE):** Real-time debounced search, category chips, form-factor filter (`Tablet`, `Syrup`, `Inhaler`, etc.), `Rx` vs `OTC` toggle, live stock & nearest batch expiry indicator, dosage/side-effects accordion.
5. **`/cart` — Shopping Cart:** Itemized list, quantity steppers with live stock caps, Rx-required summary banner (notifying user that pharmacist approval is required prior to payment), subtotal & delivery fee breakdown, and clean empty-cart state.
6. **`/wishlist` — Saved Medicines:** Grid of wishlisted items with one-click Move to Cart, live stock badges, and empty state.
7. **`/prescriptions` — My Prescriptions:** Drag-and-drop PDF/JPG/PNG prescription uploader (`5 MB` limit), status tabs (`Pending`, `Approved`, `Rejected`), secure preview modal, pharmacist review notes, and explicit rejection alerts.
8. **`/checkout` — Guided Checkout (Pre-Payment Rx Gate):** Step 1: Delivery Address selector / inline new address form; Step 2: Prescription attachment & verification gate (mandatory for `Rx` carts — allows selecting an `APPROVED`, unexpired prescription to proceed to payment, or submitting a `PENDING` prescription into `AWAITING_PRESCRIPTION_APPROVAL` while blocking payment; `REJECTED` prescriptions are explicitly blocked); Step 3: Server-revalidated Order Summary & Razorpay Test Mode checkout trigger.
9. **`/orders` & `/orders/[id]` — Order History & Live Tracking:** Animated clinical timeline (`Rx Review` -> `Ready for Payment` -> `Confirmed` -> `Packing` -> `Out for Delivery` -> `Delivered`), itemized batch summary, "Pay Now" action once Pharmacist approves `AWAITING_PRESCRIPTION_APPROVAL` orders, 4-digit Delivery Confirmation PIN display, Cancel button (pre-packing), Invoice summary view.
10. **`/profile` — Customer Account:** Profile info & saved delivery addresses CRUD.

### Pharmacist Portal (`/pharmacist`)

12. **`/pharmacist` — Verification Queue:** Live counts (`Pending Review`, `Approved Today`, `Rejected`), priority-sorted prescription queue linked to awaiting orders.
13. **`/pharmacist/prescriptions/[id]` — Split-Screen Clinical Review:** Left pane: authenticated secure prescription image/PDF viewer with zoom/rotate controls; Right pane: linked order & `Rx` medicines list, patient/doctor metadata, clinical review checklist, `Approve` (with validity date) or `Reject` (with mandatory reason) triggering atomic order state transition.

### Administrator Portal (`/admin`)

14. **`/admin` — Executive Operations Dashboard:** Revenue (`NumberTicker`), Orders by status, Pending Rx alerts, Low-stock (`<= 10 units`) & Expiring-soon (`<= 30 days`) batch alerts.
15. **`/admin/inventory` — Medicine & Batch Management:** Searchable table, Create/Edit Medicine modal, Add/Adjust `InventoryBatch` (batch number, quantity, expiry date) with soft-deactivate support.
16. **`/admin/orders` — Order Fulfillment & Dispatch:** Filterable order table, pack status transition (`CONFIRMED -> PACKING`), assign `DeliveryPartner` dropdown (`PACKING -> ASSIGNED_FOR_DELIVERY`).
17. **`/admin/users` — User & Role Directory:** View users, toggle `isActive`, promote/update staff roles (`PHARMACIST`, `DELIVERY_PARTNER`, `ADMIN`) with audit logging.
18. **`/admin/audit-logs` — Compliance Audit Explorer:** Filterable read-only log of all security/clinical events (actor, role, action, entity, timestamp, metadata JSON drawer).

### Delivery Partner Portal (`/delivery`)

19. **`/delivery` — Assigned Deliveries Queue:** Active assignments (`ASSIGNED`, `PICKED_UP`, `IN_TRANSIT`) and completed history.
20. **`/delivery/[id]` — Dispatch & Handoff Detail:** Customer delivery address & contact summary, masked Rx privacy (delivery partner sees _order items/box status_, **never** private prescription medical images), status progression buttons, and 4-digit Customer PIN verification form to complete `DELIVERED`.

---

## 8. Reusable Component Inventory

- **Layout (`src/components/layout/`):** `Navbar`, `MobileBottomNav`, `Footer`, `PortalSidebar`, `RoleGuardBanner`, `MotionProvider`
- **Catalogue (`src/components/catalogue/`):** `MedicineCard`, `MedicineGrid`, `FilterSidebar`, `SearchBar`, `RxBadge`, `StockBadge`, `MedicineFormIllustration`
- **Cart & Wishlist (`src/components/cart/`):** `CartDrawer`, `CartItemRow`, `QuantityStepper`, `WishlistButton`, `OrderCostBreakdown`
- **Prescription (`src/components/prescription/`):** `RxUploadDropzone`, `RxStatusPill`, `RxSecureViewer` (zoom/pan/PDF embed via auth-gated endpoint), `RxReviewDecisionForm`
- **Checkout & Orders (`src/components/checkout/`, `src/components/orders/`):** `AddressCard`, `AddressFormDialog`, `RazorpayCheckoutButton`, `OrderStatusTimeline`, `DeliveryPinCard`
- **Admin & Data (`src/components/dashboard/`):** `KpiCard`, `DataTable`, `BatchExpiryTable`, `MedicineFormDialog`, `BatchFormDialog`, `AuditLogDrawer`

---

## 9. Healthcare Imagery & Responsive Standards

- **Imagery Strategy:** Use clean, custom vector medicine form-factor illustrations (Blister Pack, Amber Syrup Bottle, Metered Inhaler, Dropper, Sterile Vial, Capsule Strip) paired with curated high-contrast clinical photography in hero/category cards — zero broken external URLs, zero generic stock watermarks.
- **Responsive Breakpoints:**
  - Mobile (`< 640px`): Single-column product cards or compact 2-column grid, sticky bottom Checkout/Cart bar, collapsible filter Sheet.
  - Tablet (`640px – 1024px`): 2–3 column catalogue, slide-over PortalSidebar.
  - Desktop (`>= 1024px`): Persistent left filter/portal sidebar, 3–4 column catalogue, split-screen Pharmacist Rx review.
