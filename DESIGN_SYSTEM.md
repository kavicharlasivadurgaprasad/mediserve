# MediServe — UI/UX Design System & Component Specification (Concept D)

> **Brand:** MediServe — Healthcare. Beautifully simplified.  
> **Creative Direction:** **Concept D — Apple-Inspired Healthcare** — bright Pearl White studio stages, Cloud White architectural depth, Soft Sky Blue translucent glass materials, Ocean Blue precision accents, Midnight Slate typography, and choreographed 3D storytelling.

---

## 1. Visual Design Principles

1. **Bright Studio Clarity:** Public and authenticated healthcare experiences live in luminous Pearl White (`#FFFFFF`) and Cloud White (`#F1F5F9`) environments — zero dark themes, zero neon glows, and zero cluttered AI-template grids.
2. **Restrained Physicality:** 3D materials use physically based frosted glass, translucent sky-blue polymers, porcelain white ceramics, and subtle brushed silver with soft studio softbox reflections and contact shadows.
3. **Typography & Whitespace:** `Plus Jakarta Sans` display headlines paired with `Manrope` body copy (`tabular-nums` on metrics/prices) surrounded by generous studio whitespace.
4. **Performance-First Motion:** Designed for smooth 60fps execution on ordinary laptops (target baseline: AMD Ryzen 3 3250U) using baked studio `PMREM` lighting, instanced particles, capped DPR, offscreen pausing, and full `prefers-reduced-motion` support.
5. **Accessible by Default:** WCAG 2.1 AA+ contrast (`#0F172A` on `#FFFFFF` / `#F1F5F9`), `>= 44px` touch targets, keyboard navigation, and immediate Login / Get Started controls regardless of WebGL status.

---

## 2. Color System & Semantic Tokens (Concept D)

| Token                 | Hex                      | Role                   | Usage                                                              |
| :-------------------- | :----------------------- | :--------------------- | :----------------------------------------------------------------- |
| `--ms-pearl-white`    | `#FFFFFF`                | Primary Studio Surface | Hero backdrop, cards, porcelain capsule body, elevated panels      |
| `--ms-cloud-white`    | `#F1F5F9`                | Secondary Surface      | Studio floor gradient, subtle containers, table headers            |
| `--ms-sky-blue`       | `#BAE6FD`                | Translucent Accent     | Frosted glass capsule dome, particle highlights, soft pill tints   |
| `--ms-ocean-blue`     | `#0284C7`                | Primary Brand Action   | Primary CTAs, active focus rings, headline emphasis, particle core |
| `--ms-ocean-hover`    | `#0369A1`                | Hover / Active CTA     | Button hover state, high-contrast links (`5.8:1` on white)         |
| `--ms-midnight-slate` | `#0F172A`                | Primary Typography     | Display headlines, card titles, prices (`18.1:1` on `#FFFFFF`)     |
| `--ms-slate-600`      | `#475569`                | Secondary Typography   | Supporting descriptions, generic salt names, metadata              |
| `--ms-border-glass`   | `rgba(148,163,184,0.28)` | Frosted Hairline       | Translucent glass cards (`bg-white/75 backdrop-blur-xl`)           |

### Clinical & Order Semantic Status Tokens (Preserved for Marketplace & Portals)

| Status                              | Background | Text / Icon | Border    | Usage                                                          |
| :---------------------------------- | :--------- | :---------- | :-------- | :------------------------------------------------------------- |
| **Rx Required / Pending**           | `#FEF3C7`  | `#92400E`   | `#FDE68A` | `Rx Required` medicine badge, `AWAITING_PRESCRIPTION_APPROVAL` |
| **Approved / Verified / Delivered** | `#ECFDF5`  | `#047857`   | `#A7F3D0` | `Pharmacist Approved`, `CONFIRMED`, `DELIVERED`                |
| **OTC / Clinical Info**             | `#E0F2FE`  | `#0369A1`   | `#BAE6FD` | `OTC` badge, `OUT_FOR_DELIVERY`, studio verification pills     |
| **Rejected / Out of Stock / Alert** | `#FEF2F2`  | `#B91C1C`   | `#FECACA` | `REJECTED` prescription, `Out of Stock`, expired batch         |

---

## 3. Typography System

Self-hosted via `@fontsource` + `next/font/local` for deterministic offline builds and zero layout shift (CLS = 0):

- **Display & UI Headings:** `Plus Jakarta Sans` (`500`, `600`, `700`)
- **Body & Clinical UI:** `Manrope` (`400`, `500`, `600`, `700`)
- **Technical Identifiers:** `JetBrains Mono` (`400`, `500`)

### Type Scale

- **Hero Display (`H1`):** `clamp(2.5rem, 4.8vw, 4.25rem)` / `line-height: 1.06` / `tracking: -0.03em` / `Plus Jakarta Sans 700`
- **Chapter Title (`H2`):** `clamp(1.875rem, 3vw, 2.75rem)` / `line-height: 1.14` / `tracking: -0.02em`
- **Body Lead:** `1.0625rem (17px)` / `line-height: 1.6` / `Manrope 400`
- **Numeric Discipline:** `tabular-nums` on all prices, counts, and metrics.

---

## 4. 3D Storytelling Architecture (Concept D)

### Implemented in Current Iteration

1. **Scene 1 — A New Dimension of Care (`/` Hero):**
   - Bright Pearl/Cloud White studio (`#FFFFFF` -> `#F1F5F9`), baked `PMREM` softbox lighting, circular brushed-silver & white platform, giant translucent Sky Blue & Porcelain White custom-lathe pharmaceutical capsule, soft radial contact shadow, pointer-responsive camera parallax, _"Healthcare. Beautifully simplified."_, _"A smarter way to experience everyday care."_, animated scroll indicator, and immediate Login / Get Started CTAs.
2. **Scene 2 — Discover What's Inside (`/` Scroll Chapter):**
   - Reversible GSAP `ScrollTrigger` scrub choreography: camera approaches smoothly, capsule rotates into horizontal composition, upper frosted sky-blue dome and lower pearl body separate smoothly to reveal stepped locking lip, and instanced Ocean Blue + Pearl White clinical particles emerge into an orbital wave formation alongside staggered healthcare messages.

### Extensible Future Scenes (Planned — Awaiting Scenes 1–2 Approval)

3. **Scene 3 — Studio Showcase:** Premium healthcare products emerging in a bright studio display.
4. **Scene 4 — Miniature Pharmacy:** Healthcare items entering a branded MediServe parcel.
5. **Scene 5 — City Delivery:** Blue-and-white miniature city with animated delivery scooter.
6. **Scene 6 — Doorstep Arrival:** Package opens to reveal the final Get Started transition.

### Post-Approval Alignment

- **`/login` & `/register`:** Bright Pearl White & Soft Sky Blue frosted-glass split-screen authentication (planned after Scenes 1–2 approval).
- **`/shop` & Role Portals:** Apple-inspired bright white & ocean-blue healthcare marketplace without heavy WebGL scenes inside shopping views.
