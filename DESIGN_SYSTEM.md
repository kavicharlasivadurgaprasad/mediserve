# MediServe — UI/UX Design System & Component Specification (Sapphire Crystal Experience)

> **Brand:** MediServe — Healthcare at Your Doorstep  
> **Creative Direction:** **Sapphire Crystal Experience (Concept D Refined)** — dark midnight-sapphire studio opening transitioning seamlessly on scroll into a bright Pearl White healthcare environment, featuring an independent polished-titanium and sapphire-crystal pharmaceutical capsule.

---

## 1. Visual Design Principles

1. **Product-First Cinema:** The public landing page treats the MediServe capsule as precision medical hardware—no surrounding decorative clutter, no cartoonish primitives, and no excessive neon/bloom.
2. **Dark-to-Pearl Narrative Arc:** Opens in atmospheric Midnight Black-Blue (`#080D19`) with sculpted Ice Blue (`#7DD3FC`) rim reflections, then transitions smoothly on scroll into luminous Pearl White (`#F8FAFC`) as the capsule opens and particles form the MediServe healthcare cross.
3. **Typography & Clarity:** `Plus Jakarta Sans` headlines (`"Care. Reimagined."`) paired with `Manrope` supporting copy (`"The future of care. Within your reach."`) and `JetBrains Mono` clinical identifiers.
4. **AMD Ryzen 3 3250U Performance Target:** Baked `PMREM` studio lighting, single-draw-call `InstancedMesh` particles (`<= 100` desktop / `<= 52` mobile), capped DPR (`[1, 1.5]` desktop / `[1, 1.25]` mobile), offscreen/hidden tab pausing, and zero expensive post-processing passes.
5. **Accessible by Default:** Full `prefers-reduced-motion` compliance, crisp WebGL fallback, and immediately accessible `Login` and `Get Started` controls.

---

## 2. Color System & Semantic Tokens

| Token                  | Hex       | Role                   | Usage                                                        |
| :--------------------- | :-------- | :--------------------- | :----------------------------------------------------------- |
| `--ms-midnight-blue`   | `#080D19` | Opening Studio Canvas  | Dark atmospheric hero backdrop & initial fog                 |
| `--ms-deep-navy`       | `#14243D` | Metallic / Secondary   | Titanium capsule tint, plinth base, atmospheric horizon glow |
| `--ms-sapphire-blue`   | `#2563EB` | Primary Crystal Accent | Sapphire crystal glass, primary CTAs, concentric ring glow   |
| `--ms-ice-blue`        | `#7DD3FC` | Specular / Rim Light   | Light sweep, illuminated center seam ring, cross particles   |
| `--ms-titanium-silver` | `#E2E8F0` | Metallic Trim          | Brushed branding, platform bevels, subtle glass borders      |
| `--ms-pearl-white`     | `#F8FAFC` | Finale Studio Canvas   | Scroll finale backdrop, pearl particles, light-stage text    |

### Clinical & Order Semantic Status Tokens (Preserved for Marketplace & Portals)

| Status                              | Background | Text / Icon | Border    | Usage                                                          |
| :---------------------------------- | :--------- | :---------- | :-------- | :------------------------------------------------------------- |
| **Rx Required / Pending**           | `#FEF3C7`  | `#92400E`   | `#FDE68A` | `Rx Required` medicine badge, `AWAITING_PRESCRIPTION_APPROVAL` |
| **Approved / Verified / Delivered** | `#ECFDF5`  | `#047857`   | `#A7F3D0` | `Pharmacist Approved`, `CONFIRMED`, `DELIVERED`                |
| **OTC / Clinical Info**             | `#E0F2FE`  | `#0369A1`   | `#BAE6FD` | `OTC` badge, `OUT_FOR_DELIVERY`, verification callouts         |
| **Rejected / Out of Stock / Alert** | `#FEF2F2`  | `#B91C1C`   | `#FECACA` | `REJECTED` prescription, `Out of Stock`, expired batch         |

---

## 3. Typography System

Self-hosted via `@fontsource` + `next/font/local` for deterministic offline builds and zero layout shift (CLS = 0):

- **Display & UI Headings:** `Plus Jakarta Sans` (`500`, `600`, `700`)
- **Body & Clinical UI:** `Manrope` (`400`, `500`, `600`, `700`)
- **Technical Identifiers:** `JetBrains Mono` (`400`, `500`)

---

## 4. 10-Step Sapphire Crystal Choreography

1. Opening dark Midnight Black-Blue (`#080D19`) atmosphere.
2. Cinematic spotlight reveal onto the floating capsule.
3. Controlled Ice Blue light sweep gliding across the polished titanium surface (`MediServe` branding).
4. Smooth capsule levitation above the stepped circular platform with concentric rings.
5. Smooth camera approach and subtle orbital sweep.
6. Pointer-responsive depth parallax + interactive drag rotation.
7. Scroll-controlled horizontal rotation and smooth separation of independent Titanium & Sapphire Crystal halves.
8. Luminous Sapphire Blue, Ice Blue, and Pearl White interior particles emerging into formation.
9. Coordinated assembly into a 3D MediServe Healthcare Cross (`+`) between the open capsule halves.
10. Smooth scroll-linked environment transition from `#080D19` dark sapphire to `#F8FAFC` Pearl White.
