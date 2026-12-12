import type { DeliveryStatus, OrderStatus, PaymentMethod, PaymentStatus } from "@prisma/client";
import type { CheckoutAddressSnapshot } from "@/types/checkout";

export interface OrderItemSnapshotView {
  id: string;
  medicineId: string;
  medicineName: string;
  medicineSlug: string;
  packSize: string;
  imageUrl: string;
  batchNumber: string | null;
  requiresPrescription: boolean;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
}

export interface OrderStatusTimelineEntry {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorRole: string;
  note: string | null;
  createdAt: string;
}

export interface OrderPaymentView {
  id: string;
  method: PaymentMethod;
  provider: string;
  status: PaymentStatus;
  amountPaise: number;
  collectedAmountPaise: number | null;
  collectedAt: string | null;
  collectionReference: string | null;
  reconciliationStatus: string;
  currency: string;
}

export interface OrderDeliveryView {
  id: string;
  status: DeliveryStatus;
  partnerAssigned: boolean;
  partnerName: string | null;
  codAmountPaise: number;
  codCollected: boolean;
  codCollectedAt: string | null;
  returnInspectionRequired: boolean;
  returnInspectionStatus: string | null;
  failureReason: string | null;
  assignedAt: string | null;
  outForDeliveryAt: string | null;
  deliveredAt: string | null;
  failedAt: string | null;
  statusHistory: Array<{
    id: string;
    fromStatus: DeliveryStatus | null;
    toStatus: DeliveryStatus;
    note: string | null;
    createdAt: string;
  }>;
}

export interface OrderSummaryView {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus | null;
  requiresPrescription: boolean;
  totalPaise: number;
  itemCount: number;
  thumbnails: Array<{
    medicineName: string;
    imageUrl: string;
  }>;
  canCancel: boolean;
  createdAt: string;
  confirmedAt: string | null;
  deliveredAt: string | null;
}

export interface CustomerDeliveryOtpView {
  otp: string | null;
  expiresAt: string | null;
  isLocked: boolean;
  lockedUntil: string | null;
  consumed: boolean;
  canView: boolean;
  canRegenerate: boolean;
}

export interface OrderDetailView {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  requiresPrescription: boolean;
  prescriptionIds: string[];
  prescriptions: Array<{
    id: string;
    referenceCode: string;
    status: string;
    expiresAt: string;
  }>;
  addressSnapshot: CheckoutAddressSnapshot;
  pricing: {
    currency: "INR";
    subtotalPaise: number;
    deliveryFeePaise: number;
    discountPaise: number;
    taxPaise: number;
    totalPaise: number;
  };
  items: OrderItemSnapshotView[];
  payment: OrderPaymentView | null;
  delivery: OrderDeliveryView | null;
  customerOtp?: CustomerDeliveryOtpView | null;
  timeline: OrderStatusTimelineEntry[];
  canCancel: boolean;
  cancellationReason: string | null;
  fulfillmentBlockedReason: string | null;
  inventoryDeductedAt: string | null;
  createdAt: string;
  confirmedAt: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
}

export interface PaginatedCustomerOrders {
  orders: OrderSummaryView[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
