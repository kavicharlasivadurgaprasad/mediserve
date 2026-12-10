import type { CheckoutStatus, OrderStatus, ReservationStatus } from "@prisma/client";
import type { CartPrescriptionEligibility, CartSnapshot, CustomerAddress } from "@/types";

export interface CheckoutAddressSnapshot {
  addressId: string | null;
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
}

export interface CheckoutReservedBatchItem {
  batchNumber: string;
  expiryDate: string;
  quantity: number;
}

export interface CheckoutReservedMedicineLine {
  medicineId: string;
  medicineName: string;
  medicineSlug: string;
  medicineImageUrl: string;
  packSize: string;
  requiresPrescription: boolean;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  batches: CheckoutReservedBatchItem[];
}

export interface CheckoutPrescriptionSummary {
  id: string;
  referenceCode: string;
  status: string;
  expiresAt: string;
}

export interface CheckoutSessionView {
  id: string;
  checkoutNumber: string;
  status: CheckoutStatus;
  idempotencyKey: string;
  expiresAt: string;
  remainingSeconds: number;
  createdAt: string;
  cancelledAt: string | null;
  expiredAt: string | null;
  failureReason: string | null;
  addressSnapshot: CheckoutAddressSnapshot;
  requiresPrescription: boolean;
  prescriptionIds: string[];
  prescriptions: CheckoutPrescriptionSummary[];
  pricing: {
    currency: "INR";
    subtotalPaise: number;
    deliveryFeePaise: number;
    discountPaise: number;
    taxPaise: number;
    totalPaise: number;
  };
  reservation: {
    id: string;
    status: ReservationStatus;
    expiresAt: string;
    totalReservedUnits: number;
    items: CheckoutReservedMedicineLine[];
  } | null;
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
    paymentReady: boolean;
    paymentStepLabel: string;
  } | null;
}

export interface CheckoutContextPayload {
  cart: CartSnapshot;
  addresses: CustomerAddress[];
  eligibility: CartPrescriptionEligibility;
  activeSession: CheckoutSessionView | null;
  recentSessions: CheckoutSessionView[];
  reservationWindowMinutes: number;
  minShelfLifeDays: number;
}
