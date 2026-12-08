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
  { key: "emergence", index: 1, label: "Home", start: 0.0, end: 0.15 },
  { key: "levitation", index: 2, label: "About Us", start: 0.15, end: 0.35 },
  { key: "transformation", index: 3, label: "Services", start: 0.35, end: 0.6 },
  { key: "formation", index: 4, label: "How It Works", start: 0.6, end: 0.8 },
  { key: "healthcare-reveal", index: 5, label: "Delivery", start: 0.8, end: 1.0 },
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
 * - 0.00: Complete diagonal capsule framed on right (~40% smaller), unobstructed headline on left
 * - 0.15: Pullback transition into elevated levitation view
 * - 0.30: Elevated orbital angle around levitating capsule & circular rings (preserved)
 * - 0.48: Close-up exploded view as halves separate & crystal particles flow out (preserved)
 * - 0.72: Focused framing on radiant 3D Healthcare Cross (+) over sapphire floor grid (preserved)
 * - 0.86..1.00: Smooth camera approach toward 3D Sapphire Gateway concentric rings
 */
export function evaluateCameraKeyframes(progress: number, isMobile: boolean): CameraKeyframePose {
  const p = clamp01(progress);

  const stops: Array<{ at: number; pose: CameraKeyframePose }> = isMobile
    ? [
        // 0.00 Complete capsule cleanly framed in upper studio viewport (~40% smaller than macro)
        { at: 0.0, pose: { position: [0.0, 0.45, 8.65], target: [0.0, -0.85, 0], fov: 38 } },
        // 0.15 Full pullback reveal (preserved)
        { at: 0.15, pose: { position: [0.0, 0.35, 7.6], target: [0.0, -0.55, 0], fov: 38 } },
        // 0.30 Orbit + Levitation above display platform (preserved)
        { at: 0.3, pose: { position: [2.1, 1.35, 7.2], target: [0.0, -0.35, 0], fov: 38 } },
        // 0.48 Close-up capsule separation (preserved)
        { at: 0.48, pose: { position: [0.2, 0.25, 6.4], target: [0.0, -0.25, 0], fov: 38 } },
        // 0.72 Healthcare Cross focus (preserved)
        { at: 0.72, pose: { position: [0.0, 0.42, 6.7], target: [0.0, -0.35, 0], fov: 38 } },
        // 0.86..1.00 Sapphire Gateway approach above bottom headline/CTAs
        { at: 0.86, pose: { position: [0.0, 0.35, 6.95], target: [0.0, -0.45, 0], fov: 38 } },
        { at: 1.0, pose: { position: [0.0, 0.3, 6.25], target: [0.0, -0.5, 0], fov: 37 } },
      ]
    : [
        // 0.00 Diagonal capsule on right side, ~40% smaller apparent scale, full capsule inside viewport
        { at: 0.0, pose: { position: [-0.95, 0.34, 6.65], target: [-0.98, 0.04, 0], fov: 38 } },
        // 0.15 Transition into Scene 02 levitation (preserved)
        { at: 0.15, pose: { position: [-0.65, 0.38, 5.95], target: [-0.78, 0.02, 0], fov: 38 } },
        // 0.30 Coordinated orbit looking slightly down across concentric platform rings (preserved)
        { at: 0.3, pose: { position: [2.05, 1.32, 5.45], target: [-0.45, -0.02, 0], fov: 38 } },
        // 0.48 Close-up diagonal exploded view during separation (preserved)
        { at: 0.48, pose: { position: [-0.25, 0.28, 4.95], target: [-0.42, 0.08, 0], fov: 38 } },
        // 0.72 Healthcare Cross formation centered cleanly with ample left/bottom negative space (preserved)
        { at: 0.72, pose: { position: [-0.45, 0.45, 5.95], target: [-0.52, 0.08, 0], fov: 38 } },
        // 0.86..1.00 Smooth camera approach toward dual-ring Sapphire Gateway framed cleanly on right
        { at: 0.86, pose: { position: [-0.85, 0.34, 5.85], target: [-0.88, 0.1, 0], fov: 38 } },
        { at: 1.0, pose: { position: [-0.96, 0.24, 5.45], target: [-0.98, 0.1, 0], fov: 38 } },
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
