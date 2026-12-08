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

/**
 * Extensible 6-scene storytelling registry for Concept D.
 * Scenes 1 and 2 are active in this iteration; Scenes 3–6 are architected
 * for sequential rollout after visual approval of the opening two scenes.
 */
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
    subtitle: "Package opens to launch the final Get Started transition.",
    active: false,
  },
];
