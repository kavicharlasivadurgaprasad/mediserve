import {
  CheckoutStatus,
  DeliveryStatus,
  InventoryMovementType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PrescriptionStatus,
  Prisma,
  ReservationStatus,
  UserRole,
} from "@prisma/client";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { calculateServerCheckoutPricing } from "@/lib/domain/checkout-pricing";
import { decryptDeliveryOtpForCustomer } from "@/lib/domain/delivery-otp";
import { DomainError } from "@/lib/domain/errors";
import { getFefoMinExpiryCutoff } from "@/lib/domain/fefo";
import {
  assertRoleCanTransitionOrder,
  assertValidDeliveryTransition,
  assertValidOrderTransition,
  CUSTOMER_CANCELLABLE_ORDER_STATUSES,
  FULFILLMENT_RX_GATED_TARGET_STATUSES,
} from "@/lib/domain/order-state-machine";
import { getEnv } from "@/lib/env";
import { assertOwnerOrRole, AuthorizationError, type AuthenticatedActor } from "@/lib/rbac";
import { checkoutServerService, type RequestAuditMeta } from "@/services/checkout.server";
import type { CheckoutAddressSnapshot } from "@/types/checkout";
import type {
  CustomerDeliveryOtpView,
  OrderDetailView,
  OrderItemSnapshotView,
  OrderSummaryView,
  PaginatedCustomerOrders,
} from "@/types/orders";

function parseJsonStringArray(value: Prisma.JsonValue | null | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function parseAddressSnapshot(value: Prisma.JsonValue): CheckoutAddressSnapshot {
  const obj =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  return {
    addressId: typeof obj.addressId === "string" ? obj.addressId : null,
    label: typeof obj.label === "string" ? obj.label : "Delivery Address",
    recipientName: typeof obj.recipientName === "string" ? obj.recipientName : "",
    phone: typeof obj.phone === "string" ? obj.phone : "",
    line1: typeof obj.line1 === "string" ? obj.line1 : "",
    line2: typeof obj.line2 === "string" ? obj.line2 : null,
    landmark: typeof obj.landmark === "string" ? obj.landmark : null,
    city: typeof obj.city === "string" ? obj.city : "",
    state: typeof obj.state === "string" ? obj.state : "",
    postalCode: typeof obj.postalCode === "string" ? obj.postalCode : "",
    country: typeof obj.country === "string" ? obj.country : "India",
  };
}

function parseOrderItemSnapshot(row: {
  id: string;
  medicineId: string;
  medicineSnapshot: Prisma.JsonValue;
  requiresPrescriptionSnapshot: boolean;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  medicine?: {
    name: string;
    slug: string;
    packSize: string;
    imageUrl: string;
  } | null;
}): OrderItemSnapshotView {
  const snap =
    typeof row.medicineSnapshot === "object" &&
    row.medicineSnapshot !== null &&
    !Array.isArray(row.medicineSnapshot)
      ? (row.medicineSnapshot as Record<string, unknown>)
      : {};

  return {
    id: row.id,
    medicineId: row.medicineId,
    medicineName:
      typeof snap.name === "string" ? snap.name : (row.medicine?.name ?? "MediServe Medicine"),
    medicineSlug:
      typeof snap.slug === "string" ? snap.slug : (row.medicine?.slug ?? row.medicineId),
    packSize: typeof snap.packSize === "string" ? snap.packSize : (row.medicine?.packSize ?? ""),
    imageUrl:
      typeof snap.imageUrl === "string"
        ? snap.imageUrl
        : (row.medicine?.imageUrl ?? "/images/medicines/calciwell-d3-60k-softgels.webp"),
    batchNumber: typeof snap.batchNumber === "string" ? snap.batchNumber : null,
    requiresPrescription: row.requiresPrescriptionSnapshot,
    quantity: row.quantity,
    unitPricePaise: row.unitPricePaise,
    lineTotalPaise: row.lineTotalPaise,
  };
}

const ORDER_DETAIL_INCLUDE = {
  items: {
    orderBy: { id: "asc" },
    include: {
      medicine: {
        select: {
          name: true,
          slug: true,
          packSize: true,
          imageUrl: true,
        },
      },
    },
  },
  payment: true,
  delivery: {
    include: {
      partner: {
        select: { name: true },
      },
      statusHistory: {
        orderBy: { createdAt: "asc" },
      },
    },
  },
  statusHistory: {
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.OrderInclude;

type OrderDetailRow = Prisma.OrderGetPayload<{
  include: typeof ORDER_DETAIL_INCLUDE;
}>;

function buildCustomerOtpView(
  row: OrderDetailRow,
  includeCustomerOtp: boolean
): CustomerDeliveryOtpView | null {
  if (!includeCustomerOtp) {
    return null;
  }

  const deliveryStatus = row.delivery?.status;
  const eligibleStage =
    deliveryStatus === DeliveryStatus.PICKED_UP ||
    deliveryStatus === DeliveryStatus.IN_TRANSIT ||
    deliveryStatus === DeliveryStatus.OUT_FOR_DELIVERY ||
    deliveryStatus === DeliveryStatus.FAILED_ATTEMPT;

  if (!eligibleStage || !row.delivery?.partnerId) {
    return null;
  }

  const now = new Date();
  const isLocked = Boolean(row.deliveryPinLockedUntil && row.deliveryPinLockedUntil > now);
  const consumed = Boolean(row.deliveryPinConsumedAt);
  const expired = Boolean(row.deliveryPinExpiresAt && row.deliveryPinExpiresAt <= now);

  let otp: string | null = null;
  if (!consumed && !isLocked && !expired && row.deliveryPinEncrypted) {
    otp = decryptDeliveryOtpForCustomer(row.deliveryPinEncrypted);
  }

  return {
    otp,
    expiresAt: row.deliveryPinExpiresAt ? row.deliveryPinExpiresAt.toISOString() : null,
    isLocked,
    lockedUntil: row.deliveryPinLockedUntil ? row.deliveryPinLockedUntil.toISOString() : null,
    consumed,
    canView: Boolean(otp),
    canRegenerate: !consumed && !isLocked,
  };
}

async function buildOrderDetailView(
  row: OrderDetailRow,
  options?: { includeCustomerOtp?: boolean }
): Promise<OrderDetailView> {
  const rxIds = parseJsonStringArray(row.prescriptionIds);
  if (row.prescriptionId && !rxIds.includes(row.prescriptionId)) {
    rxIds.unshift(row.prescriptionId);
  }

  const prescriptions =
    rxIds.length > 0
      ? await prisma.prescription.findMany({
          where: { id: { in: rxIds } },
          select: {
            id: true,
            referenceCode: true,
            status: true,
            expiresAt: true,
          },
        })
      : [];

  return {
    id: row.id,
    orderNumber: row.orderNumber,
    status: row.status,
    requiresPrescription: row.requiresPrescription,
    prescriptionIds: rxIds,
    prescriptions: prescriptions.map((rx) => ({
      id: rx.id,
      referenceCode: rx.referenceCode,
      status: rx.status,
      expiresAt: rx.expiresAt.toISOString(),
    })),
    addressSnapshot: parseAddressSnapshot(row.addressSnapshot),
    pricing: {
      currency: "INR",
      subtotalPaise: row.subtotalPaise,
      deliveryFeePaise: row.deliveryFeePaise,
      discountPaise: row.discountPaise,
      taxPaise: row.taxPaise,
      totalPaise: row.totalPaise,
    },
    items: row.items.map(parseOrderItemSnapshot),
    payment: row.payment
      ? {
          id: row.payment.id,
          method: row.payment.method,
          provider: row.payment.provider,
          status: row.payment.status,
          amountPaise: row.payment.amountPaise,
          collectedAmountPaise: row.payment.collectedAmountPaise,
          collectedAt: row.payment.collectedAt ? row.payment.collectedAt.toISOString() : null,
          collectionReference: row.payment.collectionReference,
          reconciliationStatus: row.payment.reconciliationStatus,
          currency: row.payment.currency,
        }
      : null,
    customerOtp: buildCustomerOtpView(row, Boolean(options?.includeCustomerOtp)),
    delivery: row.delivery
      ? {
          id: row.delivery.id,
          status: row.delivery.status,
          partnerAssigned: Boolean(row.delivery.partnerId),
          partnerName: row.delivery.partner?.name ?? null,
          codAmountPaise: row.delivery.codAmountPaise,
          codCollected: row.delivery.codCollected,
          codCollectedAt: row.delivery.codCollectedAt
            ? row.delivery.codCollectedAt.toISOString()
            : null,
          returnInspectionRequired: row.delivery.returnInspectionRequired,
          returnInspectionStatus: row.delivery.returnInspectionStatus,
          failureReason: row.delivery.failureReason,
          assignedAt: row.delivery.assignedAt ? row.delivery.assignedAt.toISOString() : null,
          outForDeliveryAt: row.delivery.outForDeliveryAt
            ? row.delivery.outForDeliveryAt.toISOString()
            : null,
          deliveredAt: row.delivery.deliveredAt ? row.delivery.deliveredAt.toISOString() : null,
          failedAt: row.delivery.failedAt ? row.delivery.failedAt.toISOString() : null,
          statusHistory: row.delivery.statusHistory.map((ev) => ({
            id: ev.id,
            fromStatus: ev.fromStatus,
            toStatus: ev.toStatus,
            note: ev.note,
            createdAt: ev.createdAt.toISOString(),
          })),
        }
      : null,
    timeline: row.statusHistory.map((h) => ({
      id: h.id,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      actorRole: h.actorRole,
      note: h.note,
      createdAt: h.createdAt.toISOString(),
    })),
    canCancel: CUSTOMER_CANCELLABLE_ORDER_STATUSES.includes(row.status),
    cancellationReason: row.cancellationReason,
    fulfillmentBlockedReason: row.fulfillmentBlockedReason,
    inventoryDeductedAt: row.inventoryDeductedAt ? row.inventoryDeductedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
    dispatchedAt: row.dispatchedAt ? row.dispatchedAt.toISOString() : null,
    deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
  };
}

/**
 * Revalidates that all Rx items tied to a checkout/order remain backed by APPROVED,
 * unexpired pharmacist prescriptions within approved quantity boundaries.
 */
async function revalidateCommittedRxForOrderTx(
  tx: Prisma.TransactionClient,
  order: {
    id: string;
    customerId: string;
    checkoutSessionId: string | null;
    prescriptionId: string | null;
    prescriptionIds: Prisma.JsonValue | null;
    requiresPrescription: boolean;
  },
  now: Date
): Promise<void> {
  if (!order.requiresPrescription) return;

  if (order.checkoutSessionId) {
    const allocations = await tx.prescriptionAllocation.findMany({
      where: {
        checkoutSessionId: order.checkoutSessionId,
        status: { in: [ReservationStatus.ACTIVE, ReservationStatus.COMMITTED] },
      },
      include: {
        prescription: {
          select: {
            id: true,
            customerId: true,
            status: true,
            expiresAt: true,
            referenceCode: true,
          },
        },
        approval: {
          select: {
            id: true,
            medicineId: true,
            approvedQuantity: true,
          },
        },
      },
    });

    if (allocations.length === 0) {
      throw new DomainError(
        "RX_APPROVAL_REQUIRED",
        "No valid prescription allocation covers this prescription-required order.",
        409
      );
    }

    for (const alloc of allocations) {
      if (alloc.prescription.customerId !== order.customerId) {
        throw new DomainError(
          "RX_OWNERSHIP_INVALID",
          "Prescription ownership mismatch blocked fulfillment.",
          403
        );
      }
      if (alloc.prescription.status !== PrescriptionStatus.APPROVED) {
        throw new DomainError(
          "RX_INVALIDATED_AT_FULFILLMENT",
          `Prescription ${alloc.prescription.referenceCode} is ${alloc.prescription.status}; fulfillment blocked.`,
          409
        );
      }
      if (alloc.prescription.expiresAt <= now) {
        throw new DomainError(
          "RX_EXPIRED",
          `Prescription ${alloc.prescription.referenceCode} expired before fulfillment.`,
          409
        );
      }
      if (alloc.quantity > alloc.approval.approvedQuantity) {
        throw new DomainError(
          "RX_QUANTITY_EXCEEDED",
          "Order quantity exceeds pharmacist-approved prescription quantity.",
          409
        );
      }
    }
    return;
  }

  // Fallback check if order links prescriptionId directly without session
  const ids = parseJsonStringArray(order.prescriptionIds);
  if (order.prescriptionId && !ids.includes(order.prescriptionId)) {
    ids.push(order.prescriptionId);
  }
  if (ids.length === 0) {
    throw new DomainError(
      "RX_APPROVAL_REQUIRED",
      "Verified prescription missing for prescription-required order.",
      409
    );
  }

  const rxRows = await tx.prescription.findMany({
    where: { id: { in: ids } },
    select: { id: true, customerId: true, status: true, expiresAt: true },
  });

  for (const rx of rxRows) {
    if (
      rx.customerId !== order.customerId ||
      rx.status !== PrescriptionStatus.APPROVED ||
      rx.expiresAt <= now
    ) {
      throw new DomainError(
        "RX_INVALIDATED_AT_FULFILLMENT",
        "Order blocked because linked prescription approval is no longer active.",
        409
      );
    }
  }
}

/**
 * Releases uncommitted reserved stock back to InventoryBatch in deterministic batch ID order.
 */
async function releaseCommittedReservationBatchesTx(
  tx: Prisma.TransactionClient,
  reservationId: string,
  now: Date
): Promise<number> {
  const lockedRes = await tx.$queryRaw<Array<{ id: string; status: ReservationStatus }>>(
    Prisma.sql`
      SELECT id, status
      FROM "StockReservation"
      WHERE id = ${reservationId}
      FOR UPDATE
    `
  );

  const res = lockedRes[0];
  if (
    !res ||
    (res.status !== ReservationStatus.ACTIVE && res.status !== ReservationStatus.COMMITTED)
  ) {
    return 0;
  }

  const items = await tx.stockReservationItem.findMany({
    where: { reservationId: res.id },
    select: { batchId: true, quantity: true },
  });

  const qtyByBatchId = new Map<string, number>();
  for (const item of items) {
    qtyByBatchId.set(item.batchId, (qtyByBatchId.get(item.batchId) ?? 0) + item.quantity);
  }

  const sortedBatchIds = Array.from(qtyByBatchId.keys()).sort();
  if (sortedBatchIds.length > 0) {
    await tx.$queryRaw(
      Prisma.sql`
        SELECT id FROM "InventoryBatch"
        WHERE id IN (${Prisma.join(sortedBatchIds)})
        ORDER BY id ASC
        FOR UPDATE
      `
    );
  }

  let totalReleased = 0;
  for (const batchId of sortedBatchIds) {
    const qty = qtyByBatchId.get(batchId) ?? 0;
    if (qty <= 0) continue;
    await tx.$executeRaw(
      Prisma.sql`
        UPDATE "InventoryBatch"
        SET "quantityReserved" = GREATEST(0, "quantityReserved" - ${qty})
        WHERE id = ${batchId}
      `
    );
    totalReleased += qty;
  }

  await tx.stockReservation.update({
    where: { id: res.id },
    data: {
      status: ReservationStatus.RELEASED,
      releasedAt: now,
    },
  });

  return totalReleased;
}

/**
 * Deducts physical batch inventory idempotently ONCE upon approved dispatch (`OUT_FOR_DELIVERY`).
 */
export async function deductPhysicalInventoryOnceOnDispatchTx(
  tx: Prisma.TransactionClient,
  orderId: string,
  now: Date
): Promise<boolean> {
  // Conditional atomic check ensures physical deduction runs at most once per order.
  const claimResult = await tx.$executeRaw(
    Prisma.sql`
      UPDATE "Order"
      SET "inventoryDeductedAt" = ${now},
          "dispatchedAt" = COALESCE("dispatchedAt", ${now})
      WHERE id = ${orderId}
        AND "inventoryDeductedAt" IS NULL
    `
  );

  if (claimResult !== 1) {
    return false;
  }

  const orderItems = await tx.orderItem.findMany({
    where: { orderId },
    select: { batchId: true, medicineId: true, quantity: true },
  });

  const qtyByBatchId = new Map<string, number>();
  for (const item of orderItems) {
    if (!item.batchId) {
      throw new DomainError(
        "BATCH_ALLOCATION_MISSING",
        "Cannot dispatch order item without allocated inventory batch.",
        409
      );
    }
    qtyByBatchId.set(item.batchId, (qtyByBatchId.get(item.batchId) ?? 0) + item.quantity);
  }

  const sortedBatchIds = Array.from(qtyByBatchId.keys()).sort();
  if (sortedBatchIds.length === 0) return true;

  const batchRows = await tx.$queryRaw<
    Array<{ id: string; medicineId: string; quantityAvailable: number }>
  >(
    Prisma.sql`
      SELECT id, "medicineId", "quantityAvailable" FROM "InventoryBatch"
      WHERE id IN (${Prisma.join(sortedBatchIds)})
      ORDER BY id ASC
      FOR UPDATE
    `
  );
  const batchBeforeMap = new Map(batchRows.map((b) => [b.id, b]));

  for (const batchId of sortedBatchIds) {
    const deductQty = qtyByBatchId.get(batchId) ?? 0;
    const before = batchBeforeMap.get(batchId);
    const updated = await tx.$executeRaw(
      Prisma.sql`
        UPDATE "InventoryBatch"
        SET "quantityAvailable" = "quantityAvailable" - ${deductQty},
            "quantityReserved" = "quantityReserved" - ${deductQty}
        WHERE id = ${batchId}
          AND "quantityAvailable" >= ${deductQty}
          AND "quantityReserved" >= ${deductQty}
      `
    );
    if (updated !== 1) {
      throw new DomainError(
        "INSUFFICIENT_BATCH_INVENTORY",
        "Physical batch quantity guard blocked dispatch deduction.",
        409
      );
    }

    if (before) {
      await tx.inventoryMovement.create({
        data: {
          batchId,
          medicineId: before.medicineId,
          movementType: InventoryMovementType.STOCK_FULFILLED,
          previousQuantity: before.quantityAvailable,
          quantityChange: -deductQty,
          resultingQuantity: before.quantityAvailable - deductQty,
          reason: `Dispatched for fulfillment on order ${orderId}`,
          referenceType: "Order",
          referenceId: orderId,
        },
      });
    }
  }

  return true;
}

export const orderServerService = {
  /**
   * Transaction-safe Cash on Delivery order placement from an active FEFO checkout session.
   * Revalidates address ownership, server pricing, non-expired non-quarantined batches,
   * prescription approvals, and converts active stock reservation to COMMITTED.
   */
  async placeCodOrder(
    actor: AuthenticatedActor,
    input: {
      checkoutSessionId: string;
      paymentMethod: PaymentMethod;
      idempotencyKey: string;
    },
    meta?: RequestAuditMeta
  ): Promise<{ order: OrderDetailView; idempotentReplay: boolean }> {
    if (actor.role !== UserRole.CUSTOMER) {
      throw new AuthorizationError(
        "FORBIDDEN",
        "Only customer accounts can place medicine orders.",
        403
      );
    }

    if (input.paymentMethod !== PaymentMethod.CASH_ON_DELIVERY) {
      throw new DomainError(
        "UNSUPPORTED_PAYMENT_METHOD",
        "Online payments are not enabled yet. Only Cash on Delivery is supported.",
        400
      );
    }

    const platformSettings = await prisma.platformSettings.findUnique({
      where: { id: "default" },
    });
    if (platformSettings && !platformSettings.codEnabled) {
      throw new DomainError(
        "COD_DISABLED",
        "Cash on Delivery checkout is temporarily paused by pharmacy administration.",
        409
      );
    }

    const now = new Date();
    const env = getEnv();

    // Release expired reservations first so stale sessions are marked EXPIRED cleanly.
    await checkoutServerService.expireStaleCheckouts(now, meta);

    // Fast path idempotency replay check
    const existingByKey = await prisma.order.findUnique({
      where: {
        customerId_idempotencyKey: {
          customerId: actor.userId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      include: ORDER_DETAIL_INCLUDE,
    });
    if (existingByKey) {
      return { order: await buildOrderDetailView(existingByKey), idempotentReplay: true };
    }

    let rejectionAudit: { code: string; message: string; details?: unknown } | null = null;

    try {
      const txResult = await prisma.$transaction(async (tx) => {
        // Lock customer row to serialize duplicate/concurrent placement attempts
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "User" WHERE id = ${actor.userId} FOR UPDATE`);

        const lockedByKey = await tx.order.findUnique({
          where: {
            customerId_idempotencyKey: {
              customerId: actor.userId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          select: { id: true },
        });
        if (lockedByKey) {
          return { orderId: lockedByKey.id, idempotentReplay: true as const };
        }

        const lockedSessions = await tx.$queryRaw<
          Array<{
            id: string;
            customerId: string;
            status: CheckoutStatus;
            expiresAt: Date;
            addressId: string | null;
            subtotalPaise: number;
            totalPaise: number;
          }>
        >(
          Prisma.sql`
            SELECT id, "customerId", status, "expiresAt", "addressId", "subtotalPaise", "totalPaise"
            FROM "CheckoutSession"
            WHERE id = ${input.checkoutSessionId}
            FOR UPDATE
          `
        );

        const session = lockedSessions[0];
        if (!session) {
          throw new DomainError("CHECKOUT_NOT_FOUND", "Checkout session not found.", 404);
        }
        if (session.customerId !== actor.userId) {
          throw new AuthorizationError(
            "FORBIDDEN",
            "Checkout session does not belong to your account.",
            403
          );
        }
        if (session.status === CheckoutStatus.COMPLETED) {
          throw new DomainError(
            "CHECKOUT_ALREADY_COMPLETED",
            "An order has already been placed for this checkout session.",
            409
          );
        }
        if (
          session.status === CheckoutStatus.EXPIRED ||
          session.status === CheckoutStatus.CANCELLED ||
          session.expiresAt <= now
        ) {
          throw new DomainError(
            "RESERVATION_EXPIRED",
            "Your checkout stock reservation has expired or was cancelled. Please reserve stock again.",
            409
          );
        }
        if (session.status !== CheckoutStatus.READY_FOR_PAYMENT) {
          throw new DomainError(
            "CHECKOUT_NOT_READY",
            "Checkout session is not ready for order placement.",
            409
          );
        }

        if (session.addressId) {
          const addr = await tx.address.findUnique({
            where: { id: session.addressId },
            select: { userId: true },
          });
          if (addr && addr.userId !== actor.userId) {
            throw new AuthorizationError(
              "FORBIDDEN",
              "Selected delivery address ownership validation failed.",
              403
            );
          }
        }

        const lockedReservations = await tx.$queryRaw<
          Array<{ id: string; status: ReservationStatus; expiresAt: Date }>
        >(
          Prisma.sql`
            SELECT id, status, "expiresAt"
            FROM "StockReservation"
            WHERE "checkoutSessionId" = ${session.id}
            FOR UPDATE
          `
        );
        const reservation = lockedReservations[0];
        if (
          !reservation ||
          reservation.status !== ReservationStatus.ACTIVE ||
          reservation.expiresAt <= now
        ) {
          throw new DomainError(
            "RESERVATION_EXPIRED",
            "Active stock reservation is expired or unavailable.",
            409
          );
        }

        const resItems = await tx.stockReservationItem.findMany({
          where: { reservationId: reservation.id },
          include: {
            medicine: {
              select: {
                id: true,
                name: true,
                slug: true,
                genericName: true,
                manufacturer: true,
                form: true,
                strength: true,
                packSize: true,
                pricePaise: true,
                requiresPrescription: true,
                imageUrl: true,
                isActive: true,
              },
            },
          },
        });

        if (resItems.length === 0) {
          throw new DomainError("EMPTY_RESERVATION", "Reserved checkout contains no items.", 400);
        }

        // Group reserved quantities per medicine to verify current server pricing
        const qtyByMed = new Map<
          string,
          { quantity: number; medicine: (typeof resItems)[number]["medicine"] }
        >();
        for (const item of resItems) {
          if (!item.medicine.isActive) {
            throw new DomainError(
              "MEDICINE_INACTIVE",
              `${item.medicine.name} is no longer active for purchase.`,
              409
            );
          }
          const prev = qtyByMed.get(item.medicineId);
          if (prev) {
            prev.quantity += item.quantity;
          } else {
            qtyByMed.set(item.medicineId, { quantity: item.quantity, medicine: item.medicine });
          }
        }

        const recomputedPricing = calculateServerCheckoutPricing(
          Array.from(qtyByMed.entries()).map(([medicineId, info]) => ({
            medicineId,
            quantity: info.quantity,
            unitPricePaise: info.medicine.pricePaise,
          }))
        );

        if (recomputedPricing.totalPaise !== session.totalPaise) {
          throw new DomainError(
            "PRICE_CHANGED",
            "Medicine pricing changed while checkout was open. Cancel and start a refreshed checkout.",
            409,
            {
              sessionTotalPaise: session.totalPaise,
              currentTotalPaise: recomputedPricing.totalPaise,
            }
          );
        }

        // Lock batches in sorted ID order & confirm validity
        const minCutoff = getFefoMinExpiryCutoff(now, env.FEFO_MIN_SHELF_LIFE_DAYS);
        const batchIds = Array.from(new Set(resItems.map((i) => i.batchId))).sort();
        const lockedBatches = await tx.$queryRaw<
          Array<{
            id: string;
            batchNumber: string;
            quantityAvailable: number;
            quantityReserved: number;
            expiryDate: Date;
            isActive: boolean;
            isQuarantined: boolean;
            isRecalled: boolean;
          }>
        >(
          Prisma.sql`
            SELECT id, "batchNumber", "quantityAvailable", "quantityReserved", "expiryDate", "isActive", "isQuarantined", "isRecalled"
            FROM "InventoryBatch"
            WHERE id IN (${Prisma.join(batchIds)})
            ORDER BY id ASC
            FOR UPDATE
          `
        );

        const batchMap = new Map(lockedBatches.map((b) => [b.id, b]));
        for (const item of resItems) {
          const b = batchMap.get(item.batchId);
          if (
            !b ||
            !b.isActive ||
            b.isQuarantined ||
            b.isRecalled ||
            b.expiryDate <= minCutoff ||
            b.quantityReserved < item.quantity ||
            b.quantityAvailable < b.quantityReserved
          ) {
            throw new DomainError(
              "BATCH_UNAVAILABLE",
              `Reserved batch for ${item.medicine.name} is no longer eligible for fulfillment.`,
              409
            );
          }
        }

        // Load foundational order & lock FOR UPDATE
        const lockedOrders = await tx.$queryRaw<
          Array<{
            id: string;
            customerId: string;
            status: OrderStatus;
            checkoutSessionId: string | null;
            prescriptionId: string | null;
            prescriptionIds: Prisma.JsonValue | null;
            requiresPrescription: boolean;
            totalPaise: number;
          }>
        >(
          Prisma.sql`
            SELECT id, "customerId", status, "checkoutSessionId", "prescriptionId", "prescriptionIds", "requiresPrescription", "totalPaise"
            FROM "Order"
            WHERE "checkoutSessionId" = ${session.id}
            FOR UPDATE
          `
        );

        const orderRow = lockedOrders[0];
        if (!orderRow) {
          throw new DomainError(
            "ORDER_FOUNDATION_MISSING",
            "Foundational checkout order missing.",
            404
          );
        }

        // Revalidate prescription approvals & approved qty inside TX before committing
        if (orderRow.requiresPrescription) {
          const rxAllocs = await tx.prescriptionAllocation.findMany({
            where: {
              checkoutSessionId: session.id,
              status: ReservationStatus.ACTIVE,
            },
            include: {
              prescription: {
                select: {
                  id: true,
                  customerId: true,
                  status: true,
                  expiresAt: true,
                  referenceCode: true,
                },
              },
              approval: {
                select: { id: true, approvedQuantity: true },
              },
            },
          });

          if (rxAllocs.length === 0) {
            throw new DomainError(
              "RX_APPROVAL_REQUIRED",
              "Pharmacist prescription approval required before order confirmation.",
              409
            );
          }

          for (const alloc of rxAllocs) {
            if (
              alloc.prescription.customerId !== actor.userId ||
              alloc.prescription.status !== PrescriptionStatus.APPROVED
            ) {
              throw new DomainError(
                "RX_REJECTED_OR_REVOKED",
                `Prescription ${alloc.prescription.referenceCode} is ${alloc.prescription.status}.`,
                409
              );
            }
            if (alloc.prescription.expiresAt <= now) {
              throw new DomainError(
                "RX_EXPIRED",
                `Prescription ${alloc.prescription.referenceCode} has expired.`,
                409
              );
            }
            const usedOther = await tx.prescriptionAllocation.aggregate({
              where: {
                approvalId: alloc.approvalId,
                id: { not: alloc.id },
                OR: [
                  { status: ReservationStatus.COMMITTED },
                  { status: ReservationStatus.ACTIVE, expiresAt: { gt: now } },
                ],
              },
              _sum: { quantity: true },
            });
            const usedTotal = (usedOther._sum.quantity ?? 0) + alloc.quantity;
            if (usedTotal > alloc.approval.approvedQuantity) {
              throw new DomainError(
                "RX_QUANTITY_EXCEEDED",
                "Approved prescription quantity has been exhausted by another order.",
                409
              );
            }
          }

          await tx.prescriptionAllocation.updateMany({
            where: { checkoutSessionId: session.id, status: ReservationStatus.ACTIVE },
            data: { status: ReservationStatus.COMMITTED },
          });
        }

        // Convert StockReservation -> COMMITTED (prevents expiration release without physical deduction yet)
        await tx.stockReservation.update({
          where: { id: reservation.id },
          data: {
            status: ReservationStatus.COMMITTED,
            committedAt: now,
          },
        });

        await tx.checkoutSession.update({
          where: { id: session.id },
          data: {
            status: CheckoutStatus.COMPLETED,
            completedAt: now,
          },
        });

        // Enrich OrderItems with full immutable snapshot including imageUrl & productId
        const existingOrderItems = await tx.orderItem.findMany({
          where: { orderId: orderRow.id },
          select: { id: true, medicineId: true, batchId: true },
        });
        const medLookup = new Map(resItems.map((r) => [r.medicineId, r.medicine]));
        for (const oItem of existingOrderItems) {
          const med = medLookup.get(oItem.medicineId);
          const batch = oItem.batchId ? batchMap.get(oItem.batchId) : undefined;
          if (med) {
            await tx.orderItem.update({
              where: { id: oItem.id },
              data: {
                medicineSnapshot: {
                  productId: med.id,
                  name: med.name,
                  slug: med.slug,
                  genericName: med.genericName,
                  manufacturer: med.manufacturer,
                  form: med.form,
                  strength: med.strength,
                  packSize: med.packSize,
                  imageUrl: med.imageUrl,
                  batchNumber: batch?.batchNumber ?? null,
                } as Prisma.InputJsonValue,
              },
            });
          }
        }

        // Transition Order PENDING_PAYMENT -> CONFIRMED (never automatically mark paid!)
        assertValidOrderTransition(orderRow.status, OrderStatus.CONFIRMED);
        await tx.order.update({
          where: { id: orderRow.id },
          data: {
            status: OrderStatus.CONFIRMED,
            paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
            idempotencyKey: input.idempotencyKey,
            confirmedAt: now,
            expiresAt: null,
          },
        });

        await tx.orderStatusHistory.create({
          data: {
            orderId: orderRow.id,
            fromStatus: orderRow.status,
            toStatus: OrderStatus.CONFIRMED,
            changedById: actor.userId,
            actorRole: actor.role,
            note: "Order confirmed with Cash on Delivery (payment pending until doorstep collection).",
          },
        });

        // Create COD Payment record strictly with status = PENDING
        await tx.payment.create({
          data: {
            orderId: orderRow.id,
            method: PaymentMethod.CASH_ON_DELIVERY,
            provider: "COD",
            razorpayOrderId: null,
            amountPaise: orderRow.totalPaise,
            currency: "INR",
            status: PaymentStatus.PENDING,
            reconciliationStatus: "PENDING_CASH_COLLECTION",
            idempotencyKey: `cod_pay_${orderRow.id}`,
          },
        });

        // Initialize foundational Delivery + DeliveryStatusHistory
        const delivery = await tx.delivery.create({
          data: {
            orderId: orderRow.id,
            status: DeliveryStatus.PENDING_ASSIGNMENT,
            codAmountPaise: orderRow.totalPaise,
          },
          select: { id: true },
        });

        await tx.deliveryStatusHistory.create({
          data: {
            deliveryId: delivery.id,
            fromStatus: null,
            toStatus: DeliveryStatus.PENDING_ASSIGNMENT,
            changedById: actor.userId,
            actorRole: actor.role,
            note: "Delivery record initialized awaiting pharmacy preparation and partner assignment.",
          },
        });

        // Clear ONLY purchased medicine quantities from Cart, preserving any unpurchased items
        const cart = await tx.cart.findUnique({
          where: { userId: actor.userId },
          select: {
            id: true,
            items: { select: { id: true, medicineId: true, quantity: true } },
          },
        });

        if (cart) {
          for (const cartItem of cart.items) {
            const purchasedInfo = qtyByMed.get(cartItem.medicineId);
            if (!purchasedInfo) continue; // Unrelated item remains untouched in cart

            if (cartItem.quantity <= purchasedInfo.quantity) {
              await tx.cartItem.delete({ where: { id: cartItem.id } });
            } else {
              await tx.cartItem.update({
                where: { id: cartItem.id },
                data: { quantity: cartItem.quantity - purchasedInfo.quantity },
              });
            }
          }
        }

        return {
          orderId: orderRow.id,
          deliveryId: delivery.id,
          totalPaise: orderRow.totalPaise,
          idempotentReplay: false as const,
        };
      });

      const orderRow = await prisma.order.findUniqueOrThrow({
        where: { id: txResult.orderId },
        include: ORDER_DETAIL_INCLUDE,
      });
      const view = await buildOrderDetailView(orderRow);

      if (!txResult.idempotentReplay) {
        await recordAuditLog({
          actorId: actor.userId,
          actorRole: actor.role,
          action: "ORDER_CONFIRMED_COD",
          entityType: "Order",
          entityId: view.id,
          metadata: {
            orderNumber: view.orderNumber,
            paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
            paymentStatus: PaymentStatus.PENDING,
            totalPaise: view.pricing.totalPaise,
            requiresPrescription: view.requiresPrescription,
          },
          ipAddress: meta?.ipAddress ?? null,
          userAgent: meta?.userAgent ?? null,
        });
      }

      return { order: view, idempotentReplay: txResult.idempotentReplay };
    } catch (err) {
      if (err instanceof DomainError) {
        rejectionAudit = {
          code: err.code,
          message: err.message,
          details: err.details,
        };
      }
      if (rejectionAudit) {
        await recordAuditLog({
          actorId: actor.userId,
          actorRole: actor.role,
          action: "ORDER_PLACEMENT_REJECTED",
          entityType: "CheckoutSession",
          entityId: input.checkoutSessionId,
          metadata: rejectionAudit as Prisma.InputJsonValue,
          ipAddress: meta?.ipAddress ?? null,
          userAgent: meta?.userAgent ?? null,
        });
      }
      throw err;
    }
  },

  async listCustomerOrders(
    customerId: string,
    query: { search?: string; status?: OrderStatus; page?: number; pageSize?: number } = {}
  ): Promise<PaginatedCustomerOrders> {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(30, Math.max(1, query.pageSize ?? 10));
    const skip = (page - 1) * pageSize;

    const where: Prisma.OrderWhereInput = {
      customerId,
      status: query.status
        ? query.status
        : { notIn: [OrderStatus.PENDING_PAYMENT, OrderStatus.EXPIRED] },
      ...(query.search
        ? {
            OR: [
              { orderNumber: { contains: query.search, mode: "insensitive" } },
              {
                items: {
                  some: {
                    medicine: {
                      name: { contains: query.search, mode: "insensitive" },
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [totalCount, rows] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        orderBy: [{ createdAt: "desc" }],
        skip,
        take: pageSize,
        include: {
          payment: {
            select: { method: true, status: true },
          },
          items: {
            include: {
              medicine: {
                select: { name: true, imageUrl: true },
              },
            },
          },
        },
      }),
    ]);

    const orders: OrderSummaryView[] = rows.map((row) => {
      const seenMedIds = new Set<string>();
      const thumbnails: Array<{ medicineName: string; imageUrl: string }> = [];
      let itemCount = 0;

      for (const item of row.items) {
        itemCount += item.quantity;
        if (!seenMedIds.has(item.medicineId)) {
          seenMedIds.add(item.medicineId);
          const snap =
            typeof item.medicineSnapshot === "object" &&
            item.medicineSnapshot !== null &&
            !Array.isArray(item.medicineSnapshot)
              ? (item.medicineSnapshot as Record<string, unknown>)
              : {};
          thumbnails.push({
            medicineName:
              typeof snap.name === "string" ? snap.name : (item.medicine?.name ?? "MediServe Item"),
            imageUrl:
              typeof snap.imageUrl === "string"
                ? snap.imageUrl
                : (item.medicine?.imageUrl ?? "/images/medicines/calciwell-d3-60k-softgels.webp"),
          });
        }
      }

      return {
        id: row.id,
        orderNumber: row.orderNumber,
        status: row.status,
        paymentMethod: row.paymentMethod ?? row.payment?.method ?? null,
        paymentStatus: row.payment?.status ?? null,
        requiresPrescription: row.requiresPrescription,
        totalPaise: row.totalPaise,
        itemCount,
        thumbnails,
        canCancel: CUSTOMER_CANCELLABLE_ORDER_STATUSES.includes(row.status),
        createdAt: row.createdAt.toISOString(),
        confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
        deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
      };
    });

    return {
      orders,
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    };
  },

  async getOrderDetail(actor: AuthenticatedActor, orderId: string): Promise<OrderDetailView> {
    const row = await prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });

    if (!row) {
      throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
    }

    if (actor.role === UserRole.DELIVERY_PARTNER) {
      if (row.delivery?.partnerId !== actor.userId) {
        throw new AuthorizationError(
          "FORBIDDEN",
          "You do not have permission to view this delivery order.",
          403
        );
      }
    } else if (actor.role === UserRole.PHARMACIST) {
      // Pharmacists can inspect Rx orders or pharmacy fulfillment queue
      if (!row.requiresPrescription && row.customerId !== actor.userId) {
        throw new AuthorizationError(
          "FORBIDDEN",
          "Pharmacist order access is limited to prescription-related orders.",
          403
        );
      }
    } else {
      assertOwnerOrRole(actor, row.customerId, [UserRole.ADMIN]);
    }

    return buildOrderDetailView(row, {
      includeCustomerOtp: actor.role === UserRole.CUSTOMER && row.customerId === actor.userId,
    });
  },

  /**
   * Customer-initiated cancellation eligible only BEFORE dispatch.
   * Releases committed stock reservation back to sellable inventory atomically,
   * never touching physical quantityAvailable because pre-dispatch stock was only reserved.
   */
  async cancelCustomerOrder(
    actor: AuthenticatedActor,
    orderId: string,
    reason: string,
    meta?: RequestAuditMeta
  ): Promise<{ order: OrderDetailView; releasedUnits: number; alreadyCancelled: boolean }> {
    if (actor.role !== UserRole.CUSTOMER) {
      throw new AuthorizationError(
        "FORBIDDEN",
        "Use the staff workflow endpoint for staff cancellations.",
        403
      );
    }

    const now = new Date();
    const cleanReason = reason.trim();

    const platformSettings = await prisma.platformSettings.findUnique({
      where: { id: "default" },
    });
    if (platformSettings && !platformSettings.allowCustomerPreDispatchCancel) {
      throw new DomainError(
        "CANCELLATION_DISABLED",
        "Self-service pre-dispatch order cancellation is disabled by platform policy. Contact pharmacy support.",
        409
      );
    }

    const preCheck = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, customerId: true },
    });
    if (!preCheck) {
      throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
    }
    if (preCheck.customerId !== actor.userId) {
      throw new AuthorizationError("FORBIDDEN", "Access denied for this order.", 403);
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const lockedOrders = await tx.$queryRaw<
        Array<{
          id: string;
          status: OrderStatus;
          checkoutSessionId: string | null;
          stockReservationId: string | null;
          inventoryDeductedAt: Date | null;
        }>
      >(
        Prisma.sql`
          SELECT id, status, "checkoutSessionId", "stockReservationId", "inventoryDeductedAt"
          FROM "Order"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const order = lockedOrders[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }

      if (order.status === OrderStatus.CANCELLED) {
        return { releasedUnits: 0, alreadyCancelled: true };
      }

      if (
        !CUSTOMER_CANCELLABLE_ORDER_STATUSES.includes(order.status) ||
        order.inventoryDeductedAt !== null
      ) {
        throw new DomainError(
          "CANCELLATION_WINDOW_CLOSED",
          `Order in status ${order.status} is already ready for dispatch or dispatched and cannot be cancelled directly.`,
          409
        );
      }

      assertValidOrderTransition(order.status, OrderStatus.CANCELLED);

      let releasedUnits = 0;
      if (order.stockReservationId) {
        releasedUnits = await releaseCommittedReservationBatchesTx(
          tx,
          order.stockReservationId,
          now
        );
      }

      if (order.checkoutSessionId) {
        await tx.prescriptionAllocation.updateMany({
          where: {
            checkoutSessionId: order.checkoutSessionId,
            status: { in: [ReservationStatus.ACTIVE, ReservationStatus.COMMITTED] },
          },
          data: {
            status: ReservationStatus.RELEASED,
            releasedAt: now,
          },
        });
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.CANCELLED,
          cancelledAt: now,
          cancelledById: actor.userId,
          cancellationReason: cleanReason,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: OrderStatus.CANCELLED,
          changedById: actor.userId,
          actorRole: actor.role,
          note: cleanReason,
        },
      });

      await tx.payment.updateMany({
        where: {
          orderId: order.id,
          status: { in: [PaymentStatus.PENDING, PaymentStatus.INITIATED] },
        },
        data: {
          status: PaymentStatus.CANCELLED,
          reconciliationStatus: "CANCELLED_PRE_DISPATCH",
        },
      });

      const delivery = await tx.delivery.findUnique({
        where: { orderId: order.id },
        select: { id: true, status: true },
      });
      if (delivery) {
        await tx.delivery.update({
          where: { id: delivery.id },
          data: {
            failureReason: "Order cancelled by customer prior to dispatch",
            deliveryNotes: cleanReason,
          },
        });
      }

      return { releasedUnits, alreadyCancelled: false };
    });

    if (!outcome.alreadyCancelled) {
      await recordAuditLog({
        actorId: actor.userId,
        actorRole: actor.role,
        action: "ORDER_CANCELLED_BY_CUSTOMER",
        entityType: "Order",
        entityId: orderId,
        metadata: {
          reason: cleanReason,
          releasedUnits: outcome.releasedUnits,
        },
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
      });
    }

    const updated = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });

    return {
      order: await buildOrderDetailView(updated),
      releasedUnits: outcome.releasedUnits,
      alreadyCancelled: outcome.alreadyCancelled,
    };
  },

  /**
   * Authorized staff order lifecycle progression (`CONFIRMED -> PROCESSING -> PACKED ->
   * READY_FOR_DISPATCH -> OUT_FOR_DELIVERY -> DELIVERED / DELIVERY_FAILED / RETURNED`).
   * Enforces state machine, role matrix, Rx revalidation, and idempotent dispatch deduction.
   */
  async transitionOrderStatus(
    actor: AuthenticatedActor,
    orderId: string,
    input: { toStatus: OrderStatus; note?: string },
    meta?: RequestAuditMeta
  ): Promise<{ order: OrderDetailView; physicalInventoryDeducted: boolean }> {
    const now = new Date();
    const note = input.note?.trim() || null;

    if (actor.role === UserRole.CUSTOMER) {
      throw new AuthorizationError(
        "FORBIDDEN",
        "Customers cannot alter pharmacy or delivery lifecycle statuses.",
        403
      );
    }

    const txOutcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          customerId: string;
          status: OrderStatus;
          checkoutSessionId: string | null;
          stockReservationId: string | null;
          prescriptionId: string | null;
          prescriptionIds: Prisma.JsonValue | null;
          requiresPrescription: boolean;
          inventoryDeductedAt: Date | null;
        }>
      >(
        Prisma.sql`
          SELECT id, "customerId", status, "checkoutSessionId", "stockReservationId", "prescriptionId", "prescriptionIds", "requiresPrescription", "inventoryDeductedAt"
          FROM "Order"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const order = locked[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }

      if (actor.role === UserRole.DELIVERY_PARTNER) {
        const deliv = await tx.delivery.findUnique({
          where: { orderId: order.id },
          select: { partnerId: true },
        });
        if (!deliv || deliv.partnerId !== actor.userId) {
          throw new AuthorizationError(
            "FORBIDDEN",
            "Delivery partner can update only assigned deliveries.",
            403
          );
        }
      }

      assertValidOrderTransition(order.status, input.toStatus);
      assertRoleCanTransitionOrder(actor.role, order.status, input.toStatus);

      // Always revalidate linked prescription approval and batch eligibility before pharmacy prep or dispatch
      if (FULFILLMENT_RX_GATED_TARGET_STATUSES.includes(input.toStatus)) {
        await revalidateCommittedRxForOrderTx(tx, order, now);

        const itemBatches = await tx.orderItem.findMany({
          where: { orderId: order.id },
          include: {
            batch: {
              select: {
                id: true,
                batchNumber: true,
                isActive: true,
                isQuarantined: true,
                isRecalled: true,
                expiryDate: true,
              },
            },
            medicine: { select: { name: true, isActive: true } },
          },
        });
        for (const item of itemBatches) {
          if (!item.medicine.isActive) {
            throw new DomainError(
              "MEDICINE_INACTIVE",
              `${item.medicine.name} is inactive and cannot be fulfilled.`,
              409
            );
          }
          if (!item.batch) {
            throw new DomainError(
              "BATCH_ALLOCATION_MISSING",
              `Allocated inventory batch missing for ${item.medicine.name}.`,
              409
            );
          }
          if (item.batch.isRecalled) {
            throw new DomainError(
              "BATCH_UNSUITABLE_FOR_FULFILLMENT",
              `Batch ${item.batch.batchNumber} (${item.medicine.name}) is recalled and blocked from fulfillment.`,
              409
            );
          }
          if (item.batch.isQuarantined) {
            throw new DomainError(
              "BATCH_UNSUITABLE_FOR_FULFILLMENT",
              `Batch ${item.batch.batchNumber} (${item.medicine.name}) is quarantined and blocked from fulfillment.`,
              409
            );
          }
          if (!item.batch.isActive || item.batch.expiryDate <= now) {
            throw new DomainError(
              "BATCH_UNSUITABLE_FOR_FULFILLMENT",
              `Batch ${item.batch.batchNumber} (${item.medicine.name}) is expired or inactive and cannot be packed or dispatched.`,
              409
            );
          }
        }
      }

      let physicalInventoryDeducted = false;
      if (input.toStatus === OrderStatus.OUT_FOR_DELIVERY) {
        physicalInventoryDeducted = await deductPhysicalInventoryOnceOnDispatchTx(
          tx,
          order.id,
          now
        );
      }

      if (
        (input.toStatus === OrderStatus.CANCELLED ||
          input.toStatus === OrderStatus.CANCELLED_RX_REJECTED) &&
        order.inventoryDeductedAt === null &&
        order.stockReservationId
      ) {
        await releaseCommittedReservationBatchesTx(tx, order.stockReservationId, now);
        if (order.checkoutSessionId) {
          await tx.prescriptionAllocation.updateMany({
            where: {
              checkoutSessionId: order.checkoutSessionId,
              status: { in: [ReservationStatus.ACTIVE, ReservationStatus.COMMITTED] },
            },
            data: { status: ReservationStatus.RELEASED, releasedAt: now },
          });
        }
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: input.toStatus,
          ...(input.toStatus === OrderStatus.PROCESSING ? { fulfillmentBlockedReason: null } : {}),
          ...(input.toStatus === OrderStatus.FULFILLMENT_BLOCKED
            ? {
                fulfillmentBlockedReason:
                  note ?? "Fulfillment held pending prescription or inventory verification.",
              }
            : {}),
          ...(input.toStatus === OrderStatus.OUT_FOR_DELIVERY ? { dispatchedAt: now } : {}),
          ...(input.toStatus === OrderStatus.DELIVERED ? { deliveredAt: now } : {}),
          ...(input.toStatus === OrderStatus.CANCELLED ||
          input.toStatus === OrderStatus.CANCELLED_RX_REJECTED
            ? {
                cancelledAt: now,
                cancelledById: actor.userId,
                cancellationReason: note ?? `Cancelled (${input.toStatus})`,
              }
            : {}),
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: input.toStatus,
          changedById: actor.userId,
          actorRole: actor.role,
          note,
        },
      });

      // Synchronize Delivery status cleanly when order progresses to delivery outcomes
      const delivery = await tx.delivery.findUnique({
        where: { orderId: order.id },
        select: { id: true, status: true },
      });

      if (delivery) {
        let nextDeliveryStatus: DeliveryStatus | null = null;
        if (input.toStatus === OrderStatus.OUT_FOR_DELIVERY) {
          nextDeliveryStatus = DeliveryStatus.OUT_FOR_DELIVERY;
        } else if (input.toStatus === OrderStatus.DELIVERED) {
          nextDeliveryStatus = DeliveryStatus.DELIVERED;
        } else if (input.toStatus === OrderStatus.DELIVERY_FAILED) {
          nextDeliveryStatus = DeliveryStatus.FAILED;
        } else if (input.toStatus === OrderStatus.RETURNED) {
          nextDeliveryStatus = DeliveryStatus.RETURNED;
        }

        if (nextDeliveryStatus && delivery.status !== nextDeliveryStatus) {
          assertValidDeliveryTransition(delivery.status, nextDeliveryStatus);
          const isPostDispatchFailure =
            nextDeliveryStatus === DeliveryStatus.FAILED ||
            nextDeliveryStatus === DeliveryStatus.RETURNED;

          await tx.delivery.update({
            where: { id: delivery.id },
            data: {
              status: nextDeliveryStatus,
              ...(nextDeliveryStatus === DeliveryStatus.OUT_FOR_DELIVERY
                ? { outForDeliveryAt: now }
                : {}),
              ...(nextDeliveryStatus === DeliveryStatus.DELIVERED ? { deliveredAt: now } : {}),
              ...(nextDeliveryStatus === DeliveryStatus.FAILED
                ? {
                    failedAt: now,
                    failureReason: note ?? "Delivery attempt unsuccessful",
                  }
                : {}),
              ...(nextDeliveryStatus === DeliveryStatus.RETURNED ? { returnedAt: now } : {}),
              ...(isPostDispatchFailure
                ? {
                    returnInspectionRequired: true,
                    returnInspectionStatus: "PENDING_INSPECTION",
                  }
                : {}),
            },
          });

          await tx.deliveryStatusHistory.create({
            data: {
              deliveryId: delivery.id,
              fromStatus: delivery.status,
              toStatus: nextDeliveryStatus,
              changedById: actor.userId,
              actorRole: actor.role,
              note,
            },
          });
        }
      }

      if (input.toStatus === OrderStatus.DELIVERED) {
        const pay = await tx.payment.findUnique({
          where: { orderId: order.id },
          select: { id: true, status: true },
        });
        if (pay && pay.status === PaymentStatus.PENDING) {
          await tx.payment.update({
            where: { id: pay.id },
            data: {
              reconciliationStatus: "RECONCILIATION_REQUIRED",
              reconciliationNotes:
                "Order marked DELIVERED while COD payment status is still PENDING.",
            },
          });
        }
      }

      if (
        input.toStatus === OrderStatus.DELIVERY_FAILED ||
        input.toStatus === OrderStatus.RETURNED
      ) {
        await tx.payment.updateMany({
          where: { orderId: order.id, status: PaymentStatus.PENDING },
          data: {
            status: PaymentStatus.COLLECTION_FAILED,
            reconciliationStatus: "NO_CASH_COLLECTED_RETURN_INSPECTION",
          },
        });
      }

      return { fromStatus: order.status, physicalInventoryDeducted };
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "ORDER_STATUS_TRANSITIONED",
      entityType: "Order",
      entityId: orderId,
      metadata: {
        fromStatus: txOutcome.fromStatus,
        toStatus: input.toStatus,
        physicalInventoryDeducted: txOutcome.physicalInventoryDeducted,
        note,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    const updated = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });

    return {
      order: await buildOrderDetailView(updated),
      physicalInventoryDeducted: txOutcome.physicalInventoryDeducted,
    };
  },
};
