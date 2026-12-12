import { DeliveryStatus, OrderStatus, UserRole } from "@prisma/client";
import { DomainError } from "@/lib/domain/errors";
import { AuthorizationError } from "@/lib/rbac";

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
    OrderStatus.CONFIRMED,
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
  CONFIRMED: [
    OrderStatus.PROCESSING,
    OrderStatus.PACKED,
    OrderStatus.PACKING,
    OrderStatus.FULFILLMENT_BLOCKED,
    OrderStatus.CANCELLED,
    OrderStatus.CANCELLED_RX_REJECTED,
  ],
  PROCESSING: [
    OrderStatus.PACKED,
    OrderStatus.PACKING,
    OrderStatus.FULFILLMENT_BLOCKED,
    OrderStatus.CANCELLED,
    OrderStatus.CANCELLED_RX_REJECTED,
  ],
  PACKING: [
    OrderStatus.PACKED,
    OrderStatus.READY_FOR_DISPATCH,
    OrderStatus.FULFILLMENT_BLOCKED,
    OrderStatus.CANCELLED,
    OrderStatus.CANCELLED_RX_REJECTED,
  ],
  PACKED: [
    OrderStatus.READY_FOR_DISPATCH,
    OrderStatus.OUT_FOR_DELIVERY,
    OrderStatus.FULFILLMENT_BLOCKED,
    OrderStatus.CANCELLED,
    OrderStatus.CANCELLED_RX_REJECTED,
  ],
  FULFILLMENT_BLOCKED: [
    OrderStatus.PROCESSING,
    OrderStatus.CANCELLED,
    OrderStatus.CANCELLED_RX_REJECTED,
  ],
  READY_FOR_DISPATCH: [
    OrderStatus.OUT_FOR_DELIVERY,
    OrderStatus.ASSIGNED_FOR_DELIVERY,
    OrderStatus.CANCELLED,
  ],
  ASSIGNED_FOR_DELIVERY: [
    OrderStatus.OUT_FOR_DELIVERY,
    OrderStatus.READY_FOR_DISPATCH,
    OrderStatus.CANCELLED,
  ],
  OUT_FOR_DELIVERY: [OrderStatus.DELIVERED, OrderStatus.DELIVERY_FAILED, OrderStatus.RETURNED],
  DELIVERY_FAILED: [OrderStatus.OUT_FOR_DELIVERY, OrderStatus.RETURNED],
  DELIVERED: [OrderStatus.RETURNED, OrderStatus.REFUNDED],
  CANCELLED: [],
  CANCELLED_RX_REJECTED: [],
  RETURNED: [],
  EXPIRED: [],
  REFUNDED: [],
};

const ALLOWED_DELIVERY_TRANSITIONS: Record<DeliveryStatus, ReadonlyArray<DeliveryStatus>> = {
  PENDING_ASSIGNMENT: [DeliveryStatus.ASSIGNED, DeliveryStatus.OUT_FOR_DELIVERY],
  ASSIGNED: [
    DeliveryStatus.ACCEPTED,
    DeliveryStatus.PENDING_ASSIGNMENT,
    DeliveryStatus.PICKED_UP,
    DeliveryStatus.OUT_FOR_DELIVERY,
  ],
  ACCEPTED: [
    DeliveryStatus.PICKED_UP,
    DeliveryStatus.PENDING_ASSIGNMENT,
    DeliveryStatus.OUT_FOR_DELIVERY,
  ],
  PICKED_UP: [
    DeliveryStatus.IN_TRANSIT,
    DeliveryStatus.OUT_FOR_DELIVERY,
    DeliveryStatus.RETURN_PENDING,
  ],
  IN_TRANSIT: [
    DeliveryStatus.DELIVERED,
    DeliveryStatus.FAILED,
    DeliveryStatus.FAILED_ATTEMPT,
    DeliveryStatus.RETURN_PENDING,
    DeliveryStatus.RETURNED,
  ],
  OUT_FOR_DELIVERY: [
    DeliveryStatus.DELIVERED,
    DeliveryStatus.FAILED,
    DeliveryStatus.FAILED_ATTEMPT,
    DeliveryStatus.RETURN_PENDING,
    DeliveryStatus.RETURNED,
  ],
  FAILED_ATTEMPT: [
    DeliveryStatus.OUT_FOR_DELIVERY,
    DeliveryStatus.RETURN_PENDING,
    DeliveryStatus.RETURNED,
  ],
  FAILED: [DeliveryStatus.OUT_FOR_DELIVERY, DeliveryStatus.RETURN_PENDING, DeliveryStatus.RETURNED],
  RETURN_PENDING: [DeliveryStatus.RETURNED],
  DELIVERED: [DeliveryStatus.RETURNED],
  RETURNED: [],
};

export const CUSTOMER_CANCELLABLE_ORDER_STATUSES: ReadonlyArray<OrderStatus> = [
  OrderStatus.CONFIRMED,
  OrderStatus.PROCESSING,
  OrderStatus.PACKING,
  OrderStatus.PACKED,
];

export const FULFILLMENT_RX_GATED_TARGET_STATUSES: ReadonlyArray<OrderStatus> = [
  OrderStatus.PROCESSING,
  OrderStatus.PACKING,
  OrderStatus.PACKED,
  OrderStatus.READY_FOR_DISPATCH,
  OrderStatus.ASSIGNED_FOR_DELIVERY,
  OrderStatus.OUT_FOR_DELIVERY,
];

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

export function assertRoleCanTransitionOrder(
  role: UserRole,
  fromStatus: OrderStatus,
  toStatus: OrderStatus
): void {
  if (role === UserRole.ADMIN) {
    return;
  }

  if (role === UserRole.CUSTOMER) {
    if (
      toStatus === OrderStatus.CANCELLED &&
      CUSTOMER_CANCELLABLE_ORDER_STATUSES.includes(fromStatus)
    ) {
      return;
    }
    throw new AuthorizationError(
      "FORBIDDEN",
      "Customers cannot perform this order status transition.",
      403
    );
  }

  if (role === UserRole.PHARMACIST) {
    const allowedTargets: OrderStatus[] = [
      OrderStatus.PROCESSING,
      OrderStatus.PACKING,
      OrderStatus.PACKED,
      OrderStatus.READY_FOR_DISPATCH,
      OrderStatus.FULFILLMENT_BLOCKED,
      OrderStatus.CANCELLED_RX_REJECTED,
    ];
    if (allowedTargets.includes(toStatus)) {
      return;
    }
    throw new AuthorizationError(
      "FORBIDDEN",
      "Pharmacists may only update pharmacy preparation or Rx-gated transitions.",
      403
    );
  }

  if (role === UserRole.DELIVERY_PARTNER) {
    const allowedTargets: OrderStatus[] = [
      OrderStatus.OUT_FOR_DELIVERY,
      OrderStatus.DELIVERED,
      OrderStatus.DELIVERY_FAILED,
      OrderStatus.RETURNED,
    ];
    if (allowedTargets.includes(toStatus)) {
      return;
    }
    throw new AuthorizationError(
      "FORBIDDEN",
      "Delivery partners may only update transit and delivery outcome statuses.",
      403
    );
  }

  throw new AuthorizationError("FORBIDDEN", "Unauthorized role for order transition.", 403);
}

export function assertValidDeliveryTransition(
  fromStatus: DeliveryStatus,
  toStatus: DeliveryStatus
): void {
  if (fromStatus === toStatus) {
    throw new DomainError(
      "INVALID_DELIVERY_TRANSITION",
      `Delivery is already in ${toStatus} state.`,
      409
    );
  }

  const allowed = ALLOWED_DELIVERY_TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    throw new DomainError(
      "INVALID_DELIVERY_TRANSITION",
      `Delivery transition from ${fromStatus} to ${toStatus} is not allowed.`,
      409
    );
  }
}
