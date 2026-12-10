import { OrderStatus } from "@prisma/client";
import { DomainError } from "@/lib/domain/errors";

const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, ReadonlyArray<OrderStatus>> = {
  PENDING_PAYMENT: [
    OrderStatus.READY_FOR_PAYMENT,
    OrderStatus.CONFIRMED,
    OrderStatus.CANCELLED,
    OrderStatus.EXPIRED,
  ],
  AWAITING_PRESCRIPTION_APPROVAL: [
    OrderStatus.READY_FOR_PAYMENT,
    OrderStatus.PENDING_PAYMENT,
    OrderStatus.CANCELLED,
    OrderStatus.CANCELLED_RX_REJECTED,
    OrderStatus.EXPIRED,
  ],
  READY_FOR_PAYMENT: [
    OrderStatus.PENDING_PAYMENT,
    OrderStatus.CONFIRMED,
    OrderStatus.CANCELLED,
    OrderStatus.EXPIRED,
  ],
  CONFIRMED: [OrderStatus.PACKING, OrderStatus.CANCELLED, OrderStatus.REFUNDED],
  PACKING: [OrderStatus.ASSIGNED_FOR_DELIVERY, OrderStatus.CANCELLED],
  ASSIGNED_FOR_DELIVERY: [OrderStatus.OUT_FOR_DELIVERY, OrderStatus.CANCELLED],
  OUT_FOR_DELIVERY: [OrderStatus.DELIVERED, OrderStatus.CANCELLED],
  DELIVERED: [OrderStatus.REFUNDED],
  CANCELLED: [],
  CANCELLED_RX_REJECTED: [],
  EXPIRED: [],
  REFUNDED: [],
};

export function canTransitionOrder(fromStatus: OrderStatus, toStatus: OrderStatus): boolean {
  return (ALLOWED_ORDER_TRANSITIONS[fromStatus] ?? []).includes(toStatus);
}

export function assertValidOrderTransition(fromStatus: OrderStatus, toStatus: OrderStatus): void {
  if (fromStatus === toStatus) {
    throw new DomainError(
      "INVALID_ORDER_TRANSITION",
      `Order is already in ${toStatus} state.`,
      409
    );
  }

  if (!canTransitionOrder(fromStatus, toStatus)) {
    throw new DomainError(
      "INVALID_ORDER_TRANSITION",
      `Order state transition from ${fromStatus} to ${toStatus} is not allowed.`,
      409
    );
  }
}
