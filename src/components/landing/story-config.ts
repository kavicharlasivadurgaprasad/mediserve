export type StorySceneId =
  | "scene-1-care"
  | "scene-2-inside"
  | "scene-3-studio-showcase"
  | "scene-4-miniature-pharmacy"
  | "scene-5-city-delivery"
  | "scene-6-doorstep-arrival";

export interface StorySceneDefinition {
  id: StorySceneId;
  order: number;
  title: string;
  subtitle: string;
  active: boolean;
}

export const CONCEPT_D_STORY_REGISTRY: StorySceneDefinition[] = [
  {
    id: "scene-1-care",
    order: 1,
    title: "A New Dimension of Care",
    subtitle: "Healthcare. Beautifully simplified.",
    active: true,
  },
  {
    id: "scene-2-inside",
    order: 2,
    title: "Discover What's Inside",
    subtitle: "Scroll-controlled capsule separation and clinical particle choreography.",
    active: true,
  },
  {
    id: "scene-3-studio-showcase",
    order: 3,
    title: "Studio Product Showcase",
    subtitle: "Premium healthcare products emerging in a bright studio environment.",
    active: false,
  },
  {
    id: "scene-4-miniature-pharmacy",
    order: 4,
    title: "Miniature Pharmacy",
    subtitle: "Verified formulations entering a branded MediServe parcel.",
    active: false,
  },
  {
    id: "scene-5-city-delivery",
    order: 5,
    title: "Blue-and-White City Delivery",
    subtitle: "Animated delivery scooter navigating toward a residential hub.",
    active: false,
  },
  {
    id: "scene-6-doorstep-arrival",
    order: 6,
    title: "Doorstep Reveal",
    subtitle: "Final doorstep arrival with authenticated pharmacy handoff.",
    active: false,
  },
];

/**
 * Mandatory 5-scene scroll boundaries for the Sapphire Crystal cinematic sequence.
 */
export type FiveSceneKey =
  "emergence" | "levitation" | "transformation" | "formation" | "healthcare-reveal";

export interface FiveSceneSpec {
  key: FiveSceneKey;
  index: number;
  label: string;
  start: number;
  end: number;
}

export const SAPPHIRE_5_SCENES: FiveSceneSpec[] = [
  { key: "emergence", index: 1, label: "Emergence", start: 0.0, end: 0.15 },
  { key: "levitation", index: 2, label: "Levitation", start: 0.15, end: 0.35 },
  { key: "transformation", index: 3, label: "Transformation", start: 0.35, end: 0.6 },
  { key: "formation", index: 4, label: "Formation", start: 0.6, end: 0.8 },
  { key: "healthcare-reveal", index: 5, label: "Healthcare Reveal", start: 0.8, end: 1.0 },
];

export interface CameraKeyframePose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function smoothstep01(x: number, edge0: number, edge1: number): number {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPose(a: CameraKeyframePose, b: CameraKeyframePose, t: number): CameraKeyframePose {
  return {
    position: [
      lerp(a.position[0], b.position[0], t),
      lerp(a.position[1], b.position[1], t),
      lerp(a.position[2], b.position[2], t),
    ],
    target: [
      lerp(a.target[0], b.target[0], t),
      lerp(a.target[1], b.target[1], t),
      lerp(a.target[2], b.target[2], t),
    ],
    fov: lerp(a.fov, b.fov, t),
  };
}

/**
 * Computes active scene metadata from normalized scroll progress [0..1].
 */
export function getActiveSapphireScene(progress: number): FiveSceneSpec {
  const p = clamp01(progress);
  for (let i = SAPPHIRE_5_SCENES.length - 1; i >= 0; i--) {
    const s = SAPPHIRE_5_SCENES[i]!;
    if (p >= s.start) return s;
  }
  return SAPPHIRE_5_SCENES[0]!;
}

/**
 * Explicit camera keyframes across all 5 scenes:
 * - 0.00: Macro close-up of brushed titanium & sapphire surface (light sweep)
 * - 0.15: Pullback revealing complete horizontal/angled capsule + "Care. Reimagined."
 * - 0.30: Elevated orbital angle around levitating capsule & circular rings
 * - 0.48: Close-up exploded view as halves separate & crystal particles flow out
 * - 0.72: Focused framing on radiant 3D Healthcare Cross (+) over sapphire floor grid
 * - 0.92..1.00: Bright Pearl White healthcare product reveal (box, bottle, packs, capsules)
 */
export function evaluateCameraKeyframes(progress: number, isMobile: boolean): CameraKeyframePose {
  const p = clamp01(progress);

  const stops: Array<{ at: number; pose: CameraKeyframePose }> = isMobile
    ? [
        // 0.00 Macro close-up
        { at: 0.0, pose: { position: [0.22, 0.18, 2.85], target: [0.0, -0.05, 0], fov: 36 } },
        // 0.15 Full pullback reveal (capsule framed above floating headline)
        { at: 0.15, pose: { position: [0.0, 0.35, 7.6], target: [0.0, -0.55, 0], fov: 38 } },
        // 0.30 Orbit + Levitation above display platform
        { at: 0.3, pose: { position: [2.1, 1.35, 7.2], target: [0.0, -0.35, 0], fov: 38 } },
        // 0.48 Close-up capsule separation
        { at: 0.48, pose: { position: [0.2, 0.25, 6.4], target: [0.0, -0.25, 0], fov: 38 } },
        // 0.72 Healthcare Cross focus
        { at: 0.72, pose: { position: [0.0, 0.42, 6.7], target: [0.0, -0.35, 0], fov: 38 } },
        // 0.92 Healthcare reveal
        { at: 0.92, pose: { position: [0.0, 0.72, 7.4], target: [0.0, -0.45, 0], fov: 38 } },
        { at: 1.0, pose: { position: [0.0, 0.72, 7.4], target: [0.0, -0.45, 0], fov: 38 } },
      ]
    : [
        // 0.00 Macro close-up (soft sweep over titanium & crystal seam, framed clear of left copy)
        { at: 0.0, pose: { position: [-0.22, 0.16, 2.85], target: [-0.42, 0.02, 0], fov: 35 } },
        // 0.15 Pullback reveal (capsule framed on right, floating headline left)
        { at: 0.15, pose: { position: [-0.65, 0.38, 5.95], target: [-0.78, 0.02, 0], fov: 38 } },
        // 0.30 Coordinated orbit looking slightly down across concentric platform rings
        { at: 0.3, pose: { position: [2.05, 1.32, 5.45], target: [-0.45, -0.02, 0], fov: 38 } },
        // 0.48 Close-up diagonal exploded view during separation
        { at: 0.48, pose: { position: [-0.25, 0.28, 4.95], target: [-0.42, 0.08, 0], fov: 38 } },
        // 0.72 Healthcare Cross formation centered cleanly with ample left/bottom negative space
        { at: 0.72, pose: { position: [-0.45, 0.45, 5.95], target: [-0.52, 0.08, 0], fov: 38 } },
        // 0.92 Healthcare reveal: bright studio shot with box, bottle, blister, capsules framed clear on right
        { at: 0.92, pose: { position: [-1.05, 0.68, 6.85], target: [-1.05, 0.16, 0], fov: 38 } },
        { at: 1.0, pose: { position: [-1.05, 0.68, 6.85], target: [-1.05, 0.16, 0], fov: 38 } },
      ];

  for (let i = 0; i < stops.length - 1; i++) {
    const cur = stops[i]!;
    const next = stops[i + 1]!;
    if (p >= cur.at && p <= next.at) {
      const localT = smoothstep01(p, cur.at, next.at);
      return lerpPose(cur.pose, next.pose, localT);
    }
  }
  return stops[stops.length - 1]!.pose;
}
