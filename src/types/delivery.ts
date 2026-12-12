import type {
  CodSettlementStatus,
  DeliveryPartnerAvailability,
  DeliveryStatus,
  OrderStatus,
  PaymentStatus,
} from "@prisma/client";

export interface DeliveryPartnerOverview {
  availability: DeliveryPartnerAvailability;
  assignedCount: number;
  acceptedCount: number;
  activeCount: number;
  completedCount: number;
  todayCompletedCount: number;
  failedCount: number;
  cashCollectedTodayPaise: number;
  cashCollectedTotalPaise: number;
  cashAwaitingHandoverPaise: number;
  cashAwaitingReconciliationPaise: number;
  cashSettledPaise: number;
  unreadNotificationsCount: number;
  assignedDeliveries: DeliveryTaskCard[];
  activeDelivery: DeliveryTaskDetail | null;
}

export interface DeliveryTaskCard {
  deliveryId: string;
  orderId: string;
  orderNumber: string;
  deliveryStatus: DeliveryStatus;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus | null;
  codAmountPaise: number;
  codCollected: boolean;
  itemCount: number;
  packageSummary: string;
  pickupLocation: string;
  recipientName: string;
  city: string;
  state: string;
  postalCode: string;
  assignedAt: string | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  outForDeliveryAt: string | null;
  deliveredAt: string | null;
  failedAt: string | null;
  failureReason: string | null;
}

export interface DeliveryTaskDetail extends DeliveryTaskCard {
  contactPhone: string;
  addressLine1: string;
  addressLine2: string | null;
  landmark: string | null;
  country: string;
  mapsQueryUrl: string;
  otpAttemptsUsed: number;
  otpLockedUntil: string | null;
  otpExpiresAt: string | null;
  otpConsumed: boolean;
  items: Array<{
    id: string;
    medicineName: string;
    packSize: string;
    quantity: number;
    requiresPrescription: boolean;
  }>;
  statusHistory: Array<{
    id: string;
    fromStatus: DeliveryStatus | null;
    toStatus: DeliveryStatus;
    actorRole: string;
    note: string | null;
    createdAt: string;
  }>;
  handoverSubmittedAt: string | null;
  handoverBatchRef: string | null;
  settlementStatus: CodSettlementStatus | null;
}

export interface DeliveryCashWalletItem {
  deliveryId: string;
  orderId: string;
  orderNumber: string;
  paymentId: string | null;
  paymentStatus: PaymentStatus | null;
  codAmountPaise: number;
  collectedAmountPaise: number | null;
  collectedAt: string | null;
  collectionReference: string | null;
  handoverSubmittedAt: string | null;
  handoverBatchRef: string | null;
  settlementStatus: CodSettlementStatus | null;
  settledAmountPaise: number | null;
  settledAt: string | null;
  settlementReference: string | null;
}

export interface DeliveryCashWalletView {
  summary: {
    todayCashCollectedPaise: number;
    totalCashCollectedPaise: number;
    awaitingHandoverPaise: number;
    awaitingReconciliationPaise: number;
    settledCashPaise: number;
  };
  collections: DeliveryCashWalletItem[];
}

export interface PaginatedDeliveryHistory {
  items: Array<{
    deliveryId: string;
    orderId: string;
    orderNumber: string;
    deliveryStatus: DeliveryStatus;
    orderStatus: OrderStatus;
    codAmountPaise: number;
    paymentStatus: PaymentStatus | null;
    settlementStatus: CodSettlementStatus | null;
    city: string;
    postalCode: string;
    deliveredAt: string | null;
    failedAt: string | null;
    returnedAt: string | null;
    failureReason: string | null;
    updatedAt: string;
  }>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
