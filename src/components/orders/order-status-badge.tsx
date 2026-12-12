import type { OrderStatus, PaymentMethod, PaymentStatus } from "@prisma/client";
import { Badge } from "@/components/ui/badge";

const ORDER_STATUS_META: Record<
  OrderStatus,
  {
    label: string;
    variant: "sapphire" | "emerald" | "rx" | "danger" | "neutral";
  }
> = {
  PENDING_PAYMENT: { label: "Awaiting Confirmation", variant: "neutral" },
  AWAITING_PRESCRIPTION_APPROVAL: { label: "Awaiting Rx Review", variant: "rx" },
  READY_FOR_PAYMENT: { label: "Checkout Reserved", variant: "sapphire" },
  CONFIRMED: { label: "Confirmed", variant: "sapphire" },
  PROCESSING: { label: "Processing", variant: "sapphire" },
  PACKING: { label: "Packing", variant: "sapphire" },
  PACKED: { label: "Packed", variant: "sapphire" },
  READY_FOR_DISPATCH: { label: "Ready for Dispatch", variant: "sapphire" },
  ASSIGNED_FOR_DELIVERY: { label: "Partner Assigned", variant: "sapphire" },
  OUT_FOR_DELIVERY: { label: "Out for Delivery", variant: "rx" },
  DELIVERED: { label: "Delivered", variant: "emerald" },
  CANCELLED: { label: "Cancelled", variant: "danger" },
  CANCELLED_RX_REJECTED: { label: "Cancelled (Rx Rejected)", variant: "danger" },
  DELIVERY_FAILED: { label: "Delivery Failed", variant: "danger" },
  RETURNED: { label: "Returned", variant: "danger" },
  FULFILLMENT_BLOCKED: { label: "Fulfillment Hold", variant: "danger" },
  EXPIRED: { label: "Expired", variant: "neutral" },
  REFUNDED: { label: "Refunded", variant: "neutral" },
};

const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  {
    label: string;
    variant: "sapphire" | "emerald" | "rx" | "danger" | "neutral";
  }
> = {
  PENDING: { label: "Payment Pending (COD)", variant: "rx" },
  INITIATED: { label: "Initiated", variant: "neutral" },
  AUTHORIZED: { label: "Authorized", variant: "sapphire" },
  CAPTURED: { label: "Captured", variant: "emerald" },
  COLLECTED: { label: "Cash Collected", variant: "emerald" },
  COLLECTION_FAILED: { label: "Collection Failed", variant: "danger" },
  FAILED: { label: "Failed", variant: "danger" },
  CANCELLED: { label: "Payment Cancelled", variant: "neutral" },
  RECONCILIATION_REQUIRED: { label: "Reconciliation Needed", variant: "danger" },
  REFUND_INITIATED: { label: "Refund Initiated", variant: "rx" },
  REFUNDED: { label: "Refunded", variant: "neutral" },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const meta = ORDER_STATUS_META[status] ?? { label: status, variant: "neutral" as const };
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const meta = PAYMENT_STATUS_META[status] ?? { label: status, variant: "neutral" as const };
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function formatPaymentMethodLabel(method: PaymentMethod | null): string {
  if (method === "CASH_ON_DELIVERY") return "Cash on Delivery";
  if (method === "RAZORPAY") return "Online Payment (Deferred)";
  return "Cash on Delivery";
}
