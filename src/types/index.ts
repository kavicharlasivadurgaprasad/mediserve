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

export type PrescriptionStatusValue =
  "PENDING_REVIEW" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "RESUBMISSION_REQUIRED" | "EXPIRED";

export type DocumentScanStatusValue =
  "PENDING_QUARANTINE_SCAN" | "VERIFIED_SIGNATURE" | "QUARANTINED";

export interface PrescriptionDocumentItem {
  id: string;
  version: number;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  fileSha256: string;
  scanStatus: DocumentScanStatusValue;
  isActive: boolean;
  createdAt: string;
  streamUrl: string;
}

export interface PrescriptionReviewItem {
  id: string;
  reviewerName: string;
  fromStatus: PrescriptionStatusValue;
  toStatus: PrescriptionStatusValue;
  feedback: string | null;
  createdAt: string;
}

export interface PrescriptionApprovedMedicineItem {
  id: string;
  medicineId: string;
  medicineSlug: string;
  medicineName: string;
  strength: string;
  packSize: string;
  approvedQuantity: number;
  notes: string | null;
}

export interface PrescriptionView {
  id: string;
  referenceCode: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  patientName: string;
  doctorName: string;
  issuedAt: string;
  expiresAt: string;
  customerNotes: string | null;
  status: PrescriptionStatusValue;
  assignedPharmacistId: string | null;
  assignedPharmacistName: string | null;
  assignedAt: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  documents: PrescriptionDocumentItem[];
  reviews: PrescriptionReviewItem[];
  approvedMedicines: PrescriptionApprovedMedicineItem[];
}

export interface CartRxMedicineEligibility {
  medicineId: string;
  medicineName: string;
  medicineSlug: string;
  requestedQuantity: number;
  covered: boolean;
  approvedQuantity: number;
  approvedPrescriptionId: string | null;
  approvedReferenceCode: string | null;
  expiresAt: string | null;
  reason: string;
}

export type CheckoutEligibilityCode =
  | "CART_EMPTY"
  | "OTC_ONLY_ELIGIBLE"
  | "APPROVED_COVERAGE_COMPLETE"
  | "MISSING_PRESCRIPTION"
  | "PENDING_REVIEW"
  | "RESUBMISSION_REQUIRED"
  | "REJECTED_ONLY"
  | "EXPIRED_ONLY"
  | "MEDICINE_NOT_COVERED"
  | "QUANTITY_EXCEEDS_APPROVED"
  | "STOCK_UNAVAILABLE";

export interface CartPrescriptionEligibility {
  eligibleForCheckout: boolean;
  requiresPrescription: boolean;
  blockingReasonCode: CheckoutEligibilityCode;
  summaryMessage: string;
  rxItemsStatus: CartRxMedicineEligibility[];
  matchedPrescriptionIds: string[];
}
