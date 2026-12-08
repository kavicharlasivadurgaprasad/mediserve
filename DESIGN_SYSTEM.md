# MediServe — Unified Design System & Frontend Architecture

> **Brand:** MediServe — Healthcare at Your Doorstep  
> **Unified Theme:** Midnight Navy (`#080D19`) & Deep Navy (`#14243D`) across cinematic 3D hero and split-screen authentication, transitioning naturally into Mist White (`#EEF4F8`), Cloud White (`#F8FAFC`), Sapphire Blue (`#2563EB`), and Ice Blue (`#7DD3FC`) across customer storefront flows.

---

## 1. Visual Design Principles

1. **Cohesive Healthcare Identity:** Every public, authentication, and customer storefront route uses the same sapphire-blue healthcare palette and typography so the journey from `/` -> `/login` -> `/shop` feels like one unified product.
2. **Product-First Cinema on `/`:** Preserves the 5-scene scroll-driven WebGL showcase (`0.00–1.00`) without unrequested panels or marketing clutter.
3. **Mist & Cloud Depth on Customer Pages:** Rather than flat white emptiness, storefront pages use Mist White (`#EEF4F8`) canvases with elevated Cloud White (`#F8FAFC`) / `#FFFFFF` cards, soft sapphire shadows, and restrained ice-blue accents.
4. **Accessible & Reduced-Motion Safe:** Full `prefers-reduced-motion` support (`<MotionConfig reducedMotion="user">`), keyboard focus rings (`#2563EB` / `#7DD3FC`), and crisp typography contrast (`#0F172A` on light, `#F8FAFC` on midnight navy).

---

## 2. Unified Sapphire & Semantic Color Tokens

| Token                | Hex       | Role                  | Usage                                                     |
| :------------------- | :-------- | :-------------------- | :-------------------------------------------------------- |
| `--ms-midnight-navy` | `#080D19` | Dark Canvas           | Public 3D backdrop, auth left showcase, footer anchor     |
| `--ms-deep-navy`     | `#14243D` | Elevated Dark Surface | Auth glass card backdrop, 3D dark accents, hero cards     |
| `--ms-sapphire-600`  | `#2563EB` | Primary Brand Accent  | Primary buttons, focus rings, active filters, brand crest |
| `--ms-ice-blue`      | `#7DD3FC` | Luminous Highlight    | Auth focus glow, dark-surface highlights, subtle rims     |
| `--ms-mist-canvas`   | `#EEF4F8` | Storefront Canvas     | Customer marketplace and portal page background           |
| `--ms-cloud-white`   | `#F8FAFC` | Soft Neutral Card     | Elevated surface accents, secondary panels                |
| `--ms-ink-900`       | `#0F172A` | Primary Ink           | Headlines, medicine titles, prices (`tabular-nums`)       |

### Preserved Semantic Healthcare Status Tokens

| Status                             | Background | Text / Icon | Border    | Usage                                                   |
| :--------------------------------- | :--------- | :---------- | :-------- | :------------------------------------------------------ |
| **Rx Required / Pending Review**   | `#FEF3C7`  | `#92400E`   | `#FDE68A` | `Rx Required` badges, prescription review notices       |
| **Approved / Verified / Success**  | `#ECFDF5`  | `#047857`   | `#A7F3D0` | Pharmacist verified states, delivered orders            |
| **OTC / Active Care Info**         | `#E0F2FE`  | `#0369A1`   | `#BAE6FD` | `OTC Safe` badges, active order tracking highlights     |
| **Blocked / Out of Stock / Error** | `#FEF2F2`  | `#B91C1C`   | `#FECACA` | Validation alerts, rejected prescriptions, stock limits |

---

## 3. Typography System

Self-hosted via `@fontsource` + `next/font/local`:

- **Display Headings (`font-display`):** `Plus Jakarta Sans` (`500`, `600`, `700`)
- **UI & Clinical Copy (`font-sans`):** `Manrope` (`400`, `500`, `600`, `700`)
- **Codes & Prices (`font-mono`, `tabular-nums`):** `JetBrains Mono` (`400`, `500`)

---

## 4. Motion Choreography Guidelines

- **Auth (`/login`, `/register`):** Split-screen staggered entrance, subtle floating Sapphire clinical crest, animated input focus borders/rings, password visibility toggle, and loading feedback without WebGL overhead.
- **Customer Marketplace (`/shop` & routes):** Staggered page reveals (`BlurFade`, `SplitText`), animated category card elevation, `layoutId` spring pill switches (`All` / `OTC` / `Rx`), product card hover lift + tilt, spring wishlist heart toggle, `AnimatePresence` add-to-cart morphing, sliding cart drawer, animated search suggestions, and skeleton/empty states.
