import type {
  CodSettlementStatus,
  DeliveryStatus,
  InventoryMovementType,
  MedicineForm,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PrescriptionStatus,
  UserRole,
} from "@prisma/client";
import type { BatchEligibilityStatus } from "@/lib/domain/pharmacy-ops";

export interface AdminOverviewStats {
  dateRangeDays: number;
  users: {
    totalCustomers: number;
    activeCustomers: number;
    activePharmacists: number;
    activeDeliveryPartners: number;
  };
  catalogue: {
    activeMedicines: number;
    activeCategories: number;
    lowStockMedicines: number;
    outOfStockMedicines: number;
    nearExpiryBatches: number;
    expiredOrBlockedBatches: number;
  };
  orders: {
    totalOrders: number;
    awaitingPrep: number;
    readyForDispatch: number;
    outForDelivery: number;
    delivered: number;
    cancelled: number;
    blocked: number;
  };
  prescriptions: {
    pendingReview: number;
    underReview: number;
    approved: number;
    rejected: number;
    avgTurnaroundHours: number | null;
  };
  finance: {
    grossOrderValuePaise: number;
    codOutstandingPaise: number;
    codCollectedPaise: number;
    codReconciledPaise: number;
    discrepancyCount: number;
  };
  orderTrendsSeries: Array<{
    dayLabel: string;
    orderCount: number;
    collectedRevenuePaise: number;
  }>;
  statusDistributionSeries: Array<{
    label: string;
    count: number;
    tone: "sapphire" | "emerald" | "amber" | "rose" | "neutral";
  }>;
  popularProducts: Array<{
    medicineId: string;
    name: string;
    unitsOrdered: number;
    grossPaise: number;
  }>;
  categoryPerformance: Array<{
    categoryName: string;
    unitsSold: number;
    revenuePaise: number;
  }>;
  unreadNotificationsCount: number;
}

export interface AdminCustomerRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  orderCount: number;
  prescriptionCount: number;
  totalSpentPaise: number;
}

export interface AdminCustomerDetail extends AdminCustomerRow {
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    status: OrderStatus;
    totalPaise: number;
    paymentStatus: PaymentStatus | null;
    createdAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
  }>;
}

export interface AdminStaffRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
  assignedDeliveriesCount: number;
  reviewedPrescriptionsCount: number;
}

export interface AdminMedicineRow {
  id: string;
  slug: string;
  name: string;
  genericName: string;
  manufacturer: string;
  categoryId: string;
  categoryName: string;
  form: MedicineForm;
  strength: string;
  packSize: string;
  pricePaise: number;
  mrpPaise: number;
  requiresPrescription: boolean;
  description: string;
  storageInstructions: string;
  imageUrl: string;
  isActive: boolean;
  availableUnits: number;
  reservedUnits: number;
  onHandUnits: number;
  batchCount: number;
  updatedAt: string;
}

export interface AdminCategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  iconName: string | null;
  sortOrder: number;
  isActive: boolean;
  medicineCount: number;
}

export interface AdminInventoryBatchRow {
  id: string;
  medicineId: string;
  medicineSlug: string;
  medicineName: string;
  medicineImageUrl: string;
  packSize: string;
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
}

export interface AdminInventoryMovementRow {
  id: string;
  batchNumber: string;
  medicineName: string;
  movementType: InventoryMovementType;
  previousQuantity: number;
  quantityChange: number;
  resultingQuantity: number;
  reason: string;
  actorRole: UserRole | null;
  actorName: string | null;
  createdAt: string;
}

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus | null;
  deliveryStatus: DeliveryStatus | null;
  deliveryPartnerName: string | null;
  requiresPrescription: boolean;
  rxStatusLabel: string;
  totalPaise: number;
  itemSummary: string;
  createdAt: string;
}

export interface AdminDeliveryPartnerWorkload {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  deliveryAvailability: "AVAILABLE" | "BUSY" | "OFFLINE";
  activeAssignedCount: number;
  deliveredCount: number;
}

export interface AdminDeliveryQueueRow {
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  deliveryStatus: DeliveryStatus;
  partnerId: string | null;
  partnerName: string | null;
  city: string;
  state: string;
  codAmountPaise: number;
  codCollected: boolean;
  requiresPrescription: boolean;
  rxEligible: boolean;
  inventoryEligible: boolean;
  assignedAt: string | null;
  createdAt: string;
}

export interface AdminCodPaymentRow {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  reconciliationStatus: string;
  expectedAmountPaise: number;
  collectedAmountPaise: number | null;
  collectedAt: string | null;
  collectionReference: string | null;
  deliveryPartnerName: string | null;
  settlement: {
    id: string;
    status: CodSettlementStatus;
    settledAmountPaise: number;
    settlementReference: string;
    notes: string | null;
    settledAt: string;
    settledByName: string;
  } | null;
}

export interface AdminAnalyticsReport {
  dateRangeDays: number;
  grossOrderValuePaise: number;
  collectedCodRevenuePaise: number;
  reconciledCodSettlementsPaise: number;
  deliveredCount: number;
  cancelledCount: number;
  shortagesCount: number;
  expiringSoonBatchesCount: number;
  pharmacistWorkload: Array<{
    pharmacistId: string;
    name: string;
    reviewedCount: number;
    approvedCount: number;
    rejectedCount: number;
  }>;
  deliveryPerformance: Array<{
    partnerId: string;
    name: string;
    assignedCount: number;
    deliveredCount: number;
    failedCount: number;
  }>;
  popularProducts: AdminOverviewStats["popularProducts"];
  categoryPerformance: AdminOverviewStats["categoryPerformance"];
}

export interface AdminAuditLogRow {
  id: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: UserRole | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface PlatformSettingsDto {
  id: string;
  deliveryFeePaise: number;
  freeDeliveryThresholdPaise: number;
  reservationMinutes: number;
  fefoMinShelfLifeDays: number;
  lowStockThreshold: number;
  nearExpiryDaysPrimary: number;
  nearExpiryDaysSecondary: number;
  nearExpiryDaysTertiary: number;
  allowCustomerPreDispatchCancel: boolean;
  codEnabled: boolean;
  updatedAt: string;
}

export interface AdminPrescriptionOversight {
  counts: Record<PrescriptionStatus, number>;
  avgTurnaroundHours: number | null;
  blockedOrdersCount: number;
  workload: Array<{
    pharmacistId: string;
    name: string;
    activeAssigned: number;
    totalReviewed: number;
  }>;
  exceptions: Array<{
    orderId: string;
    orderNumber: string;
    status: OrderStatus;
    reason: string;
    createdAt: string;
  }>;
}
