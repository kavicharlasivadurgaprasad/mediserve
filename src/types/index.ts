export type MedicineForm =
  "TABLET" | "CAPSULE" | "SYRUP" | "INHALER" | "DROPS" | "OINTMENT" | "DEVICE" | "SUPPLEMENT";

export type CollectionTag = "featured" | "popular" | "wellness" | "essentials";

export interface Medicine {
  id: string;
  slug: string;
  name: string;
  genericName: string;
  manufacturer: string;
  categorySlug: string;
  categoryName: string;
  form: MedicineForm;
  strength: string;
  packSize: string;
  pricePaise: number;
  mrpPaise: number;
  requiresPrescription: boolean;
  inStock: boolean;
  availableUnits: number;
  nearestExpiryLabel: string;
  shortDescription: string;
  collectionTags: CollectionTag[];
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  medicineCount: number;
  iconKey:
    | "heart-pulse"
    | "activity"
    | "wind"
    | "sparkles"
    | "shield-plus"
    | "thermometer"
    | "eye"
    | "stethoscope";
}

export interface CartItem {
  medicine: Medicine;
  quantity: number;
}

export interface DeliveryLocation {
  id: string;
  city: string;
  pincode: string;
  etaLabel: string;
  hubLabel: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface DemoStory {
  id: string;
  persona: string;
  city: string;
  careScenario: string;
  quote: string;
}
