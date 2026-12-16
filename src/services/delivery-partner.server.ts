import crypto from "node:crypto";
import {
  CodSettlementStatus,
  DeliveryPartnerAvailability,
  DeliveryStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PrescriptionStatus,
  Prisma,
  UserRole,
} from "@prisma/client";
import { recordAuditLog } from "@/lib/audit";
import { clearSyncTask, getDeliveryAlertsSyncKey, runDebouncedSingleFlight } from "@/lib/cache";
import { prisma } from "@/lib/db";
import {
  DELIVERY_OTP_LOCKOUT_MINUTES,
  DELIVERY_OTP_TTL_MINUTES,
  decryptDeliveryOtpForCustomer,
  encryptDeliveryOtpForCustomer,
  generateSixDigitOtp,
  hashDeliveryOtp,
  MAX_DELIVERY_OTP_ATTEMPTS,
  verifyDeliveryOtpDigest,
} from "@/lib/domain/delivery-otp";
import { DomainError } from "@/lib/domain/errors";
import {
  assertValidDeliveryTransition,
  assertValidOrderTransition,
} from "@/lib/domain/order-state-machine";
import { AuthorizationError, type AuthenticatedActor } from "@/lib/rbac";
import type { RequestAuditMeta } from "@/services/checkout.server";
import { deductPhysicalInventoryOnceOnDispatchTx } from "@/services/order.server";
import type {
  DeliveryCashWalletView,
  DeliveryPartnerOverview,
  DeliveryTaskCard,
  DeliveryTaskDetail,
  PaginatedDeliveryHistory,
} from "@/types/delivery";
import type { PharmacistNotificationsResponse } from "@/types/pharmacist";

const ACTIVE_PARTNER_DELIVERY_STATUSES: ReadonlyArray<DeliveryStatus> = [
  DeliveryStatus.ASSIGNED,
  DeliveryStatus.ACCEPTED,
  DeliveryStatus.PICKED_UP,
  DeliveryStatus.IN_TRANSIT,
  DeliveryStatus.OUT_FOR_DELIVERY,
  DeliveryStatus.FAILED_ATTEMPT,
];

const IN_PROGRESS_PARTNER_STATUSES: ReadonlyArray<DeliveryStatus> = [
  DeliveryStatus.ACCEPTED,
  DeliveryStatus.PICKED_UP,
  DeliveryStatus.IN_TRANSIT,
  DeliveryStatus.OUT_FOR_DELIVERY,
  DeliveryStatus.FAILED_ATTEMPT,
];

const HISTORY_PARTNER_STATUSES: ReadonlyArray<DeliveryStatus> = [
  DeliveryStatus.DELIVERED,
  DeliveryStatus.FAILED,
  DeliveryStatus.RETURN_PENDING,
  DeliveryStatus.RETURNED,
];

const TERMINAL_PRIVACY_STATUSES: ReadonlyArray<DeliveryStatus> = [
  DeliveryStatus.DELIVERED,
  DeliveryStatus.FAILED,
  DeliveryStatus.RETURN_PENDING,
  DeliveryStatus.RETURNED,
];

interface ParsedAddress {
  recipientName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

function parseAddress(raw: unknown): ParsedAddress {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const str = (k: string, fallback = "") =>
    typeof obj[k] === "string" && obj[k].trim().length > 0 ? obj[k].trim() : fallback;
  const opt = (k: string) =>
    typeof obj[k] === "string" && obj[k].trim().length > 0 ? obj[k].trim() : null;

  return {
    recipientName: str("recipientName", "Customer"),
    phone: str("phone", ""),
    addressLine1: str("line1", str("addressLine1", "")),
    addressLine2: opt("line2") ?? opt("addressLine2"),
    landmark: opt("landmark"),
    city: str("city", ""),
    state: str("state", ""),
    postalCode: str("postalCode", ""),
    country: str("country", "India"),
  };
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length <= 4) {
    return "••••";
  }
  return `••••••${digits.slice(-4)}`;
}

function parseJsonStringArray(value: Prisma.JsonValue | null | undefined): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function getOrderPrescriptionIds(order: {
  prescriptionId: string | null;
  prescriptionIds: Prisma.JsonValue | null;
}): string[] {
  const ids = parseJsonStringArray(order.prescriptionIds);
  if (order.prescriptionId && !ids.includes(order.prescriptionId)) {
    ids.unshift(order.prescriptionId);
  }
  return ids;
}

function addMinutes(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * 60 * 1000);
}

function startOfTodayUtc(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

async function assertActivePartner(actor: AuthenticatedActor) {
  if (actor.role !== UserRole.DELIVERY_PARTNER) {
    throw new AuthorizationError(
      "FORBIDDEN",
      "Delivery Partner role is required to access this workspace.",
      403
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      isActive: true,
      deliveryAvailability: true,
    },
  });

  if (!user || user.role !== UserRole.DELIVERY_PARTNER) {
    throw new AuthorizationError("FORBIDDEN", "Delivery Partner account not found.", 403);
  }

  if (!user.isActive) {
    throw new AuthorizationError(
      "ACCOUNT_SUSPENDED",
      "This delivery partner account is suspended and cannot perform delivery actions.",
      403
    );
  }

  return user;
}

async function assertActivePartnerTx(tx: Prisma.TransactionClient, userId: string) {
  const partner = await tx.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, role: true, isActive: true, deliveryAvailability: true },
  });

  if (!partner || partner.role !== UserRole.DELIVERY_PARTNER || !partner.isActive) {
    throw new AuthorizationError(
      "ACCOUNT_SUSPENDED",
      "Your delivery partner account is inactive or suspended.",
      403
    );
  }

  return partner;
}

async function validateOrderReadyAndEligibleTx(
  tx: Prisma.TransactionClient,
  order: {
    id: string;
    customerId: string;
    requiresPrescription: boolean;
    prescriptionId: string | null;
    prescriptionIds: Prisma.JsonValue | null;
    inventoryDeductedAt: Date | null;
  },
  now: Date,
  errorCode: string
) {
  if (order.requiresPrescription) {
    const rxIds = getOrderPrescriptionIds(order);
    if (rxIds.length === 0) {
      throw new DomainError(
        errorCode,
        "Order requires prescription verification before dispatch.",
        409
      );
    }

    const validRxCount = await tx.prescription.count({
      where: {
        id: { in: rxIds },
        customerId: order.customerId,
        status: PrescriptionStatus.APPROVED,
        expiresAt: { gt: now },
      },
    });

    if (validRxCount !== rxIds.length) {
      throw new DomainError(
        errorCode,
        "Linked prescription approval is missing, revoked, or expired.",
        409
      );
    }
  }

  const orderItems = await tx.orderItem.findMany({
    where: { orderId: order.id },
    include: {
      batch: {
        select: {
          id: true,
          isActive: true,
          isQuarantined: true,
          isRecalled: true,
          expiryDate: true,
          quantityReserved: true,
        },
      },
    },
  });

  if (orderItems.length === 0) {
    throw new DomainError(errorCode, "Order contains no dispatchable line items.", 409);
  }

  for (const item of orderItems) {
    if (!item.batchId || !item.batch) {
      throw new DomainError(
        errorCode,
        "Inventory batch assignment is incomplete for this order.",
        409
      );
    }
    if (
      !item.batch.isActive ||
      item.batch.isQuarantined ||
      item.batch.isRecalled ||
      item.batch.expiryDate <= now
    ) {
      throw new DomainError(
        errorCode,
        "Assigned inventory batch is expired, quarantined, or recalled.",
        409
      );
    }
    if (!order.inventoryDeductedAt && item.batch.quantityReserved < item.quantity) {
      throw new DomainError(
        errorCode,
        "Committed batch reservation is insufficient for pickup.",
        409
      );
    }
  }
}

const DELIVERY_TASK_INCLUDE = {
  order: {
    include: {
      payment: {
        include: {
          codSettlement: { select: { status: true, settledAmountPaise: true } },
        },
      },
      items: {
        orderBy: { id: "asc" },
        include: {
          medicine: { select: { name: true, packSize: true } },
        },
      },
    },
  },
  statusHistory: {
    orderBy: { createdAt: "desc" },
  },
} satisfies Prisma.DeliveryInclude;

type DeliveryTaskRow = Prisma.DeliveryGetPayload<{
  include: typeof DELIVERY_TASK_INCLUDE;
}>;

function mapDeliveryToCard(row: DeliveryTaskRow): DeliveryTaskCard {
  const addr = parseAddress(row.order.addressSnapshot);
  const firstItem = row.order.items[0];
  const packageSummary = firstItem
    ? `${firstItem.quantity}x ${firstItem.medicine?.name ?? "Medicine"}${row.order.items.length > 1 ? ` + ${row.order.items.length - 1} more` : ""}`
    : "Healthcare Package";

  return {
    deliveryId: row.id,
    orderId: row.order.id,
    orderNumber: row.order.orderNumber,
    deliveryStatus: row.status,
    orderStatus: row.order.status,
    paymentStatus: row.order.payment?.status ?? null,
    codAmountPaise: row.codAmountPaise,
    codCollected: row.codCollected,
    itemCount: row.order.items.reduce((acc, item) => acc + item.quantity, 0),
    packageSummary,
    pickupLocation: "MediServe Central Pharmacy Hub",
    recipientName: addr.recipientName,
    city: addr.city,
    state: addr.state,
    postalCode: addr.postalCode,
    assignedAt: row.assignedAt ? row.assignedAt.toISOString() : null,
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
    pickedUpAt: row.pickedUpAt ? row.pickedUpAt.toISOString() : null,
    outForDeliveryAt: row.outForDeliveryAt ? row.outForDeliveryAt.toISOString() : null,
    deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
    failedAt: row.failedAt ? row.failedAt.toISOString() : null,
    failureReason: row.failureReason,
  };
}

function mapDeliveryToDetail(row: DeliveryTaskRow): DeliveryTaskDetail {
  const card = mapDeliveryToCard(row);
  const addr = parseAddress(row.order.addressSnapshot);
  const redactSensitive = TERMINAL_PRIVACY_STATUSES.includes(row.status);
  const queryAddress = redactSensitive
    ? `${addr.city}, ${addr.state} ${addr.postalCode}`
    : [addr.addressLine1, addr.city, addr.state, addr.postalCode, addr.country]
        .filter(Boolean)
        .join(", ");

  return {
    ...card,
    contactPhone: redactSensitive ? maskPhone(addr.phone) : addr.phone,
    addressLine1: redactSensitive
      ? `Protected after completion (${addr.city}, ${addr.state})`
      : addr.addressLine1,
    addressLine2: redactSensitive ? null : addr.addressLine2,
    landmark: redactSensitive ? null : addr.landmark,
    country: addr.country,
    mapsQueryUrl: `https://maps.google.com/?q=${encodeURIComponent(queryAddress)}`,
    otpAttemptsUsed: row.order.deliveryPinAttempts,
    otpLockedUntil: row.order.deliveryPinLockedUntil
      ? row.order.deliveryPinLockedUntil.toISOString()
      : null,
    otpExpiresAt: row.order.deliveryPinExpiresAt
      ? row.order.deliveryPinExpiresAt.toISOString()
      : null,
    otpConsumed: Boolean(row.order.deliveryPinConsumedAt),
    items: row.order.items.map((item) => ({
      id: item.id,
      medicineName: item.medicine?.name ?? "MediServe Medicine",
      packSize: item.medicine?.packSize ?? "",
      quantity: item.quantity,
      requiresPrescription: item.requiresPrescriptionSnapshot,
    })),
    statusHistory: row.statusHistory.map((h) => ({
      id: h.id,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      actorRole: h.actorRole,
      note: h.note,
      createdAt: h.createdAt.toISOString(),
    })),
    handoverSubmittedAt: row.handoverSubmittedAt ? row.handoverSubmittedAt.toISOString() : null,
    handoverBatchRef: row.handoverBatchRef,
    settlementStatus: row.order.payment?.codSettlement?.status ?? null,
  };
}

const DELIVERY_ALERTS_SYNC_INTERVAL_MS = 20_000;

async function syncPartnerNotificationsTx(partnerId: string, now: Date) {
  await runDebouncedSingleFlight(
    getDeliveryAlertsSyncKey(partnerId),
    DELIVERY_ALERTS_SYNC_INTERVAL_MS,
    async () => {
      const deliveries = await prisma.delivery.findMany({
        where: { partnerId },
        orderBy: { updatedAt: "desc" },
        take: 40,
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              status: true,
              payment: {
                select: {
                  id: true,
                  status: true,
                  collectedAmountPaise: true,
                  codSettlement: {
                    select: {
                      id: true,
                      status: true,
                      settledAmountPaise: true,
                      settlementReference: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      const upserts: Array<{
        eventKey: string;
        type: string;
        severity: "INFO" | "WARNING" | "CRITICAL";
        title: string;
        message: string;
        entityType: string;
        entityId: string;
        href: string;
      }> = [];

      for (const d of deliveries) {
        if (d.status === DeliveryStatus.ASSIGNED) {
          upserts.push({
            eventKey: `delivery-partner:${partnerId}:${d.order.id}:assigned`,
            type: "DELIVERY_ASSIGNED",
            severity: "INFO",
            title: "New Delivery Assigned",
            message: `Order ${d.order.orderNumber} is awaiting your acceptance.`,
            entityType: "Order",
            entityId: d.order.id,
            href: `/delivery/orders/${d.order.id}`,
          });
        }

        if (
          d.status === DeliveryStatus.ACCEPTED &&
          (d.order.status === OrderStatus.READY_FOR_DISPATCH ||
            d.order.status === OrderStatus.ASSIGNED_FOR_DELIVERY)
        ) {
          upserts.push({
            eventKey: `delivery-partner:${partnerId}:${d.order.id}:ready-pickup`,
            type: "ORDER_READY_FOR_PICKUP",
            severity: "INFO",
            title: "Package Ready for Pickup",
            message: `Order ${d.order.orderNumber} is staged at pharmacy counter for pickup confirmation.`,
            entityType: "Order",
            entityId: d.order.id,
            href: `/delivery/orders/${d.order.id}`,
          });
        }

        if (
          d.order.payment?.status === PaymentStatus.RECONCILIATION_REQUIRED ||
          d.order.payment?.codSettlement?.status === CodSettlementStatus.DISCREPANCY_OPEN
        ) {
          upserts.push({
            eventKey: `delivery-partner:${partnerId}:${d.order.id}:cod-discrepancy`,
            type: "COD_DISCREPANCY_FLAGGED",
            severity: "CRITICAL",
            title: "COD Discrepancy Alert",
            message: `Order ${d.order.orderNumber} COD collection requires administrator reconciliation.`,
            entityType: "Payment",
            entityId: d.order.payment.id,
            href: "/delivery/wallet",
          });
        }

        if (
          d.order.payment?.codSettlement &&
          (d.order.payment.codSettlement.status === CodSettlementStatus.SETTLED ||
            d.order.payment.codSettlement.status === CodSettlementStatus.DISCREPANCY_RESOLVED)
        ) {
          upserts.push({
            eventKey: `delivery-partner:${partnerId}:${d.order.id}:settlement-verified`,
            type: "COD_SETTLEMENT_VERIFIED",
            severity: "INFO",
            title: "COD Handover Settled",
            message: `Admin verified settlement ${d.order.payment.codSettlement.settlementReference} for ${d.order.orderNumber}.`,
            entityType: "CodSettlement",
            entityId: d.order.payment.codSettlement.id,
            href: "/delivery/settlements",
          });
        }
      }

      if (upserts.length > 0) {
        await prisma.staffNotification.createMany({
          data: upserts.map((u) => ({
            ...u,
            audienceRole: UserRole.DELIVERY_PARTNER,
            createdAt: now,
          })),
          skipDuplicates: true,
        });
      }
    }
  );
}

export const deliveryPartnerService = {
  async getOverview(actor: AuthenticatedActor): Promise<DeliveryPartnerOverview> {
    const partner = await assertActivePartner(actor);
    const now = new Date();
    const todayStart = startOfTodayUtc(now);

    await syncPartnerNotificationsTx(partner.id, now);

    const [deliveries, totalNotifs, readNotifs] = await Promise.all([
      prisma.delivery.findMany({
        where: { partnerId: partner.id },
        orderBy: [{ updatedAt: "desc" }],
        include: DELIVERY_TASK_INCLUDE,
      }),
      prisma.staffNotification.count({
        where: {
          audienceRole: UserRole.DELIVERY_PARTNER,
          eventKey: { startsWith: `delivery-partner:${partner.id}:` },
        },
      }),
      prisma.staffNotificationRead.count({
        where: {
          userId: partner.id,
          notification: {
            audienceRole: UserRole.DELIVERY_PARTNER,
            eventKey: { startsWith: `delivery-partner:${partner.id}:` },
          },
        },
      }),
    ]);

    const assignedRows = deliveries.filter((d) => d.status === DeliveryStatus.ASSIGNED);
    const acceptedRows = deliveries.filter((d) => d.status === DeliveryStatus.ACCEPTED);
    const activeRows = deliveries.filter((d) => IN_PROGRESS_PARTNER_STATUSES.includes(d.status));
    const completedRows = deliveries.filter((d) => d.status === DeliveryStatus.DELIVERED);
    const todayCompletedRows = completedRows.filter(
      (d) => d.deliveredAt && d.deliveredAt >= todayStart
    );
    const failedRows = deliveries.filter(
      (d) =>
        d.status === DeliveryStatus.FAILED ||
        d.status === DeliveryStatus.FAILED_ATTEMPT ||
        d.status === DeliveryStatus.RETURN_PENDING ||
        d.status === DeliveryStatus.RETURNED
    );

    let cashCollectedTodayPaise = 0;
    let cashCollectedTotalPaise = 0;
    let cashAwaitingHandoverPaise = 0;
    let cashAwaitingReconciliationPaise = 0;
    let cashSettledPaise = 0;

    for (const d of deliveries) {
      const payment = d.order.payment;
      if (!payment) continue;

      if (payment.status === PaymentStatus.COLLECTED) {
        const collected = payment.collectedAmountPaise ?? payment.amountPaise;
        cashCollectedTotalPaise += collected;
        if (payment.collectedAt && payment.collectedAt >= todayStart) {
          cashCollectedTodayPaise += collected;
        }
        if (
          payment.codSettlement &&
          (payment.codSettlement.status === CodSettlementStatus.SETTLED ||
            payment.codSettlement.status === CodSettlementStatus.DISCREPANCY_RESOLVED)
        ) {
          cashSettledPaise += payment.codSettlement.settledAmountPaise;
        } else if (d.handoverSubmittedAt) {
          cashAwaitingReconciliationPaise += collected;
        } else {
          cashAwaitingHandoverPaise += collected;
        }
      } else if (payment.status === PaymentStatus.RECONCILIATION_REQUIRED) {
        cashAwaitingReconciliationPaise += payment.collectedAmountPaise ?? payment.amountPaise;
      }
    }

    const activeFocus =
      deliveries.find((d) => d.status === DeliveryStatus.OUT_FOR_DELIVERY) ??
      deliveries.find((d) => d.status === DeliveryStatus.PICKED_UP) ??
      deliveries.find((d) => d.status === DeliveryStatus.FAILED_ATTEMPT) ??
      deliveries.find((d) => d.status === DeliveryStatus.ACCEPTED) ??
      null;

    return {
      availability: partner.deliveryAvailability,
      assignedCount: assignedRows.length,
      acceptedCount: acceptedRows.length,
      activeCount: activeRows.length,
      completedCount: completedRows.length,
      todayCompletedCount: todayCompletedRows.length,
      failedCount: failedRows.length,
      cashCollectedTodayPaise,
      cashCollectedTotalPaise,
      cashAwaitingHandoverPaise,
      cashAwaitingReconciliationPaise,
      cashSettledPaise,
      unreadNotificationsCount: Math.max(0, totalNotifs - readNotifs),
      assignedDeliveries: deliveries
        .filter((d) => ACTIVE_PARTNER_DELIVERY_STATUSES.includes(d.status))
        .slice(0, 12)
        .map(mapDeliveryToCard),
      activeDelivery: activeFocus ? mapDeliveryToDetail(activeFocus) : null,
    };
  },

  async updateAvailability(
    actor: AuthenticatedActor,
    availability: DeliveryPartnerAvailability,
    meta?: RequestAuditMeta
  ): Promise<{ availability: DeliveryPartnerAvailability }> {
    const partner = await assertActivePartner(actor);

    const updated = await prisma.user.update({
      where: { id: partner.id },
      data: { deliveryAvailability: availability },
      select: { deliveryAvailability: true },
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "DELIVERY_PARTNER_AVAILABILITY_UPDATED",
      entityType: "User",
      entityId: partner.id,
      metadata: {
        previousAvailability: partner.deliveryAvailability,
        nextAvailability: updated.deliveryAvailability,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return { availability: updated.deliveryAvailability };
  },

  async listAssignedDeliveries(
    actor: AuthenticatedActor,
    scope: "assigned" | "active" | "returns" | "all" = "all"
  ): Promise<DeliveryTaskCard[]> {
    const partner = await assertActivePartner(actor);

    let statusFilter: ReadonlyArray<DeliveryStatus> = ACTIVE_PARTNER_DELIVERY_STATUSES;
    if (scope === "assigned") {
      statusFilter = [DeliveryStatus.ASSIGNED];
    } else if (scope === "active") {
      statusFilter = IN_PROGRESS_PARTNER_STATUSES;
    } else if (scope === "returns") {
      statusFilter = [
        DeliveryStatus.FAILED,
        DeliveryStatus.FAILED_ATTEMPT,
        DeliveryStatus.RETURN_PENDING,
        DeliveryStatus.RETURNED,
      ];
    }

    const rows = await prisma.delivery.findMany({
      where: {
        partnerId: partner.id,
        status: { in: [...statusFilter] },
      },
      orderBy: [{ updatedAt: "desc" }],
      include: DELIVERY_TASK_INCLUDE,
    });

    return rows.map(mapDeliveryToCard);
  },

  async getAssignedDeliveryDetail(
    actor: AuthenticatedActor,
    orderId: string
  ): Promise<DeliveryTaskDetail> {
    const partner = await assertActivePartner(actor);

    const row = await prisma.delivery.findUnique({
      where: { orderId },
      include: DELIVERY_TASK_INCLUDE,
    });

    if (!row) {
      throw new DomainError("DELIVERY_NOT_FOUND", "Delivery record not found.", 404);
    }

    if (row.partnerId !== partner.id) {
      throw new AuthorizationError(
        "FORBIDDEN",
        "You can only inspect deliveries assigned to your account.",
        403
      );
    }

    return mapDeliveryToDetail(row);
  },

  async acceptAssignment(
    actor: AuthenticatedActor,
    orderId: string,
    meta?: RequestAuditMeta
  ): Promise<DeliveryTaskDetail> {
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      const partner = await assertActivePartnerTx(tx, actor.userId);

      const lockedOrders = await tx.$queryRaw<
        Array<{
          id: string;
          customerId: string;
          status: OrderStatus;
          requiresPrescription: boolean;
          prescriptionId: string | null;
          prescriptionIds: Prisma.JsonValue | null;
          inventoryDeductedAt: Date | null;
        }>
      >(
        Prisma.sql`
          SELECT id, "customerId", status, "requiresPrescription", "prescriptionId", "prescriptionIds", "inventoryDeductedAt"
          FROM "Order"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const order = lockedOrders[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }

      const lockedDeliveries = await tx.$queryRaw<
        Array<{ id: string; partnerId: string | null; status: DeliveryStatus }>
      >(
        Prisma.sql`
          SELECT id, "partnerId", status
          FROM "Delivery"
          WHERE "orderId" = ${order.id}
          FOR UPDATE
        `
      );
      const delivery = lockedDeliveries[0];
      if (!delivery) {
        throw new DomainError("DELIVERY_NOT_FOUND", "Delivery task not found.", 404);
      }

      if (delivery.partnerId !== partner.id) {
        throw new AuthorizationError(
          "FORBIDDEN",
          "You cannot accept a delivery assigned to another partner.",
          403
        );
      }

      assertValidDeliveryTransition(delivery.status, DeliveryStatus.ACCEPTED);

      if (
        order.status !== OrderStatus.READY_FOR_DISPATCH &&
        order.status !== OrderStatus.ASSIGNED_FOR_DELIVERY
      ) {
        throw new DomainError(
          "ORDER_NOT_READY_FOR_DELIVERY",
          `Order is currently in ${order.status} state and cannot be accepted for pickup.`,
          409
        );
      }

      await validateOrderReadyAndEligibleTx(tx, order, now, "ORDER_NOT_READY_FOR_DELIVERY");

      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          status: DeliveryStatus.ACCEPTED,
          acceptedAt: now,
          declineReason: null,
          declinedAt: null,
        },
      });

      await tx.deliveryStatusHistory.create({
        data: {
          deliveryId: delivery.id,
          fromStatus: delivery.status,
          toStatus: DeliveryStatus.ACCEPTED,
          changedById: partner.id,
          actorRole: actor.role,
          note: "Delivery partner accepted assignment.",
        },
      });

      if (order.status === OrderStatus.READY_FOR_DISPATCH) {
        assertValidOrderTransition(order.status, OrderStatus.ASSIGNED_FOR_DELIVERY);
        await tx.order.update({
          where: { id: order.id },
          data: { status: OrderStatus.ASSIGNED_FOR_DELIVERY },
        });
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: OrderStatus.READY_FOR_DISPATCH,
            toStatus: OrderStatus.ASSIGNED_FOR_DELIVERY,
            changedById: partner.id,
            actorRole: actor.role,
            note: `Accepted by delivery partner ${partner.name}.`,
          },
        });
      }
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "DELIVERY_ASSIGNMENT_ACCEPTED",
      entityType: "Order",
      entityId: orderId,
      metadata: {},
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    clearSyncTask(getDeliveryAlertsSyncKey(actor.userId));
    return this.getAssignedDeliveryDetail(actor, orderId);
  },

  async declineAssignment(
    actor: AuthenticatedActor,
    orderId: string,
    reason: string,
    meta?: RequestAuditMeta
  ): Promise<{ declined: true; orderId: string }> {
    const now = new Date();
    const cleanReason = reason.trim();

    await prisma.$transaction(async (tx) => {
      const partner = await assertActivePartnerTx(tx, actor.userId);

      const lockedOrders = await tx.$queryRaw<
        Array<{ id: string; orderNumber: string; status: OrderStatus }>
      >(
        Prisma.sql`
          SELECT id, "orderNumber", status
          FROM "Order"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const order = lockedOrders[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }

      const lockedDeliveries = await tx.$queryRaw<
        Array<{ id: string; partnerId: string | null; status: DeliveryStatus }>
      >(
        Prisma.sql`
          SELECT id, "partnerId", status
          FROM "Delivery"
          WHERE "orderId" = ${order.id}
          FOR UPDATE
        `
      );
      const delivery = lockedDeliveries[0];
      if (!delivery) {
        throw new DomainError("DELIVERY_NOT_FOUND", "Delivery task not found.", 404);
      }

      if (delivery.partnerId !== partner.id) {
        throw new AuthorizationError(
          "FORBIDDEN",
          "You cannot decline a delivery not assigned to your account.",
          403
        );
      }

      if (
        delivery.status !== DeliveryStatus.ASSIGNED &&
        delivery.status !== DeliveryStatus.ACCEPTED
      ) {
        throw new DomainError(
          "DELIVERY_CANNOT_BE_DECLINED",
          `Cannot decline delivery after pickup (${delivery.status}).`,
          409
        );
      }

      assertValidDeliveryTransition(delivery.status, DeliveryStatus.PENDING_ASSIGNMENT);

      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          partnerId: null,
          status: DeliveryStatus.PENDING_ASSIGNMENT,
          acceptedAt: null,
          declineReason: cleanReason,
          declinedAt: now,
        },
      });

      await tx.deliveryStatusHistory.create({
        data: {
          deliveryId: delivery.id,
          fromStatus: delivery.status,
          toStatus: DeliveryStatus.PENDING_ASSIGNMENT,
          changedById: partner.id,
          actorRole: actor.role,
          note: `Declined by ${partner.name}: ${cleanReason}`,
        },
      });

      if (order.status === OrderStatus.ASSIGNED_FOR_DELIVERY) {
        assertValidOrderTransition(order.status, OrderStatus.READY_FOR_DISPATCH);
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.READY_FOR_DISPATCH,
            deliveryPinHash: null,
            deliveryPinEncrypted: null,
            deliveryPinExpiresAt: null,
            deliveryPinConsumedAt: null,
            deliveryPinAttempts: 0,
            deliveryPinLockedUntil: null,
          },
        });
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: OrderStatus.ASSIGNED_FOR_DELIVERY,
            toStatus: OrderStatus.READY_FOR_DISPATCH,
            changedById: partner.id,
            actorRole: actor.role,
            note: `Returned to dispatch queue after partner decline: ${cleanReason}`,
          },
        });
      }

      await tx.staffNotification.upsert({
        where: {
          eventKey: `admin:delivery-declined:${order.id}:${now.getTime()}`,
        },
        update: {},
        create: {
          eventKey: `admin:delivery-declined:${order.id}:${now.getTime()}`,
          audienceRole: UserRole.ADMIN,
          type: "DELIVERY_ASSIGNMENT_DECLINED",
          severity: "WARNING",
          title: "Delivery Partner Declined Task",
          message: `${partner.name} declined Order ${order.orderNumber} (${cleanReason}). Reassign from Dispatch Board.`,
          entityType: "Order",
          entityId: order.id,
          href: "/admin/deliveries",
        },
      });
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "DELIVERY_ASSIGNMENT_DECLINED",
      entityType: "Order",
      entityId: orderId,
      metadata: { reason: cleanReason },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return { declined: true, orderId };
  },

  async confirmPharmacyPickup(
    actor: AuthenticatedActor,
    orderId: string,
    note?: string,
    meta?: RequestAuditMeta
  ): Promise<DeliveryTaskDetail> {
    const now = new Date();
    const cleanNote = note?.trim() || "Package sealed and picked up from MediServe pharmacy.";

    await prisma.$transaction(async (tx) => {
      const partner = await assertActivePartnerTx(tx, actor.userId);

      const lockedOrders = await tx.$queryRaw<
        Array<{
          id: string;
          customerId: string;
          status: OrderStatus;
          requiresPrescription: boolean;
          prescriptionId: string | null;
          prescriptionIds: Prisma.JsonValue | null;
          inventoryDeductedAt: Date | null;
        }>
      >(
        Prisma.sql`
          SELECT id, "customerId", status, "requiresPrescription", "prescriptionId", "prescriptionIds", "inventoryDeductedAt"
          FROM "Order"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const order = lockedOrders[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }

      const lockedDeliveries = await tx.$queryRaw<
        Array<{ id: string; partnerId: string | null; status: DeliveryStatus }>
      >(
        Prisma.sql`
          SELECT id, "partnerId", status
          FROM "Delivery"
          WHERE "orderId" = ${order.id}
          FOR UPDATE
        `
      );
      const delivery = lockedDeliveries[0];
      if (!delivery) {
        throw new DomainError("DELIVERY_NOT_FOUND", "Delivery record not found.", 404);
      }

      if (delivery.partnerId !== partner.id) {
        throw new AuthorizationError(
          "FORBIDDEN",
          "You cannot confirm pharmacy pickup for another partner's order.",
          403
        );
      }

      if (
        order.status !== OrderStatus.READY_FOR_DISPATCH &&
        order.status !== OrderStatus.ASSIGNED_FOR_DELIVERY
      ) {
        throw new DomainError(
          "ORDER_NOT_READY_FOR_PICKUP",
          `Pharmacy preparation is incomplete (current order status: ${order.status}).`,
          409
        );
      }

      assertValidDeliveryTransition(delivery.status, DeliveryStatus.PICKED_UP);

      await validateOrderReadyAndEligibleTx(tx, order, now, "ORDER_NOT_READY_FOR_PICKUP");

      const otp = generateSixDigitOtp();
      const otpHash = hashDeliveryOtp({
        otp,
        orderId: order.id,
        customerId: order.customerId,
        partnerId: partner.id,
      });
      const otpEncrypted = encryptDeliveryOtpForCustomer(otp);
      const otpExpiresAt = addMinutes(now, DELIVERY_OTP_TTL_MINUTES);

      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          status: DeliveryStatus.PICKED_UP,
          pickedUpAt: now,
        },
      });

      await tx.deliveryStatusHistory.create({
        data: {
          deliveryId: delivery.id,
          fromStatus: delivery.status,
          toStatus: DeliveryStatus.PICKED_UP,
          changedById: partner.id,
          actorRole: actor.role,
          note: cleanNote,
        },
      });

      await tx.order.update({
        where: { id: order.id },
        data: {
          deliveryPinHash: otpHash,
          deliveryPinEncrypted: otpEncrypted,
          deliveryPinExpiresAt: otpExpiresAt,
          deliveryPinConsumedAt: null,
          deliveryPinAttempts: 0,
          deliveryPinLockedUntil: null,
        },
      });
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "DELIVERY_PICKUP_CONFIRMED",
      entityType: "Order",
      entityId: orderId,
      metadata: { note: cleanNote },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return this.getAssignedDeliveryDetail(actor, orderId);
  },

  async startOutForDelivery(
    actor: AuthenticatedActor,
    orderId: string,
    note?: string,
    meta?: RequestAuditMeta
  ): Promise<DeliveryTaskDetail> {
    const now = new Date();
    const cleanNote = note?.trim() || "Delivery partner departed for customer doorstep.";

    await prisma.$transaction(async (tx) => {
      const partner = await assertActivePartnerTx(tx, actor.userId);

      const lockedOrders = await tx.$queryRaw<
        Array<{
          id: string;
          customerId: string;
          status: OrderStatus;
          requiresPrescription: boolean;
          prescriptionId: string | null;
          prescriptionIds: Prisma.JsonValue | null;
          inventoryDeductedAt: Date | null;
          dispatchedAt: Date | null;
          deliveryPinHash: string | null;
          deliveryPinExpiresAt: Date | null;
          deliveryPinConsumedAt: Date | null;
        }>
      >(
        Prisma.sql`
          SELECT id, "customerId", status, "requiresPrescription", "prescriptionId", "prescriptionIds",
                 "inventoryDeductedAt", "dispatchedAt", "deliveryPinHash", "deliveryPinExpiresAt", "deliveryPinConsumedAt"
          FROM "Order"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const order = lockedOrders[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }

      const lockedDeliveries = await tx.$queryRaw<
        Array<{ id: string; partnerId: string | null; status: DeliveryStatus }>
      >(
        Prisma.sql`
          SELECT id, "partnerId", status
          FROM "Delivery"
          WHERE "orderId" = ${order.id}
          FOR UPDATE
        `
      );
      const delivery = lockedDeliveries[0];
      if (!delivery) {
        throw new DomainError("DELIVERY_NOT_FOUND", "Delivery record not found.", 404);
      }

      if (delivery.partnerId !== partner.id) {
        throw new AuthorizationError(
          "FORBIDDEN",
          "You cannot start delivery for an order assigned to another partner.",
          403
        );
      }

      assertValidDeliveryTransition(delivery.status, DeliveryStatus.OUT_FOR_DELIVERY);
      assertValidOrderTransition(order.status, OrderStatus.OUT_FOR_DELIVERY);

      await validateOrderReadyAndEligibleTx(tx, order, now, "DISPATCH_ELIGIBILITY_FAILED");

      // Idempotent physical batch deduction occurs once here at OUT_FOR_DELIVERY
      await deductPhysicalInventoryOnceOnDispatchTx(tx, order.id, now);

      const needsOtp =
        !order.deliveryPinHash ||
        Boolean(order.deliveryPinConsumedAt) ||
        !order.deliveryPinExpiresAt ||
        order.deliveryPinExpiresAt <= now;

      let otpUpdate: Prisma.OrderUpdateInput = {};
      if (needsOtp) {
        const otp = generateSixDigitOtp();
        otpUpdate = {
          deliveryPinHash: hashDeliveryOtp({
            otp,
            orderId: order.id,
            customerId: order.customerId,
            partnerId: partner.id,
          }),
          deliveryPinEncrypted: encryptDeliveryOtpForCustomer(otp),
          deliveryPinExpiresAt: addMinutes(now, DELIVERY_OTP_TTL_MINUTES),
          deliveryPinConsumedAt: null,
          deliveryPinAttempts: 0,
          deliveryPinLockedUntil: null,
        };
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.OUT_FOR_DELIVERY,
          dispatchedAt: order.dispatchedAt ?? now,
          ...otpUpdate,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: OrderStatus.OUT_FOR_DELIVERY,
          changedById: partner.id,
          actorRole: actor.role,
          note: cleanNote,
        },
      });

      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          status: DeliveryStatus.OUT_FOR_DELIVERY,
          outForDeliveryAt: now,
        },
      });

      await tx.deliveryStatusHistory.create({
        data: {
          deliveryId: delivery.id,
          fromStatus: delivery.status,
          toStatus: DeliveryStatus.OUT_FOR_DELIVERY,
          changedById: partner.id,
          actorRole: actor.role,
          note: cleanNote,
        },
      });
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "DELIVERY_OUT_FOR_DELIVERY",
      entityType: "Order",
      entityId: orderId,
      metadata: { note: cleanNote },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return this.getAssignedDeliveryDetail(actor, orderId);
  },

  async completeDeliveryWithOtpAndCod(
    actor: AuthenticatedActor,
    orderId: string,
    input: { otp: string; collectedAmountPaise: number; notes?: string },
    meta?: RequestAuditMeta
  ): Promise<DeliveryTaskDetail> {
    const now = new Date();
    const collectionRef = `COD-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const txOutcome = await prisma.$transaction(async (tx) => {
      const partner = await assertActivePartnerTx(tx, actor.userId);

      const lockedOrders = await tx.$queryRaw<
        Array<{
          id: string;
          orderNumber: string;
          customerId: string;
          status: OrderStatus;
          requiresPrescription: boolean;
          prescriptionId: string | null;
          prescriptionIds: Prisma.JsonValue | null;
          inventoryDeductedAt: Date | null;
          deliveryPinHash: string | null;
          deliveryPinExpiresAt: Date | null;
          deliveryPinConsumedAt: Date | null;
          deliveryPinAttempts: number;
          deliveryPinLockedUntil: Date | null;
        }>
      >(
        Prisma.sql`
          SELECT id, "orderNumber", "customerId", status, "requiresPrescription", "prescriptionId", "prescriptionIds",
                 "inventoryDeductedAt", "deliveryPinHash", "deliveryPinExpiresAt", "deliveryPinConsumedAt",
                 "deliveryPinAttempts", "deliveryPinLockedUntil"
          FROM "Order"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const order = lockedOrders[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }

      const lockedDeliveries = await tx.$queryRaw<
        Array<{
          id: string;
          partnerId: string | null;
          status: DeliveryStatus;
          codCollected: boolean;
        }>
      >(
        Prisma.sql`
          SELECT id, "partnerId", status, "codCollected"
          FROM "Delivery"
          WHERE "orderId" = ${order.id}
          FOR UPDATE
        `
      );
      const delivery = lockedDeliveries[0];
      if (!delivery) {
        throw new DomainError("DELIVERY_NOT_FOUND", "Delivery record not found.", 404);
      }

      if (delivery.partnerId !== partner.id) {
        throw new AuthorizationError(
          "FORBIDDEN",
          "Delivery partner can complete only deliveries assigned to them.",
          403
        );
      }

      if (delivery.status === DeliveryStatus.DELIVERED || order.status === OrderStatus.DELIVERED) {
        throw new DomainError(
          "DUPLICATE_DELIVERY_COMPLETION",
          "This delivery has already been completed.",
          409
        );
      }

      if (
        delivery.status !== DeliveryStatus.OUT_FOR_DELIVERY ||
        order.status !== OrderStatus.OUT_FOR_DELIVERY
      ) {
        throw new DomainError(
          "ORDER_NOT_OUT_FOR_DELIVERY",
          `Order must be OUT_FOR_DELIVERY before completion (current delivery status: ${delivery.status}).`,
          409
        );
      }

      if (!order.inventoryDeductedAt) {
        throw new DomainError(
          "INVENTORY_DISPATCH_INCOMPLETE",
          "Order dispatch inventory deduction is incomplete; cannot mark delivered.",
          409
        );
      }

      if (order.requiresPrescription) {
        const rxIds = getOrderPrescriptionIds(order);
        const validCount = await tx.prescription.count({
          where: {
            id: { in: rxIds },
            customerId: order.customerId,
            status: PrescriptionStatus.APPROVED,
            expiresAt: { gt: now },
          },
        });
        if (rxIds.length === 0 || validCount !== rxIds.length) {
          throw new DomainError(
            "RX_INVALIDATED_AT_DELIVERY",
            "Prescription approval expired or was revoked before delivery completion.",
            409
          );
        }
      }

      if (order.deliveryPinConsumedAt) {
        throw new DomainError(
          "DELIVERY_OTP_ALREADY_USED",
          "Delivery verification OTP has already been consumed.",
          409
        );
      }

      if (order.deliveryPinLockedUntil && order.deliveryPinLockedUntil > now) {
        return {
          status: "LOCKED" as const,
          lockedUntil: order.deliveryPinLockedUntil,
          attempts: order.deliveryPinAttempts,
        };
      }

      if (!order.deliveryPinHash) {
        throw new DomainError(
          "DELIVERY_OTP_NOT_INITIALIZED",
          "Delivery OTP has not been initialized. Confirm pickup first.",
          409
        );
      }

      if (!order.deliveryPinExpiresAt || order.deliveryPinExpiresAt <= now) {
        throw new DomainError(
          "DELIVERY_OTP_EXPIRED",
          "Delivery OTP has expired. Ask the customer to regenerate a new OTP on their order page.",
          409
        );
      }

      const validOtp = verifyDeliveryOtpDigest({
        otp: input.otp,
        orderId: order.id,
        customerId: order.customerId,
        partnerId: partner.id,
        expectedHash: order.deliveryPinHash,
      });

      if (!validOtp) {
        const nextAttempts = order.deliveryPinAttempts + 1;
        const shouldLock = nextAttempts >= MAX_DELIVERY_OTP_ATTEMPTS;
        const lockedUntil = shouldLock ? addMinutes(now, DELIVERY_OTP_LOCKOUT_MINUTES) : null;

        await tx.order.update({
          where: { id: order.id },
          data: {
            deliveryPinAttempts: nextAttempts,
            deliveryPinLockedUntil: lockedUntil,
          },
        });

        if (shouldLock && lockedUntil) {
          return {
            status: "JUST_LOCKED" as const,
            attempts: nextAttempts,
            remainingAttempts: 0,
            lockedUntil,
          };
        }

        return {
          status: "INVALID_OTP" as const,
          attempts: nextAttempts,
          remainingAttempts: Math.max(0, MAX_DELIVERY_OTP_ATTEMPTS - nextAttempts),
        };
      }

      const paymentRows = await tx.$queryRaw<
        Array<{ id: string; method: PaymentMethod; status: PaymentStatus; amountPaise: number }>
      >(
        Prisma.sql`
          SELECT id, method, status, "amountPaise"
          FROM "Payment"
          WHERE "orderId" = ${order.id}
          FOR UPDATE
        `
      );
      const payment = paymentRows[0];
      if (!payment) {
        throw new DomainError("PAYMENT_NOT_FOUND", "Payment record not found.", 404);
      }

      if (payment.method !== PaymentMethod.CASH_ON_DELIVERY) {
        throw new DomainError(
          "NOT_A_COD_ORDER",
          "Only Cash on Delivery orders are supported for doorstep collection.",
          409
        );
      }

      if (payment.status === PaymentStatus.COLLECTED || delivery.codCollected) {
        throw new DomainError(
          "DUPLICATE_CASH_COLLECTION",
          "Cash on Delivery payment has already been collected for this order.",
          409
        );
      }

      if (input.collectedAmountPaise !== payment.amountPaise) {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.RECONCILIATION_REQUIRED,
            collectedAmountPaise: input.collectedAmountPaise,
            reconciliationStatus: "AMOUNT_MISMATCH_REVIEW_REQUIRED",
            reconciliationNotes:
              `Expected ${payment.amountPaise} paise, partner submitted ${input.collectedAmountPaise} paise. ${input.notes ?? ""}`.trim(),
          },
        });

        await tx.staffNotification.upsert({
          where: {
            eventKey: `admin:cod-mismatch:${order.id}`,
          },
          update: {
            severity: "CRITICAL",
            title: "COD Amount Mismatch Flagged",
            message: `Partner ${partner.name} reported ${input.collectedAmountPaise} paise vs expected ${payment.amountPaise} paise on ${order.orderNumber}.`,
          },
          create: {
            eventKey: `admin:cod-mismatch:${order.id}`,
            audienceRole: UserRole.ADMIN,
            type: "COD_DISCREPANCY",
            severity: "CRITICAL",
            title: "COD Amount Mismatch Flagged",
            message: `Partner ${partner.name} reported ${input.collectedAmountPaise} paise vs expected ${payment.amountPaise} paise on ${order.orderNumber}.`,
            entityType: "Payment",
            entityId: payment.id,
            href: "/admin/payments",
          },
        });

        return {
          status: "COD_MISMATCH" as const,
          expectedAmountPaise: payment.amountPaise,
          reportedAmountPaise: input.collectedAmountPaise,
        };
      }

      assertValidDeliveryTransition(delivery.status, DeliveryStatus.DELIVERED);
      assertValidOrderTransition(order.status, OrderStatus.DELIVERED);

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.DELIVERED,
          deliveredAt: now,
          deliveryPinConsumedAt: now,
          deliveryPinLockedUntil: null,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: OrderStatus.DELIVERED,
          changedById: partner.id,
          actorRole: actor.role,
          note:
            input.notes?.trim() || `Verified doorstep OTP and collected COD (${collectionRef}).`,
        },
      });

      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          status: DeliveryStatus.DELIVERED,
          deliveredAt: now,
          codCollected: true,
          codCollectedAt: now,
          deliveryNotes: input.notes?.trim() || null,
        },
      });

      await tx.deliveryStatusHistory.create({
        data: {
          deliveryId: delivery.id,
          fromStatus: delivery.status,
          toStatus: DeliveryStatus.DELIVERED,
          changedById: partner.id,
          actorRole: actor.role,
          note: `OTP verified and COD collected (${collectionRef}).`,
        },
      });

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.COLLECTED,
          collectedAmountPaise: payment.amountPaise,
          collectedById: partner.id,
          collectedAt: now,
          collectionReference: collectionRef,
          reconciliationStatus: "RECONCILED_AWAITING_HANDOVER",
          reconciliationNotes: input.notes?.trim() || "Collected against OTP verification.",
        },
      });

      return {
        status: "COMPLETED" as const,
        amountPaise: payment.amountPaise,
      };
    });

    if (txOutcome.status === "LOCKED" || txOutcome.status === "JUST_LOCKED") {
      await recordAuditLog({
        actorId: actor.userId,
        actorRole: actor.role,
        action: "DELIVERY_OTP_LOCKOUT",
        entityType: "Order",
        entityId: orderId,
        metadata: {
          attempts: txOutcome.attempts,
          lockedUntil: txOutcome.lockedUntil.toISOString(),
        },
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
      });

      throw new DomainError(
        "DELIVERY_OTP_LOCKED",
        `Maximum OTP verification attempts exceeded. Locked until ${txOutcome.lockedUntil.toISOString()}.`,
        423,
        { lockedUntil: txOutcome.lockedUntil.toISOString(), attempts: txOutcome.attempts }
      );
    }

    if (txOutcome.status === "INVALID_OTP") {
      await recordAuditLog({
        actorId: actor.userId,
        actorRole: actor.role,
        action: "DELIVERY_OTP_INVALID",
        entityType: "Order",
        entityId: orderId,
        metadata: {
          attempts: txOutcome.attempts,
          remainingAttempts: txOutcome.remainingAttempts,
        },
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
      });

      throw new DomainError(
        "INVALID_DELIVERY_OTP",
        `Invalid delivery OTP. ${txOutcome.remainingAttempts} attempt(s) remaining before temporary lockout.`,
        400,
        { remainingAttempts: txOutcome.remainingAttempts }
      );
    }

    if (txOutcome.status === "COD_MISMATCH") {
      await recordAuditLog({
        actorId: actor.userId,
        actorRole: actor.role,
        action: "COD_COLLECTION_MISMATCH",
        entityType: "Order",
        entityId: orderId,
        metadata: {
          expectedAmountPaise: txOutcome.expectedAmountPaise,
          reportedAmountPaise: txOutcome.reportedAmountPaise,
        },
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
      });

      clearSyncTask(getDeliveryAlertsSyncKey(actor.userId));

      throw new DomainError(
        "COD_AMOUNT_MISMATCH",
        `Collected amount (${txOutcome.reportedAmountPaise} paise) does not match expected COD total (${txOutcome.expectedAmountPaise} paise). Flagged for admin reconciliation.`,
        409
      );
    }

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "DELIVERY_COMPLETED_WITH_OTP",
      entityType: "Order",
      entityId: orderId,
      metadata: {
        collectionReference: collectionRef,
        collectedAmountPaise: txOutcome.amountPaise,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "COD_PAYMENT_COLLECTED",
      entityType: "Order",
      entityId: orderId,
      metadata: {
        collectionReference: collectionRef,
        collectedAmountPaise: txOutcome.amountPaise,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    clearSyncTask(getDeliveryAlertsSyncKey(actor.userId));
    return this.getAssignedDeliveryDetail(actor, orderId);
  },

  async reportDeliveryFailure(
    actor: AuthenticatedActor,
    orderId: string,
    input: {
      reasonCode: string;
      failureReason: string;
      markReturnPending: boolean;
    },
    meta?: RequestAuditMeta
  ): Promise<DeliveryTaskDetail> {
    const now = new Date();
    const formattedReason = `[${input.reasonCode}] ${input.failureReason.trim()}`;
    const targetDeliveryStatus = input.markReturnPending
      ? DeliveryStatus.RETURN_PENDING
      : DeliveryStatus.FAILED_ATTEMPT;

    await prisma.$transaction(async (tx) => {
      const partner = await assertActivePartnerTx(tx, actor.userId);

      const lockedOrders = await tx.$queryRaw<
        Array<{ id: string; orderNumber: string; status: OrderStatus }>
      >(
        Prisma.sql`
          SELECT id, "orderNumber", status
          FROM "Order"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const order = lockedOrders[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }

      const lockedDeliveries = await tx.$queryRaw<
        Array<{
          id: string;
          partnerId: string | null;
          status: DeliveryStatus;
          codCollected: boolean;
        }>
      >(
        Prisma.sql`
          SELECT id, "partnerId", status, "codCollected"
          FROM "Delivery"
          WHERE "orderId" = ${order.id}
          FOR UPDATE
        `
      );
      const delivery = lockedDeliveries[0];
      if (!delivery) {
        throw new DomainError("DELIVERY_NOT_FOUND", "Delivery record not found.", 404);
      }

      if (delivery.partnerId !== partner.id) {
        throw new AuthorizationError(
          "FORBIDDEN",
          "You can report delivery exceptions only for deliveries assigned to you.",
          403
        );
      }

      if (delivery.codCollected || delivery.status === DeliveryStatus.DELIVERED) {
        throw new DomainError(
          "DELIVERY_ALREADY_COMPLETED",
          "Cannot report a delivery failure after COD collection and completion.",
          409
        );
      }

      assertValidDeliveryTransition(delivery.status, targetDeliveryStatus);

      if (order.status !== OrderStatus.DELIVERY_FAILED) {
        assertValidOrderTransition(order.status, OrderStatus.DELIVERY_FAILED);
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.DELIVERY_FAILED,
            ...(input.markReturnPending
              ? {
                  deliveryPinHash: null,
                  deliveryPinEncrypted: null,
                  deliveryPinExpiresAt: null,
                  deliveryPinLockedUntil: null,
                }
              : {}),
          },
        });
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: order.status,
            toStatus: OrderStatus.DELIVERY_FAILED,
            changedById: partner.id,
            actorRole: actor.role,
            note: formattedReason,
          },
        });
      }

      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          status: targetDeliveryStatus,
          failedAt: now,
          failureReason: formattedReason,
          returnInspectionRequired: input.markReturnPending,
          returnInspectionStatus: input.markReturnPending ? "PENDING_RETURN_INSPECTION" : null,
        },
      });

      await tx.deliveryStatusHistory.create({
        data: {
          deliveryId: delivery.id,
          fromStatus: delivery.status,
          toStatus: targetDeliveryStatus,
          changedById: partner.id,
          actorRole: actor.role,
          note: formattedReason,
        },
      });

      await tx.staffNotification.upsert({
        where: {
          eventKey: `admin:delivery-exception:${order.id}:${now.getTime()}`,
        },
        update: {},
        create: {
          eventKey: `admin:delivery-exception:${order.id}:${now.getTime()}`,
          audienceRole: UserRole.ADMIN,
          type: "DELIVERY_EXCEPTION",
          severity: input.markReturnPending ? "CRITICAL" : "WARNING",
          title: input.markReturnPending ? "Return Pending Inspection" : "Delivery Attempt Failed",
          message: `Order ${order.orderNumber} flagged by ${partner.name}: ${formattedReason}`,
          entityType: "Order",
          entityId: order.id,
          href: "/admin/deliveries",
        },
      });
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "DELIVERY_FAILURE_REPORTED",
      entityType: "Order",
      entityId: orderId,
      metadata: {
        reasonCode: input.reasonCode,
        targetDeliveryStatus,
        markReturnPending: input.markReturnPending,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return this.getAssignedDeliveryDetail(actor, orderId);
  },

  async getCashWallet(actor: AuthenticatedActor): Promise<DeliveryCashWalletView> {
    const partner = await assertActivePartner(actor);
    const now = new Date();
    const todayStart = startOfTodayUtc(now);

    const rows = await prisma.delivery.findMany({
      where: {
        partnerId: partner.id,
        OR: [
          { codCollected: true },
          {
            order: {
              payment: {
                status: {
                  in: [PaymentStatus.COLLECTED, PaymentStatus.RECONCILIATION_REQUIRED],
                },
              },
            },
          },
        ],
      },
      orderBy: [{ codCollectedAt: "desc" }, { updatedAt: "desc" }],
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            payment: {
              include: {
                codSettlement: true,
              },
            },
          },
        },
      },
    });

    let todayCashCollectedPaise = 0;
    let totalCashCollectedPaise = 0;
    let awaitingHandoverPaise = 0;
    let awaitingReconciliationPaise = 0;
    let settledCashPaise = 0;

    const collections = rows.map((d) => {
      const payment = d.order.payment;
      const settlement = payment?.codSettlement ?? null;
      const collected = payment?.collectedAmountPaise ?? (d.codCollected ? d.codAmountPaise : 0);

      if (payment?.status === PaymentStatus.COLLECTED) {
        totalCashCollectedPaise += collected;
        if (payment.collectedAt && payment.collectedAt >= todayStart) {
          todayCashCollectedPaise += collected;
        }
        if (
          settlement &&
          (settlement.status === CodSettlementStatus.SETTLED ||
            settlement.status === CodSettlementStatus.DISCREPANCY_RESOLVED)
        ) {
          settledCashPaise += settlement.settledAmountPaise;
        } else if (d.handoverSubmittedAt) {
          awaitingReconciliationPaise += collected;
        } else {
          awaitingHandoverPaise += collected;
        }
      } else if (payment?.status === PaymentStatus.RECONCILIATION_REQUIRED) {
        awaitingReconciliationPaise += payment.collectedAmountPaise ?? payment.amountPaise;
      }

      return {
        deliveryId: d.id,
        orderId: d.order.id,
        orderNumber: d.order.orderNumber,
        paymentId: payment?.id ?? null,
        paymentStatus: payment?.status ?? null,
        codAmountPaise: d.codAmountPaise,
        collectedAmountPaise: payment?.collectedAmountPaise ?? null,
        collectedAt: payment?.collectedAt ? payment.collectedAt.toISOString() : null,
        collectionReference: payment?.collectionReference ?? null,
        handoverSubmittedAt: d.handoverSubmittedAt ? d.handoverSubmittedAt.toISOString() : null,
        handoverBatchRef: d.handoverBatchRef,
        settlementStatus: settlement?.status ?? null,
        settledAmountPaise: settlement?.settledAmountPaise ?? null,
        settledAt: settlement?.settledAt ? settlement.settledAt.toISOString() : null,
        settlementReference: settlement?.settlementReference ?? null,
      };
    });

    return {
      summary: {
        todayCashCollectedPaise,
        totalCashCollectedPaise,
        awaitingHandoverPaise,
        awaitingReconciliationPaise,
        settledCashPaise,
      },
      collections,
    };
  },

  async submitCashHandover(
    actor: AuthenticatedActor,
    input: { orderIds: string[]; handoverReference?: string },
    meta?: RequestAuditMeta
  ): Promise<{ batchReference: string; submittedCount: number; submittedAmountPaise: number }> {
    const now = new Date();
    const uniqueOrderIds = Array.from(new Set(input.orderIds));
    const batchReference =
      input.handoverReference?.trim() ||
      `HND-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const summary = await prisma.$transaction(async (tx) => {
      const partner = await assertActivePartnerTx(tx, actor.userId);
      let submittedAmountPaise = 0;

      for (const orderId of uniqueOrderIds) {
        const deliveries = await tx.$queryRaw<
          Array<{
            id: string;
            partnerId: string | null;
            codCollected: boolean;
            handoverSubmittedAt: Date | null;
          }>
        >(
          Prisma.sql`
            SELECT id, "partnerId", "codCollected", "handoverSubmittedAt"
            FROM "Delivery"
            WHERE "orderId" = ${orderId}
            FOR UPDATE
          `
        );
        const delivery = deliveries[0];
        if (!delivery) {
          throw new DomainError(
            "DELIVERY_NOT_FOUND",
            `Delivery for order ${orderId} not found.`,
            404
          );
        }
        if (delivery.partnerId !== partner.id) {
          throw new AuthorizationError(
            "FORBIDDEN",
            "Cannot submit COD handover for orders not assigned to your partner account.",
            403
          );
        }
        if (!delivery.codCollected) {
          throw new DomainError(
            "COD_NOT_COLLECTED",
            "Only collected COD orders can be submitted for handover.",
            409
          );
        }
        if (delivery.handoverSubmittedAt) {
          throw new DomainError(
            "DUPLICATE_HANDOVER_SUBMISSION",
            "Handover has already been submitted for one or more selected orders.",
            409
          );
        }

        const payment = await tx.payment.findUnique({
          where: { orderId },
          include: { codSettlement: { select: { id: true } } },
        });
        if (!payment || payment.status !== PaymentStatus.COLLECTED) {
          throw new DomainError(
            "PAYMENT_NOT_COLLECTED",
            "Only COLLECTED COD payments are eligible for handover submission.",
            409
          );
        }
        if (payment.codSettlement) {
          throw new DomainError(
            "ALREADY_SETTLED",
            "Selected payment has already been settled by an administrator.",
            409
          );
        }

        await tx.delivery.update({
          where: { id: delivery.id },
          data: {
            handoverSubmittedAt: now,
            handoverBatchRef: batchReference,
          },
        });

        await tx.payment.update({
          where: { id: payment.id },
          data: {
            reconciliationStatus: "HANDOVER_SUBMITTED_AWAITING_ADMIN",
          },
        });

        submittedAmountPaise += payment.collectedAmountPaise ?? payment.amountPaise;
      }

      await tx.staffNotification.upsert({
        where: { eventKey: `admin:handover:${batchReference}` },
        update: {},
        create: {
          eventKey: `admin:handover:${batchReference}`,
          audienceRole: UserRole.ADMIN,
          type: "COD_HANDOVER_SUBMITTED",
          severity: "INFO",
          title: "Partner Cash Handover Submitted",
          message: `${partner.name} submitted cash handover batch ${batchReference} (${uniqueOrderIds.length} orders). Verify in COD Settlements.`,
          entityType: "Payment",
          entityId: uniqueOrderIds[0] ?? partner.id,
          href: "/admin/payments",
        },
      });

      return { submittedAmountPaise };
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "DELIVERY_CASH_HANDOVER_SUBMITTED",
      entityType: "Delivery",
      entityId: batchReference,
      metadata: {
        orderIds: uniqueOrderIds,
        submittedCount: uniqueOrderIds.length,
        submittedAmountPaise: summary.submittedAmountPaise,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    clearSyncTask(getDeliveryAlertsSyncKey(actor.userId));
    return {
      batchReference,
      submittedCount: uniqueOrderIds.length,
      submittedAmountPaise: summary.submittedAmountPaise,
    };
  },

  async queryDeliveryHistory(
    actor: AuthenticatedActor,
    query: {
      search?: string;
      status?: "ALL" | "DELIVERED" | "FAILED" | "RETURN_PENDING" | "RETURNED";
      dateFrom?: string;
      dateTo?: string;
      page?: number;
      pageSize?: number;
    } = {}
  ): Promise<PaginatedDeliveryHistory> {
    const partner = await assertActivePartner(actor);
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(30, Math.max(1, query.pageSize ?? 10));

    const where: Prisma.DeliveryWhereInput = {
      partnerId: partner.id,
      status:
        query.status && query.status !== "ALL"
          ? query.status
          : { in: [...HISTORY_PARTNER_STATUSES] },
    };

    if (query.search?.trim()) {
      const q = query.search.trim();
      where.order = {
        orderNumber: { contains: q, mode: "insensitive" },
      };
    }

    if (query.dateFrom || query.dateTo) {
      const updatedAt: Prisma.DateTimeFilter = {};
      if (query.dateFrom) {
        updatedAt.gte = new Date(`${query.dateFrom}T00:00:00.000Z`);
      }
      if (query.dateTo) {
        updatedAt.lte = new Date(`${query.dateTo}T23:59:59.999Z`);
      }
      where.updatedAt = updatedAt;
    }

    const [total, rows] = await Promise.all([
      prisma.delivery.count({ where }),
      prisma.delivery.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              status: true,
              addressSnapshot: true,
              payment: {
                select: {
                  status: true,
                  codSettlement: { select: { status: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    return {
      items: rows.map((d) => {
        const addr = parseAddress(d.order.addressSnapshot);
        return {
          deliveryId: d.id,
          orderId: d.order.id,
          orderNumber: d.order.orderNumber,
          deliveryStatus: d.status,
          orderStatus: d.order.status,
          codAmountPaise: d.codAmountPaise,
          paymentStatus: d.order.payment?.status ?? null,
          settlementStatus: d.order.payment?.codSettlement?.status ?? null,
          city: addr.city,
          postalCode: addr.postalCode,
          deliveredAt: d.deliveredAt ? d.deliveredAt.toISOString() : null,
          failedAt: d.failedAt ? d.failedAt.toISOString() : null,
          returnedAt: d.returnedAt ? d.returnedAt.toISOString() : null,
          failureReason: d.failureReason,
          updatedAt: d.updatedAt.toISOString(),
        };
      }),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  },

  async syncAndListDeliveryNotifications(
    actor: AuthenticatedActor,
    unreadOnly = false
  ): Promise<PharmacistNotificationsResponse> {
    const partner = await assertActivePartner(actor);
    const now = new Date();
    await syncPartnerNotificationsTx(partner.id, now);

    const rows = await prisma.staffNotification.findMany({
      where: {
        audienceRole: UserRole.DELIVERY_PARTNER,
        eventKey: { startsWith: `delivery-partner:${partner.id}:` },
      },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: {
        reads: {
          where: { userId: partner.id },
          select: { readAt: true },
        },
      },
    });

    const notifications = rows.map((row) => {
      const readRecord = row.reads[0] ?? null;
      return {
        id: row.id,
        eventKey: row.eventKey,
        type: row.type,
        severity:
          row.severity === "CRITICAL"
            ? ("CRITICAL" as const)
            : row.severity === "WARNING"
              ? ("WARNING" as const)
              : ("INFO" as const),
        title: row.title,
        message: row.message,
        href: row.href,
        isRead: Boolean(readRecord),
        readAt: readRecord ? readRecord.readAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      };
    });

    const unreadCount = notifications.filter((n) => !n.isRead).length;
    return {
      notifications: unreadOnly ? notifications.filter((n) => !n.isRead) : notifications,
      unreadCount,
    };
  },

  async markDeliveryNotificationRead(
    actor: AuthenticatedActor,
    notificationId: string
  ): Promise<{ unreadCount: number }> {
    const partner = await assertActivePartner(actor);
    const now = new Date();

    if (notificationId === "ALL") {
      const allIds = await prisma.staffNotification.findMany({
        where: {
          audienceRole: UserRole.DELIVERY_PARTNER,
          eventKey: { startsWith: `delivery-partner:${partner.id}:` },
        },
        select: { id: true },
      });
      if (allIds.length > 0) {
        await prisma.staffNotificationRead.createMany({
          data: allIds.map((n) => ({
            notificationId: n.id,
            userId: partner.id,
            readAt: now,
          })),
          skipDuplicates: true,
        });
      }
      return { unreadCount: 0 };
    }

    const exists = await prisma.staffNotification.findFirst({
      where: {
        id: notificationId,
        audienceRole: UserRole.DELIVERY_PARTNER,
        eventKey: { startsWith: `delivery-partner:${partner.id}:` },
      },
      select: { id: true },
    });

    if (!exists) {
      throw new DomainError("NOTIFICATION_NOT_FOUND", "Notification not found.", 404);
    }

    await prisma.staffNotificationRead.upsert({
      where: {
        notificationId_userId: { notificationId, userId: partner.id },
      },
      update: {},
      create: { notificationId, userId: partner.id, readAt: now },
    });

    const res = await this.syncAndListDeliveryNotifications(actor, false);
    return { unreadCount: res.unreadCount };
  },

  async regenerateCustomerDeliveryOtp(
    actor: AuthenticatedActor,
    orderId: string,
    meta?: RequestAuditMeta
  ): Promise<{ otp: string; expiresAt: string }> {
    if (actor.role !== UserRole.CUSTOMER) {
      throw new AuthorizationError(
        "FORBIDDEN",
        "Only the owning customer can view or regenerate the delivery verification OTP.",
        403
      );
    }

    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const orders = await tx.$queryRaw<
        Array<{
          id: string;
          customerId: string;
          status: OrderStatus;
          deliveryPinConsumedAt: Date | null;
          deliveryPinLockedUntil: Date | null;
        }>
      >(
        Prisma.sql`
          SELECT id, "customerId", status, "deliveryPinConsumedAt", "deliveryPinLockedUntil"
          FROM "Order"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const order = orders[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }
      if (order.customerId !== actor.userId) {
        throw new AuthorizationError(
          "FORBIDDEN",
          "You do not have permission to regenerate an OTP for this order.",
          403
        );
      }

      const delivery = await tx.delivery.findUnique({
        where: { orderId: order.id },
        select: { id: true, partnerId: true, status: true },
      });

      if (
        !delivery ||
        !delivery.partnerId ||
        (delivery.status !== DeliveryStatus.PICKED_UP &&
          delivery.status !== DeliveryStatus.IN_TRANSIT &&
          delivery.status !== DeliveryStatus.OUT_FOR_DELIVERY &&
          delivery.status !== DeliveryStatus.FAILED_ATTEMPT)
      ) {
        throw new DomainError(
          "OTP_STAGE_NOT_ELIGIBLE",
          "Delivery verification OTP is only available after pharmacy pickup and before completion.",
          409
        );
      }

      if (order.deliveryPinConsumedAt) {
        throw new DomainError(
          "DELIVERY_OTP_ALREADY_USED",
          "Delivery verification OTP has already been consumed.",
          409
        );
      }

      if (order.deliveryPinLockedUntil && order.deliveryPinLockedUntil > now) {
        throw new DomainError(
          "DELIVERY_OTP_LOCKED",
          `OTP verification is temporarily locked until ${order.deliveryPinLockedUntil.toISOString()}.`,
          423
        );
      }

      const otp = generateSixDigitOtp();
      const otpHash = hashDeliveryOtp({
        otp,
        orderId: order.id,
        customerId: order.customerId,
        partnerId: delivery.partnerId,
      });
      const otpEncrypted = encryptDeliveryOtpForCustomer(otp);
      const expiresAt = addMinutes(now, DELIVERY_OTP_TTL_MINUTES);

      await tx.order.update({
        where: { id: order.id },
        data: {
          deliveryPinHash: otpHash,
          deliveryPinEncrypted: otpEncrypted,
          deliveryPinExpiresAt: expiresAt,
          deliveryPinAttempts: 0,
        },
      });

      return { otp, expiresAt };
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "CUSTOMER_DELIVERY_OTP_REGENERATED",
      entityType: "Order",
      entityId: orderId,
      metadata: {
        expiresAt: result.expiresAt.toISOString(),
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return {
      otp: decryptDeliveryOtpForCustomer(encryptDeliveryOtpForCustomer(result.otp)) ?? result.otp,
      expiresAt: result.expiresAt.toISOString(),
    };
  },
};
