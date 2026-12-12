import type { OrderStatus, PaymentMethod, PaymentStatus, PrescriptionStatus } from "@prisma/client";
import type { PrescriptionView } from "@/types";
import type { BatchEligibilityStatus } from "@/lib/domain/pharmacy-ops";

export interface PharmacistOverviewStats {
  prescriptions: {
    pendingReview: number;
    underReview: number;
    approved: number;
    rejected: number;
    resubmissionRequired: number;
    total: number;
  };
  orders: {
    awaitingPrep: number;
    processing: number;
    packed: number;
    readyForDispatch: number;
    blocked: number;
    dispatched: number;
  };
  inventory: {
    totalMedicines: number;
    healthyStock: number;
    lowStock: number;
    outOfStock: number;
    nearExpiry30d: number;
    nearExpiry60d: number;
    nearExpiry90d: number;
    expiredBatches: number;
    quarantinedOrRecalled: number;
  };
  unreadNotificationsCount: number;
  rxActivitySeries: Array<{
    dayLabel: string;
    uploads: number;
    reviews: number;
  }>;
  fulfillmentSeries: Array<{
    stage: string;
    count: number;
    tone: "sapphire" | "ice" | "emerald" | "amber" | "rose";
  }>;
  inventorySeries: Array<{
    label: string;
    count: number;
    tone: "emerald" | "amber" | "rose" | "sapphire";
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    actorRole: string | null;
    summary: string;
    createdAt: string;
  }>;
  recentPrescriptions: PrescriptionView[];
  recentOrders: PharmacistOrderQueueItem[];
}

export interface PaginatedPharmacistPrescriptions {
  items: PrescriptionView[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  counts: {
    all: number;
    pendingReview: number;
    underReview: number;
    assignedToMe: number;
    approved: number;
    resubmissionRequired: number;
    rejected: number;
  };
}

export interface PharmacistOrderQueueItem {
  id: string;
  orderNumber: string;
  createdAt: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus | null;
  requiresPrescription: boolean;
  rxReadiness: "NOT_REQUIRED" | "APPROVED" | "BLOCKED" | "MISSING";
  rxSummaryLabel: string;
  inventoryReadiness: "ELIGIBLE" | "ATTENTION_REQUIRED";
  deliveryReadiness: string;
  fulfillmentBlockedReason: string | null;
  itemCount: number;
  totalPaise: number;
  customerFirstName: string;
  deliveryCity: string;
  deliveryState: string;
  itemsPreview: Array<{
    id: string;
    medicineName: string;
    imageUrl: string;
    quantity: number;
    batchNumber: string | null;
    batchExpiryDate: string | null;
    batchStatusLabel: string;
  }>;
}

export interface PaginatedPharmacistOrders {
  items: PharmacistOrderQueueItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PharmacistOrderDetail {
  id: string;
  orderNumber: string;
  createdAt: string;
  confirmedAt: string | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus | null;
  requiresPrescription: boolean;
  fulfillmentBlockedReason: string | null;
  customerFulfillmentInfo: {
    recipientName: string;
    city: string;
    state: string;
    postalCode: string;
  };
  pricing: {
    subtotalPaise: number;
    deliveryFeePaise: number;
    totalPaise: number;
  };
  items: Array<{
    id: string;
    medicineId: string;
    medicineSlug: string;
    medicineName: string;
    packSize: string;
    imageUrl: string;
    requiresPrescription: boolean;
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
    batchId: string | null;
    batchNumber: string | null;
    batchExpiryDate: string | null;
    batchEligibility: BatchEligibilityStatus | "MISSING";
    batchStatusLabel: string;
    isBatchEligible: boolean;
    checked: boolean;
  }>;
  preparationChecklist: {
    checkedItemIds: string[];
    updatedAt: string | null;
    updatedByName: string | null;
    allChecked: boolean;
  };
  linkedPrescriptions: Array<{
    id: string;
    referenceCode: string;
    status: PrescriptionStatus;
    expiresAt: string;
    isCurrentlyValid: boolean;
    approvedMedicines: Array<{
      medicineId: string;
      medicineName: string;
      approvedQuantity: number;
    }>;
  }>;
  validation: {
    rxEligible: boolean;
    rxReason: string;
    inventoryEligible: boolean;
    inventoryReason: string;
    canStartProcessing: boolean;
    canMarkPacked: boolean;
    canMarkReadyForDispatch: boolean;
    canBlockFulfillment: boolean;
    canCancelInvalidRx: boolean;
  };
  timeline: Array<{
    id: string;
    fromStatus: OrderStatus | null;
    toStatus: OrderStatus;
    actorRole: string;
    note: string | null;
    createdAt: string;
  }>;
}

export interface PharmacistInventoryItem {
  medicineId: string;
  slug: string;
  name: string;
  genericName: string;
  manufacturer: string;
  categoryId: string;
  categoryName: string;
  imageUrl: string;
  packSize: string;
  strength: string;
  requiresPrescription: boolean;
  pricePaise: number;
  onHandTotal: number;
  reservedTotal: number;
  availableUnits: number;
  isOutOfStock: boolean;
  isLowStock: boolean;
  nearestExpiryDate: string | null;
  nearestExpiryLabel: string;
  worstEligibilityStatus: BatchEligibilityStatus;
  batchCount: number;
  batches: Array<{
    id: string;
    batchNumber: string;
    quantityAvailable: number;
    quantityReserved: number;
    netAvailableUnits: number;
    expiryDate: string;
    daysUntilExpiry: number;
    isActive: boolean;
    isQuarantined: boolean;
    isRecalled: boolean;
    classification: BatchEligibilityStatus;
    classificationLabel: string;
    isSellable: boolean;
  }>;
}

export interface PaginatedPharmacistInventory {
  items: PharmacistInventoryItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  categories: Array<{ id: string; name: string }>;
  lowStockThreshold: number;
}

export interface PharmacistMedicineBatchDetail {
  medicine: {
    id: string;
    slug: string;
    name: string;
    genericName: string;
    manufacturer: string;
    categoryName: string;
    form: string;
    strength: string;
    packSize: string;
    pricePaise: number;
    requiresPrescription: boolean;
    imageUrl: string;
    storageInstructions: string;
    isActive: boolean;
  };
  stockSummary: {
    onHandTotal: number;
    reservedTotal: number;
    availableUnits: number;
    isLowStock: boolean;
    isOutOfStock: boolean;
    nearestExpiryLabel: string;
    lowStockThreshold: number;
  };
  batches: Array<{
    id: string;
    batchNumber: string;
    fefoPriority: number | null;
    quantityAvailable: number;
    quantityReserved: number;
    netAvailableUnits: number;
    expiryDate: string;
    daysUntilExpiry: number;
    receivedAt: string;
    isActive: boolean;
    isQuarantined: boolean;
    isRecalled: boolean;
    classification: BatchEligibilityStatus;
    classificationLabel: string;
    isSellable: boolean;
    activeReservations: Array<{
      reservationId: string;
      checkoutNumber: string;
      quantity: number;
      expiresAt: string;
    }>;
    committedOrders: Array<{
      orderId: string;
      orderNumber: string;
      status: OrderStatus;
      quantity: number;
    }>;
  }>;
  auditHistory: Array<{
    id: string;
    action: string;
    actorRole: string | null;
    createdAt: string;
    summary: string;
  }>;
}

export interface OperationalAlertItem {
  id: string;
  type:
    | "OUT_OF_STOCK"
    | "LOW_STOCK"
    | "EXPIRED_BATCH"
    | "EXPIRY_30D"
    | "EXPIRY_60D"
    | "EXPIRY_90D"
    | "QUARANTINED_OR_RECALLED"
    | "FULFILLMENT_EXCEPTION";
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  title: string;
  detail: string;
  entityLabel: string;
  actionHref: string;
  actionLabel: string;
}

export interface PharmacistAlertsResponse {
  alerts: OperationalAlertItem[];
  counts: {
    critical: number;
    high: number;
    medium: number;
    total: number;
  };
  thresholds: {
    lowStockUnits: number;
    expiryWindowsDays: readonly number[];
  };
}

export interface PharmacistNotificationItem {
  id: string;
  eventKey: string;
  type: string;
  severity: "CRITICAL" | "WARNING" | "INFO";
  title: string;
  message: string;
  href: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface PharmacistNotificationsResponse {
  notifications: PharmacistNotificationItem[];
  unreadCount: number;
}
