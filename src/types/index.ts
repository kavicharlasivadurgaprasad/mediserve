export type MedicineForm =
  | "TABLET"
  | "CAPSULE"
  | "SYRUP"
  | "INHALER"
  | "DROPS"
  | "OINTMENT"
  | "INJECTION"
  | "DEVICE"
  | "SUPPLEMENT";

export type CollectionTag = "featured" | "popular" | "wellness" | "essentials";

export type CatalogueSortOption = "relevance" | "price-asc" | "price-desc" | "name-asc";

export interface MedicineImageItem {
  url: string;
  altText: string;
  isPrimary: boolean;
}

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
  storageInstructions?: string;
  imageUrl?: string;
  images?: MedicineImageItem[];
  collectionTags: CollectionTag[];
}

export interface PaginatedMedicinesResponse {
  items: Medicine[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  medicineCount: number;
  imageUrl?: string;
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

export interface CartItemView {
  id: string;
  medicineId: string;
  quantity: number;
  unitPricePaiseAtAdd: number;
  currentUnitPricePaise: number;
  lineTotalPaise: number;
  priceChanged: boolean;
  priceDeltaPaise: number;
  isUnavailable: boolean;
  exceedsAvailableStock: boolean;
  medicine: Medicine;
}

export interface CartSnapshot {
  cartId: string;
  items: CartItemView[];
  itemCount: number;
  distinctItemCount: number;
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  freeDeliveryProgressPercent: number;
  amountToFreeDeliveryPaise: number;
  hasRxItems: boolean;
  hasUnavailableItems: boolean;
  hasPriceChanges: boolean;
}

export interface WishlistItemView {
  id: string;
  medicineId: string;
  addedAt: string;
  isUnavailable: boolean;
  medicine: Medicine;
}

export interface CustomerProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  createdAt: string;
}

export interface CustomerAddress {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}
