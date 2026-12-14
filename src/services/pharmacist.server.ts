import {
  OrderStatus,
  PrescriptionStatus,
  Prisma,
  ReservationStatus,
  UserRole,
} from "@prisma/client";
import { runDebouncedSingleFlight } from "@/lib/cache";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import {
  classifyInventoryBatch,
  computePharmacistMedicineStock,
  PHARMACY_EXPIRY_WINDOWS_DAYS,
  PHARMACY_LOW_STOCK_THRESHOLD,
} from "@/lib/domain/pharmacy-ops";
import { PHARMACIST_ORDER_STATUS_GROUPS } from "@/lib/validators/pharmacist";
import { AuthorizationError, type AuthenticatedActor } from "@/lib/rbac";
import { orderServerService } from "@/services/order.server";
import { prescriptionServerService } from "@/services/prescription.server";
import type { RequestAuditMeta } from "@/services/checkout.server";
import type {
  OperationalAlertItem,
  PaginatedPharmacistInventory,
  PaginatedPharmacistOrders,
  PharmacistAlertsResponse,
  PharmacistInventoryItem,
  PharmacistMedicineBatchDetail,
  PharmacistNotificationItem,
  PharmacistNotificationsResponse,
  PharmacistOrderDetail,
  PharmacistOrderQueueItem,
  PharmacistOverviewStats,
} from "@/types/pharmacist";

function assertPharmacistOrAdmin(actor: AuthenticatedActor): void {
  if (actor.role !== UserRole.PHARMACIST && actor.role !== UserRole.ADMIN) {
    throw new AuthorizationError(
      "FORBIDDEN",
      "Only authorized pharmacist accounts can access pharmacy operations.",
      403
    );
  }
}

function parseJsonStringArray(value: Prisma.JsonValue | null | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function parseAddressMinimal(value: Prisma.JsonValue): {
  recipientName: string;
  city: string;
  state: string;
  postalCode: string;
} {
  const obj =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    recipientName: typeof obj.recipientName === "string" ? obj.recipientName : "Customer",
    city: typeof obj.city === "string" ? obj.city : "",
    state: typeof obj.state === "string" ? obj.state : "",
    postalCode: typeof obj.postalCode === "string" ? obj.postalCode : "",
  };
}

function parseChecklist(value: Prisma.JsonValue | null | undefined): {
  checkedItemIds: string[];
  updatedAt: string | null;
  updatedByName: string | null;
} {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { checkedItemIds: [], updatedAt: null, updatedByName: null };
  }
  const obj = value as Record<string, unknown>;
  return {
    checkedItemIds: Array.isArray(obj.checkedItemIds)
      ? obj.checkedItemIds.filter((v): v is string => typeof v === "string")
      : [],
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : null,
    updatedByName: typeof obj.updatedByName === "string" ? obj.updatedByName : null,
  };
}

function extractFirstName(fullName: string): string {
  const clean = fullName.trim();
  if (!clean) return "Customer";
  return clean.split(/\s+/)[0] ?? clean;
}

function buildChecklistSnapshot(value: Prisma.JsonValue | null | undefined): {
  checkedItemIds: string[];
  updatedAt: string | null;
  updatedByName: string | null;
} {
  return parseChecklist(value);
}

function formatUtcDayLabel(date: Date): string {
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" });
}

function formatUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function summarizeAuditAction(
  action: string,
  entityType: string,
  metadata: Prisma.JsonValue
): string {
  const meta =
    typeof metadata === "object" && metadata !== null && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>)
      : {};
  const ref =
    typeof meta.referenceCode === "string"
      ? meta.referenceCode
      : typeof meta.orderNumber === "string"
        ? meta.orderNumber
        : typeof meta.toStatus === "string"
          ? meta.toStatus
          : "";
  const label = action.replace(/_/g, " ").toLowerCase();
  return `${entityType}: ${label}${ref ? ` (${ref})` : ""}`;
}

async function computeOrderValidationState(
  order: {
    id: string;
    customerId: string;
    status: OrderStatus;
    requiresPrescription: boolean;
    prescriptionId: string | null;
    prescriptionIds: Prisma.JsonValue | null;
    checkoutSessionId: string | null;
    items: Array<{
      id: string;
      medicineId: string;
      quantity: number;
      batch: {
        id: string;
        batchNumber: string;
        quantityAvailable: number;
        quantityReserved: number;
        isActive: boolean;
        isQuarantined: boolean;
        isRecalled: boolean;
        expiryDate: Date;
      } | null;
      medicine: {
        name: string;
        isActive: boolean;
      };
    }>;
  },
  now: Date
) {
  let rxEligible = true;
  let rxReason = order.requiresPrescription
    ? "Pharmacist prescription approval active."
    : "OTC order — prescription not required.";
  let rxReadiness: PharmacistOrderQueueItem["rxReadiness"] = order.requiresPrescription
    ? "APPROVED"
    : "NOT_REQUIRED";

  const linkedRxIds = parseJsonStringArray(order.prescriptionIds);
  if (order.prescriptionId && !linkedRxIds.includes(order.prescriptionId)) {
    linkedRxIds.unshift(order.prescriptionId);
  }

  let linkedPrescriptions: PharmacistOrderDetail["linkedPrescriptions"] = [];

  if (order.requiresPrescription) {
    if (order.checkoutSessionId) {
      const allocations = await prisma.prescriptionAllocation.findMany({
        where: {
          checkoutSessionId: order.checkoutSessionId,
          status: { in: [ReservationStatus.ACTIVE, ReservationStatus.COMMITTED] },
        },
        include: {
          prescription: {
            select: {
              id: true,
              referenceCode: true,
              customerId: true,
              status: true,
              expiresAt: true,
              approvedMedicines: {
                include: {
                  medicine: { select: { name: true } },
                },
              },
            },
          },
          approval: {
            select: {
              medicineId: true,
              approvedQuantity: true,
            },
          },
        },
      });

      const seenRx = new Map<string, PharmacistOrderDetail["linkedPrescriptions"][number]>();
      if (allocations.length === 0) {
        rxEligible = false;
        rxReadiness = "MISSING";
        rxReason = "No active prescription allocation covers this Rx order.";
      } else {
        for (const alloc of allocations) {
          const valid =
            alloc.prescription.customerId === order.customerId &&
            alloc.prescription.status === PrescriptionStatus.APPROVED &&
            alloc.prescription.expiresAt > now &&
            alloc.quantity <= alloc.approval.approvedQuantity;

          seenRx.set(alloc.prescription.id, {
            id: alloc.prescription.id,
            referenceCode: alloc.prescription.referenceCode,
            status: alloc.prescription.status,
            expiresAt: alloc.prescription.expiresAt.toISOString(),
            isCurrentlyValid: valid,
            approvedMedicines: alloc.prescription.approvedMedicines.map((m) => ({
              medicineId: m.medicineId,
              medicineName: m.medicine.name,
              approvedQuantity: m.approvedQuantity,
            })),
          });

          if (!valid) {
            rxEligible = false;
            rxReadiness = "BLOCKED";
            if (alloc.prescription.status !== PrescriptionStatus.APPROVED) {
              rxReason = `Prescription ${alloc.prescription.referenceCode} is ${alloc.prescription.status}.`;
            } else if (alloc.prescription.expiresAt <= now) {
              rxReason = `Prescription ${alloc.prescription.referenceCode} has expired.`;
            } else if (alloc.quantity > alloc.approval.approvedQuantity) {
              rxReason = `Requested quantity (${alloc.quantity}) exceeds approved quantity (${alloc.approval.approvedQuantity}).`;
            } else {
              rxReason = "Prescription customer ownership verification failed.";
            }
          }
        }
        linkedPrescriptions = Array.from(seenRx.values());
      }
    } else if (linkedRxIds.length === 0) {
      rxEligible = false;
      rxReadiness = "MISSING";
      rxReason = "Linked prescription missing for Rx order.";
    } else {
      const rxRows = await prisma.prescription.findMany({
        where: { id: { in: linkedRxIds } },
        select: {
          id: true,
          referenceCode: true,
          customerId: true,
          status: true,
          expiresAt: true,
          approvedMedicines: {
            include: { medicine: { select: { name: true } } },
          },
        },
      });
      linkedPrescriptions = rxRows.map((rx) => {
        const valid =
          rx.customerId === order.customerId &&
          rx.status === PrescriptionStatus.APPROVED &&
          rx.expiresAt > now;
        if (!valid) {
          rxEligible = false;
          rxReadiness = "BLOCKED";
          rxReason = `Prescription ${rx.referenceCode} is ${rx.status} or expired.`;
        }
        return {
          id: rx.id,
          referenceCode: rx.referenceCode,
          status: rx.status,
          expiresAt: rx.expiresAt.toISOString(),
          isCurrentlyValid: valid,
          approvedMedicines: rx.approvedMedicines.map((m) => ({
            medicineId: m.medicineId,
            medicineName: m.medicine.name,
            approvedQuantity: m.approvedQuantity,
          })),
        };
      });
      if (rxRows.length === 0) {
        rxEligible = false;
        rxReadiness = "MISSING";
        rxReason = "Linked prescription record could not be located.";
      }
    }
  }

  let inventoryEligible = true;
  let inventoryReason = "All allocated FEFO batches are active and unexpired.";

  for (const item of order.items) {
    if (!item.medicine.isActive) {
      inventoryEligible = false;
      inventoryReason = `${item.medicine.name} is inactive.`;
      break;
    }
    if (!item.batch) {
      inventoryEligible = false;
      inventoryReason = `Missing batch allocation for ${item.medicine.name}.`;
      break;
    }
    if (item.batch.isRecalled) {
      inventoryEligible = false;
      inventoryReason = `Batch ${item.batch.batchNumber} (${item.medicine.name}) is recalled.`;
      break;
    }
    if (item.batch.isQuarantined) {
      inventoryEligible = false;
      inventoryReason = `Batch ${item.batch.batchNumber} (${item.medicine.name}) is quarantined.`;
      break;
    }
    if (!item.batch.isActive || item.batch.expiryDate <= now) {
      inventoryEligible = false;
      inventoryReason = `Batch ${item.batch.batchNumber} (${item.medicine.name}) is expired or inactive.`;
      break;
    }
  }

  return {
    rxEligible,
    rxReason,
    rxReadiness,
    inventoryEligible,
    inventoryReason,
    linkedPrescriptions,
  };
}

function mapQueueOrderRow(
  row: {
    id: string;
    orderNumber: string;
    createdAt: Date;
    status: OrderStatus;
    paymentMethod: Prisma.OrderGetPayload<{ select: { paymentMethod: true } }>["paymentMethod"];
    requiresPrescription: boolean;
    fulfillmentBlockedReason: string | null;
    totalPaise: number;
    addressSnapshot: Prisma.JsonValue;
    payment: { status: Prisma.PaymentGetPayload<{ select: { status: true } }>["status"] } | null;
    items: Array<{
      id: string;
      quantity: number;
      medicineSnapshot: Prisma.JsonValue;
      medicine: { name: string; imageUrl: string; isActive: boolean };
      batch: {
        id: string;
        batchNumber: string;
        quantityAvailable: number;
        quantityReserved: number;
        isActive: boolean;
        isQuarantined: boolean;
        isRecalled: boolean;
        expiryDate: Date;
      } | null;
    }>;
  },
  rxSummary: {
    rxReadiness: PharmacistOrderQueueItem["rxReadiness"];
    rxReason: string;
    inventoryEligible: boolean;
  },
  now: Date
): PharmacistOrderQueueItem {
  const addr = parseAddressMinimal(row.addressSnapshot);
  const itemsPreview = row.items.slice(0, 3).map((item) => {
    const snap =
      typeof item.medicineSnapshot === "object" &&
      item.medicineSnapshot !== null &&
      !Array.isArray(item.medicineSnapshot)
        ? (item.medicineSnapshot as Record<string, unknown>)
        : {};
    const cls = item.batch ? classifyInventoryBatch(item.batch, now) : null;
    return {
      id: item.id,
      medicineName: typeof snap.name === "string" ? snap.name : item.medicine.name,
      imageUrl: typeof snap.imageUrl === "string" ? snap.imageUrl : item.medicine.imageUrl,
      quantity: item.quantity,
      batchNumber:
        item.batch?.batchNumber ?? (typeof snap.batchNumber === "string" ? snap.batchNumber : null),
      batchExpiryDate: item.batch ? item.batch.expiryDate.toISOString() : null,
      batchStatusLabel: cls ? cls.label : item.batch ? "Allocated" : "Batch Unassigned",
    };
  });

  let deliveryReadiness = "Pending Pharmacy Intake";
  if (row.status === OrderStatus.FULFILLMENT_BLOCKED) {
    deliveryReadiness = "Blocked — Action Required";
  } else if (row.status === OrderStatus.PROCESSING || row.status === OrderStatus.PACKING) {
    deliveryReadiness = "Preparing in Pharmacy";
  } else if (row.status === OrderStatus.PACKED) {
    deliveryReadiness = "Packed — Verify for Dispatch";
  } else if (row.status === OrderStatus.READY_FOR_DISPATCH) {
    deliveryReadiness = "Ready for Delivery Handoff";
  } else if (row.status === OrderStatus.OUT_FOR_DELIVERY) {
    deliveryReadiness = "Dispatched";
  } else if (row.status === OrderStatus.DELIVERED) {
    deliveryReadiness = "Delivered";
  } else if (
    row.status === OrderStatus.CANCELLED ||
    row.status === OrderStatus.CANCELLED_RX_REJECTED
  ) {
    deliveryReadiness = "Cancelled";
  }

  return {
    id: row.id,
    orderNumber: row.orderNumber,
    createdAt: row.createdAt.toISOString(),
    status: row.status,
    paymentMethod: row.paymentMethod,
    paymentStatus: row.payment?.status ?? null,
    requiresPrescription: row.requiresPrescription,
    rxReadiness: rxSummary.rxReadiness,
    rxSummaryLabel: rxSummary.rxReason,
    inventoryReadiness: rxSummary.inventoryEligible ? "ELIGIBLE" : "ATTENTION_REQUIRED",
    deliveryReadiness,
    fulfillmentBlockedReason: row.fulfillmentBlockedReason,
    itemCount: row.items.reduce((sum, i) => sum + i.quantity, 0),
    totalPaise: row.totalPaise,
    customerFirstName: extractFirstName(addr.recipientName),
    deliveryCity: addr.city,
    deliveryState: addr.state,
    itemsPreview,
  };
}

async function syncOperationalNotificationsTx(now: Date): Promise<void> {
  await runDebouncedSingleFlight("sync:pharmacist-alerts", 20_000, async () => {
    const candidates: Array<{
      eventKey: string;
      type: string;
      severity: "CRITICAL" | "WARNING" | "INFO";
      title: string;
      message: string;
      entityType: string;
      entityId: string;
      href: string;
    }> = [];

    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [pendingRx, resubmittedRx, awaitingOrders, blockedOrders, medicines, nearBatches] =
      await Promise.all([
        prisma.prescription.findMany({
          where: { status: PrescriptionStatus.PENDING_REVIEW },
          orderBy: { createdAt: "desc" },
          take: 15,
          select: { id: true, referenceCode: true, patientName: true, version: true },
        }),
        prisma.prescription.findMany({
          where: { status: PrescriptionStatus.RESUBMISSION_REQUIRED },
          orderBy: { updatedAt: "desc" },
          take: 10,
          select: { id: true, referenceCode: true, patientName: true, version: true },
        }),
        prisma.order.findMany({
          where: { status: OrderStatus.CONFIRMED },
          orderBy: { createdAt: "desc" },
          take: 15,
          select: { id: true, orderNumber: true, requiresPrescription: true },
        }),
        prisma.order.findMany({
          where: { status: OrderStatus.FULFILLMENT_BLOCKED },
          orderBy: { updatedAt: "desc" },
          take: 15,
          select: { id: true, orderNumber: true, fulfillmentBlockedReason: true },
        }),
        prisma.medicine.findMany({
          where: { isActive: true },
          select: {
            id: true,
            slug: true,
            name: true,
            batches: {
              select: {
                quantityAvailable: true,
                quantityReserved: true,
                isActive: true,
                isQuarantined: true,
                isRecalled: true,
                expiryDate: true,
              },
            },
          },
        }),
        prisma.inventoryBatch.findMany({
          where: {
            isActive: true,
            isQuarantined: false,
            isRecalled: false,
            expiryDate: { gt: now, lte: in30Days },
            quantityAvailable: { gt: 0 },
          },
          include: {
            medicine: { select: { name: true, slug: true } },
          },
          take: 20,
        }),
      ]);

    for (const rx of pendingRx) {
      candidates.push({
        eventKey: `rx_pending:${rx.id}:v${rx.version}`,
        type: rx.version > 1 ? "RX_RESUBMITTED" : "RX_PENDING_REVIEW",
        severity: rx.version > 1 ? "WARNING" : "INFO",
        title:
          rx.version > 1 ? `Resubmitted Rx ${rx.referenceCode}` : `Pending Rx ${rx.referenceCode}`,
        message: `Patient ${rx.patientName} awaits clinical pharmacist review.`,
        entityType: "Prescription",
        entityId: rx.id,
        href: `/pharmacist/prescriptions?rx=${rx.id}`,
      });
    }

    for (const rx of resubmittedRx) {
      candidates.push({
        eventKey: `rx_resub_req:${rx.id}:v${rx.version}`,
        type: "RX_RESUBMISSION_REQUESTED",
        severity: "INFO",
        title: `Awaiting patient re-upload (${rx.referenceCode})`,
        message: `Resubmission requested for ${rx.patientName}.`,
        entityType: "Prescription",
        entityId: rx.id,
        href: `/pharmacist/prescriptions?rx=${rx.id}`,
      });
    }

    for (const ord of awaitingOrders) {
      candidates.push({
        eventKey: `order_confirmed:${ord.id}`,
        type: "ORDER_AWAITING_PREP",
        severity: "INFO",
        title: `Order ${ord.orderNumber} ready for preparation`,
        message: ord.requiresPrescription
          ? "Confirmed Rx COD order awaiting pharmacy intake and packing."
          : "Confirmed OTC COD order awaiting pharmacy intake and packing.",
        entityType: "Order",
        entityId: ord.id,
        href: `/pharmacist/orders/${ord.id}`,
      });
    }

    for (const ord of blockedOrders) {
      candidates.push({
        eventKey: `order_blocked:${ord.id}`,
        type: "FULFILLMENT_BLOCKED",
        severity: "CRITICAL",
        title: `Fulfillment blocked on ${ord.orderNumber}`,
        message:
          ord.fulfillmentBlockedReason ??
          "Order requires clinical or inventory resolution before packing.",
        entityType: "Order",
        entityId: ord.id,
        href: `/pharmacist/orders/${ord.id}`,
      });
    }

    for (const med of medicines) {
      const stock = computePharmacistMedicineStock(med.batches, now, PHARMACY_LOW_STOCK_THRESHOLD);
      if (stock.isOutOfStock) {
        candidates.push({
          eventKey: `stock_out:${med.id}`,
          type: "OUT_OF_STOCK",
          severity: "CRITICAL",
          title: `Out of stock: ${med.name}`,
          message: "0 sellable FEFO units remaining across active batches.",
          entityType: "Medicine",
          entityId: med.id,
          href: `/pharmacist/inventory/${med.slug}`,
        });
      } else if (stock.isLowStock) {
        candidates.push({
          eventKey: `stock_low:${med.id}`,
          type: "LOW_STOCK",
          severity: "WARNING",
          title: `Low stock alert: ${med.name}`,
          message: `${stock.availableUnits} sellable units left (threshold <= ${PHARMACY_LOW_STOCK_THRESHOLD}).`,
          entityType: "Medicine",
          entityId: med.id,
          href: `/pharmacist/inventory/${med.slug}`,
        });
      }
    }

    for (const batch of nearBatches) {
      const days = Math.ceil((batch.expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      candidates.push({
        eventKey: `batch_expiry_30:${batch.id}`,
        type: "BATCH_EXPIRING",
        severity: "WARNING",
        title: `Batch ${batch.batchNumber} expiring in ${days}d`,
        message: `${batch.medicine.name} has ${Math.max(0, batch.quantityAvailable - batch.quantityReserved)} sellable units nearing expiry.`,
        entityType: "InventoryBatch",
        entityId: batch.id,
        href: `/pharmacist/inventory/${batch.medicine.slug}`,
      });
    }

    if (candidates.length > 0) {
      await prisma.staffNotification.createMany({
        data: candidates.map((c) => ({
          ...c,
          audienceRole: UserRole.PHARMACIST,
        })),
        skipDuplicates: true,
      });
    }
  });
}

export const pharmacistServerService = {
  async getOverviewStats(actor: AuthenticatedActor): Promise<PharmacistOverviewStats> {
    assertPharmacistOrAdmin(actor);
    const now = new Date();
    const in30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const in60 = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
    const in90 = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    await syncOperationalNotificationsTx(now);

    const sevenDaysAgo = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 6)
    );

    const [
      rxGroups,
      orderGroups,
      medicines,
      batches,
      recentAuditRows,
      recentRxQueue,
      recentOrdersRaw,
      recentRxDates,
      recentReviewDates,
      totalNotifs,
      readNotifs,
    ] = await Promise.all([
      prisma.prescription.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.order.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.medicine.findMany({
        where: { isActive: true },
        select: {
          id: true,
          batches: {
            select: {
              quantityAvailable: true,
              quantityReserved: true,
              isActive: true,
              isQuarantined: true,
              isRecalled: true,
              expiryDate: true,
            },
          },
        },
      }),
      prisma.inventoryBatch.findMany({
        select: {
          quantityAvailable: true,
          quantityReserved: true,
          isActive: true,
          isQuarantined: true,
          isRecalled: true,
          expiryDate: true,
        },
      }),
      prisma.auditLog.findMany({
        where: {
          OR: [
            {
              entityType: {
                in: ["Prescription", "PrescriptionDocument", "Order", "InventoryBatch"],
              },
            },
            { actorId: actor.userId },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          actorRole: true,
          metadata: true,
          createdAt: true,
        },
      }),
      prescriptionServerService.queryPharmacistQueue(actor.userId, { page: 1, pageSize: 5 }),
      prisma.order.findMany({
        where: {
          status: {
            in: [
              OrderStatus.CONFIRMED,
              OrderStatus.PROCESSING,
              OrderStatus.PACKING,
              OrderStatus.PACKED,
              OrderStatus.READY_FOR_DISPATCH,
              OrderStatus.FULFILLMENT_BLOCKED,
            ],
          },
        },
        orderBy: { createdAt: "asc" },
        take: 5,
        include: {
          payment: { select: { status: true } },
          items: {
            include: {
              medicine: { select: { name: true, imageUrl: true, isActive: true } },
              batch: true,
            },
          },
        },
      }),
      prisma.prescription.findMany({
        where: { createdAt: { gte: sevenDaysAgo } },
        select: { createdAt: true },
      }),
      prisma.prescriptionReview.findMany({
        where: { createdAt: { gte: sevenDaysAgo } },
        select: { createdAt: true },
      }),
      prisma.staffNotification.count({
        where: { audienceRole: UserRole.PHARMACIST },
      }),
      prisma.staffNotificationRead.count({
        where: {
          userId: actor.userId,
          notification: { audienceRole: UserRole.PHARMACIST },
        },
      }),
    ]);

    const rxMap = new Map(rxGroups.map((g) => [g.status, g._count._all]));
    const orderMap = new Map(orderGroups.map((g) => [g.status, g._count._all]));

    let healthyStock = 0;
    let lowStock = 0;
    let outOfStock = 0;
    for (const m of medicines) {
      const s = computePharmacistMedicineStock(m.batches, now, PHARMACY_LOW_STOCK_THRESHOLD);
      if (s.isOutOfStock) outOfStock += 1;
      else if (s.isLowStock) lowStock += 1;
      else healthyStock += 1;
    }

    let nearExpiry30d = 0;
    let nearExpiry60d = 0;
    let nearExpiry90d = 0;
    let expiredBatches = 0;
    let quarantinedOrRecalled = 0;
    for (const b of batches) {
      if (b.isQuarantined || b.isRecalled) quarantinedOrRecalled += 1;
      else if (b.expiryDate <= now) expiredBatches += 1;
      else if (b.expiryDate <= in30) nearExpiry30d += 1;
      else if (b.expiryDate <= in60) nearExpiry60d += 1;
      else if (b.expiryDate <= in90) nearExpiry90d += 1;
    }

    // 7-day real time series
    const dayBuckets = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(sevenDaysAgo.getTime() + i * 24 * 60 * 60 * 1000);
      return {
        key: formatUtcDateKey(d),
        dayLabel: formatUtcDayLabel(d),
        uploads: 0,
        reviews: 0,
      };
    });
    const bucketMap = new Map(dayBuckets.map((b) => [b.key, b]));
    for (const row of recentRxDates) {
      const b = bucketMap.get(formatUtcDateKey(row.createdAt));
      if (b) b.uploads += 1;
    }
    for (const row of recentReviewDates) {
      const b = bucketMap.get(formatUtcDateKey(row.createdAt));
      if (b) b.reviews += 1;
    }

    const recentOrders = await Promise.all(
      recentOrdersRaw.map(async (ord) => {
        const val = await computeOrderValidationState(ord, now);
        return mapQueueOrderRow(ord, val, now);
      })
    );

    const awaitingPrep = orderMap.get(OrderStatus.CONFIRMED) ?? 0;
    const processing =
      (orderMap.get(OrderStatus.PROCESSING) ?? 0) + (orderMap.get(OrderStatus.PACKING) ?? 0);
    const packed = orderMap.get(OrderStatus.PACKED) ?? 0;
    const readyForDispatch =
      (orderMap.get(OrderStatus.READY_FOR_DISPATCH) ?? 0) +
      (orderMap.get(OrderStatus.ASSIGNED_FOR_DELIVERY) ?? 0);
    const blocked = orderMap.get(OrderStatus.FULFILLMENT_BLOCKED) ?? 0;
    const dispatched =
      (orderMap.get(OrderStatus.OUT_FOR_DELIVERY) ?? 0) +
      (orderMap.get(OrderStatus.DELIVERED) ?? 0);

    return {
      prescriptions: {
        pendingReview: rxMap.get(PrescriptionStatus.PENDING_REVIEW) ?? 0,
        underReview: rxMap.get(PrescriptionStatus.UNDER_REVIEW) ?? 0,
        approved: rxMap.get(PrescriptionStatus.APPROVED) ?? 0,
        rejected: rxMap.get(PrescriptionStatus.REJECTED) ?? 0,
        resubmissionRequired: rxMap.get(PrescriptionStatus.RESUBMISSION_REQUIRED) ?? 0,
        total: Array.from(rxMap.values()).reduce((sum, n) => sum + n, 0),
      },
      orders: {
        awaitingPrep,
        processing,
        packed,
        readyForDispatch,
        blocked,
        dispatched,
      },
      inventory: {
        totalMedicines: medicines.length,
        healthyStock,
        lowStock,
        outOfStock,
        nearExpiry30d,
        nearExpiry60d,
        nearExpiry90d,
        expiredBatches,
        quarantinedOrRecalled,
      },
      unreadNotificationsCount: Math.max(0, totalNotifs - readNotifs),
      rxActivitySeries: dayBuckets.map(({ dayLabel, uploads, reviews }) => ({
        dayLabel,
        uploads,
        reviews,
      })),
      fulfillmentSeries: [
        { stage: "Awaiting Prep", count: awaitingPrep, tone: "sapphire" },
        { stage: "Processing", count: processing, tone: "ice" },
        { stage: "Packed", count: packed, tone: "emerald" },
        { stage: "Ready Dispatch", count: readyForDispatch, tone: "emerald" },
        { stage: "Hold / Blocked", count: blocked, tone: "rose" },
      ],
      inventorySeries: [
        { label: "Healthy Stock", count: healthyStock, tone: "emerald" },
        { label: `Low (<= ${PHARMACY_LOW_STOCK_THRESHOLD})`, count: lowStock, tone: "amber" },
        { label: "Out of Stock", count: outOfStock, tone: "rose" },
        {
          label: "Expiring <= 90d",
          count: nearExpiry30d + nearExpiry60d + nearExpiry90d,
          tone: "sapphire",
        },
      ],
      recentActivity: recentAuditRows.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        actorRole: a.actorRole,
        summary: summarizeAuditAction(a.action, a.entityType, a.metadata),
        createdAt: a.createdAt.toISOString(),
      })),
      recentPrescriptions: recentRxQueue.items,
      recentOrders,
    };
  },

  async queryFulfillmentOrders(
    actor: AuthenticatedActor,
    params: {
      search?: string;
      status?:
        | "ACTIVE"
        | "AWAITING_PREP"
        | "PROCESSING"
        | "PACKED"
        | "READY_FOR_DISPATCH"
        | "FULFILLMENT_BLOCKED"
        | "COMPLETED"
        | "ALL";
      rxFilter?: "ALL" | "RX_ONLY" | "OTC_ONLY";
      sort?: "CREATED_DESC" | "CREATED_ASC";
      page?: number;
      pageSize?: number;
    } = {}
  ): Promise<PaginatedPharmacistOrders> {
    assertPharmacistOrAdmin(actor);
    const now = new Date();
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(30, Math.max(1, params.pageSize ?? 10));

    const where: Prisma.OrderWhereInput = {};
    const statusGroup = params.status ?? "ACTIVE";
    if (statusGroup === "ACTIVE") {
      where.status = {
        in: [
          OrderStatus.CONFIRMED,
          OrderStatus.PROCESSING,
          OrderStatus.PACKING,
          OrderStatus.PACKED,
          OrderStatus.READY_FOR_DISPATCH,
          OrderStatus.FULFILLMENT_BLOCKED,
        ],
      };
    } else if (statusGroup !== "ALL") {
      const groupStatuses = PHARMACIST_ORDER_STATUS_GROUPS[statusGroup];
      where.status = { in: [...groupStatuses] };
    }

    if (params.rxFilter === "RX_ONLY") {
      where.requiresPrescription = true;
    } else if (params.rxFilter === "OTC_ONLY") {
      where.requiresPrescription = false;
    }

    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim();
      where.OR = [
        { orderNumber: { contains: q, mode: "insensitive" } },
        { items: { some: { medicine: { name: { contains: q, mode: "insensitive" } } } } },
      ];
    }

    const orderBy: Prisma.OrderOrderByWithRelationInput = {
      createdAt: params.sort === "CREATED_DESC" ? "desc" : "asc",
    };

    const [total, rows] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          payment: { select: { status: true } },
          items: {
            include: {
              medicine: { select: { name: true, imageUrl: true, isActive: true } },
              batch: true,
            },
          },
        },
      }),
    ]);

    const items = await Promise.all(
      rows.map(async (ord) => {
        const val = await computeOrderValidationState(ord, now);
        return mapQueueOrderRow(ord, val, now);
      })
    );

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  },

  async getFulfillmentOrderDetail(
    actor: AuthenticatedActor,
    orderId: string
  ): Promise<PharmacistOrderDetail> {
    assertPharmacistOrAdmin(actor);
    const now = new Date();

    const row = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        payment: { select: { status: true } },
        statusHistory: { orderBy: { createdAt: "asc" } },
        items: {
          orderBy: { id: "asc" },
          include: {
            medicine: {
              select: {
                id: true,
                slug: true,
                name: true,
                packSize: true,
                imageUrl: true,
                isActive: true,
              },
            },
            batch: true,
          },
        },
      },
    });

    if (!row) {
      throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
    }

    const val = await computeOrderValidationState(row, now);
    const checklist = buildChecklistSnapshot(row.preparationChecklist);
    const checkedSet = new Set(checklist.checkedItemIds);
    const addr = parseAddressMinimal(row.addressSnapshot);

    const mappedItems: PharmacistOrderDetail["items"] = row.items.map((item) => {
      const snap =
        typeof item.medicineSnapshot === "object" &&
        item.medicineSnapshot !== null &&
        !Array.isArray(item.medicineSnapshot)
          ? (item.medicineSnapshot as Record<string, unknown>)
          : {};
      const cls = item.batch ? classifyInventoryBatch(item.batch, now) : null;
      const isBatchEligible = Boolean(
        item.batch &&
        item.medicine.isActive &&
        item.batch.isActive &&
        !item.batch.isQuarantined &&
        !item.batch.isRecalled &&
        item.batch.expiryDate > now
      );

      return {
        id: item.id,
        medicineId: item.medicineId,
        medicineSlug: typeof snap.slug === "string" ? snap.slug : item.medicine.slug,
        medicineName: typeof snap.name === "string" ? snap.name : item.medicine.name,
        packSize: typeof snap.packSize === "string" ? snap.packSize : item.medicine.packSize,
        imageUrl: typeof snap.imageUrl === "string" ? snap.imageUrl : item.medicine.imageUrl,
        requiresPrescription: item.requiresPrescriptionSnapshot,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        lineTotalPaise: item.lineTotalPaise,
        batchId: item.batch?.id ?? null,
        batchNumber:
          item.batch?.batchNumber ??
          (typeof snap.batchNumber === "string" ? snap.batchNumber : null),
        batchExpiryDate: item.batch ? item.batch.expiryDate.toISOString() : null,
        batchEligibility: cls ? cls.status : "MISSING",
        batchStatusLabel: cls ? cls.label : "Batch Unassigned",
        isBatchEligible,
        checked: checkedSet.has(item.id),
      };
    });

    const allChecked = mappedItems.length > 0 && mappedItems.every((i) => i.checked);
    const eligibleBoth = val.rxEligible && val.inventoryEligible;

    return {
      id: row.id,
      orderNumber: row.orderNumber,
      createdAt: row.createdAt.toISOString(),
      confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
      status: row.status,
      paymentMethod: row.paymentMethod,
      paymentStatus: row.payment?.status ?? null,
      requiresPrescription: row.requiresPrescription,
      fulfillmentBlockedReason: row.fulfillmentBlockedReason,
      customerFulfillmentInfo: addr,
      pricing: {
        subtotalPaise: row.subtotalPaise,
        deliveryFeePaise: row.deliveryFeePaise,
        totalPaise: row.totalPaise,
      },
      items: mappedItems,
      preparationChecklist: {
        checkedItemIds: checklist.checkedItemIds,
        updatedAt: checklist.updatedAt,
        updatedByName: checklist.updatedByName,
        allChecked,
      },
      linkedPrescriptions: val.linkedPrescriptions,
      validation: {
        rxEligible: val.rxEligible,
        rxReason: val.rxReason,
        inventoryEligible: val.inventoryEligible,
        inventoryReason: val.inventoryReason,
        canStartProcessing:
          eligibleBoth &&
          (row.status === OrderStatus.CONFIRMED || row.status === OrderStatus.FULFILLMENT_BLOCKED),
        canMarkPacked:
          eligibleBoth &&
          allChecked &&
          (row.status === OrderStatus.PROCESSING || row.status === OrderStatus.PACKING),
        canMarkReadyForDispatch: eligibleBoth && row.status === OrderStatus.PACKED,
        canBlockFulfillment:
          row.status === OrderStatus.CONFIRMED ||
          row.status === OrderStatus.PROCESSING ||
          row.status === OrderStatus.PACKING ||
          row.status === OrderStatus.PACKED,
        canCancelInvalidRx:
          row.requiresPrescription &&
          !val.rxEligible &&
          (row.status === OrderStatus.CONFIRMED ||
            row.status === OrderStatus.PROCESSING ||
            row.status === OrderStatus.PACKING ||
            row.status === OrderStatus.PACKED ||
            row.status === OrderStatus.FULFILLMENT_BLOCKED),
      },
      timeline: row.statusHistory.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        actorRole: h.actorRole,
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      })),
    };
  },

  async updateOrderPreparationChecklist(
    actor: AuthenticatedActor,
    orderId: string,
    checkedItemIds: string[],
    meta?: RequestAuditMeta
  ): Promise<PharmacistOrderDetail> {
    assertPharmacistOrAdmin(actor);
    const now = new Date();

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { select: { id: true } } },
    });
    if (!order) {
      throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
    }

    const editableStatuses: OrderStatus[] = [
      OrderStatus.CONFIRMED,
      OrderStatus.PROCESSING,
      OrderStatus.PACKING,
      OrderStatus.PACKED,
    ];
    if (!editableStatuses.includes(order.status)) {
      throw new DomainError(
        "CHECKLIST_LOCKED",
        `Checklist cannot be updated when order is ${order.status}.`,
        409
      );
    }

    const validItemIds = new Set(order.items.map((i) => i.id));
    const filteredIds = Array.from(new Set(checkedItemIds)).filter((id) => validItemIds.has(id));

    await prisma.order.update({
      where: { id: order.id },
      data: {
        preparationChecklist: {
          checkedItemIds: filteredIds,
          updatedAt: now.toISOString(),
          updatedByName: actor.name,
        },
      },
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "ORDER_PREPARATION_CHECKLIST_UPDATED",
      entityType: "Order",
      entityId: order.id,
      metadata: {
        orderNumber: order.orderNumber,
        checkedCount: filteredIds.length,
        totalItems: order.items.length,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return this.getFulfillmentOrderDetail(actor, orderId);
  },

  async performFulfillmentAction(
    actor: AuthenticatedActor,
    orderId: string,
    input: {
      action:
        | "START_PROCESSING"
        | "MARK_PACKED"
        | "MARK_READY_FOR_DISPATCH"
        | "BLOCK_FULFILLMENT"
        | "CANCEL_INVALID_RX";
      note?: string;
    },
    meta?: RequestAuditMeta
  ): Promise<PharmacistOrderDetail> {
    assertPharmacistOrAdmin(actor);
    const detailBefore = await this.getFulfillmentOrderDetail(actor, orderId);

    const actionTargetMap: Record<typeof input.action, OrderStatus> = {
      START_PROCESSING: OrderStatus.PROCESSING,
      MARK_PACKED: OrderStatus.PACKED,
      MARK_READY_FOR_DISPATCH: OrderStatus.READY_FOR_DISPATCH,
      BLOCK_FULFILLMENT: OrderStatus.FULFILLMENT_BLOCKED,
      CANCEL_INVALID_RX: OrderStatus.CANCELLED_RX_REJECTED,
    };

    if (input.action === "MARK_PACKED" && !detailBefore.preparationChecklist.allChecked) {
      throw new DomainError(
        "CHECKLIST_INCOMPLETE",
        "Complete the medicine preparation verification checklist before marking the order as Packed.",
        409
      );
    }

    if (
      (input.action === "START_PROCESSING" ||
        input.action === "MARK_PACKED" ||
        input.action === "MARK_READY_FOR_DISPATCH") &&
      (!detailBefore.validation.rxEligible || !detailBefore.validation.inventoryEligible)
    ) {
      throw new DomainError(
        !detailBefore.validation.rxEligible
          ? "RX_INVALIDATED_AT_FULFILLMENT"
          : "BATCH_UNSUITABLE_FOR_FULFILLMENT",
        !detailBefore.validation.rxEligible
          ? detailBefore.validation.rxReason
          : detailBefore.validation.inventoryReason,
        409
      );
    }

    const toStatus = actionTargetMap[input.action];
    await orderServerService.transitionOrderStatus(
      actor,
      orderId,
      { toStatus, note: input.note },
      meta
    );

    if (input.action === "BLOCK_FULFILLMENT") {
      await syncOperationalNotificationsTx(new Date());
    }

    return this.getFulfillmentOrderDetail(actor, orderId);
  },

  async queryInventory(
    actor: AuthenticatedActor,
    params: {
      search?: string;
      categoryId?: string;
      stock?: "ALL" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
      expiry?:
        "ALL" | "EXPIRED" | "WITHIN_30D" | "WITHIN_60D" | "WITHIN_90D" | "QUARANTINED_RECALLED";
      page?: number;
      pageSize?: number;
    } = {}
  ): Promise<PaginatedPharmacistInventory> {
    assertPharmacistOrAdmin(actor);
    const now = new Date();
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(30, Math.max(1, params.pageSize ?? 12));

    const where: Prisma.MedicineWhereInput = { isActive: true };
    if (params.categoryId && params.categoryId !== "ALL") {
      where.categoryId = params.categoryId;
    }
    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { genericName: { contains: q, mode: "insensitive" } },
        { batches: { some: { batchNumber: { contains: q, mode: "insensitive" } } } },
      ];
    }

    const [categories, medicines] = await Promise.all([
      prisma.category.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true },
      }),
      prisma.medicine.findMany({
        where,
        orderBy: { name: "asc" },
        include: {
          category: { select: { id: true, name: true } },
          batches: {
            orderBy: [{ expiryDate: "asc" }, { batchNumber: "asc" }],
          },
        },
      }),
    ]);

    const mappedAll: PharmacistInventoryItem[] = medicines.map((med) => {
      const stock = computePharmacistMedicineStock(med.batches, now, PHARMACY_LOW_STOCK_THRESHOLD);
      const classifiedBatches = med.batches.map((b) => {
        const cls = classifyInventoryBatch(b, now);
        return {
          id: b.id,
          batchNumber: b.batchNumber,
          quantityAvailable: b.quantityAvailable,
          quantityReserved: b.quantityReserved,
          netAvailableUnits: cls.netAvailableUnits,
          expiryDate: b.expiryDate.toISOString(),
          daysUntilExpiry: cls.daysUntilExpiry,
          isActive: b.isActive,
          isQuarantined: b.isQuarantined,
          isRecalled: b.isRecalled,
          classification: cls.status,
          classificationLabel: cls.label,
          isSellable: cls.isSellable,
        };
      });

      const earliestSellable = classifiedBatches.find((b) => b.isSellable);
      let worstEligibility: PharmacistInventoryItem["worstEligibilityStatus"] = "ELIGIBLE";
      if (classifiedBatches.some((b) => b.classification === "RECALLED")) {
        worstEligibility = "RECALLED";
      } else if (classifiedBatches.some((b) => b.classification === "QUARANTINED")) {
        worstEligibility = "QUARANTINED";
      } else if (classifiedBatches.some((b) => b.classification === "EXPIRED")) {
        worstEligibility = "EXPIRED";
      } else if (classifiedBatches.some((b) => b.classification === "NEAR_EXPIRY_30")) {
        worstEligibility = "NEAR_EXPIRY_30";
      } else if (classifiedBatches.some((b) => b.classification === "NEAR_EXPIRY_60")) {
        worstEligibility = "NEAR_EXPIRY_60";
      } else if (classifiedBatches.some((b) => b.classification === "NEAR_EXPIRY_90")) {
        worstEligibility = "NEAR_EXPIRY_90";
      } else if (stock.isOutOfStock) {
        worstEligibility = "DEPLETED";
      }

      return {
        medicineId: med.id,
        slug: med.slug,
        name: med.name,
        genericName: med.genericName,
        manufacturer: med.manufacturer,
        categoryId: med.category.id,
        categoryName: med.category.name,
        imageUrl: med.imageUrl,
        packSize: med.packSize,
        strength: med.strength,
        requiresPrescription: med.requiresPrescription,
        pricePaise: med.pricePaise,
        onHandTotal: stock.onHandTotal,
        reservedTotal: stock.reservedTotal,
        availableUnits: stock.availableUnits,
        isOutOfStock: stock.isOutOfStock,
        isLowStock: stock.isLowStock,
        nearestExpiryDate: earliestSellable?.expiryDate ?? null,
        nearestExpiryLabel: stock.nearestExpiryLabel,
        worstEligibilityStatus: worstEligibility,
        batchCount: classifiedBatches.length,
        batches: classifiedBatches,
      };
    });

    const filtered = mappedAll.filter((item) => {
      if (params.stock === "IN_STOCK" && item.isOutOfStock) return false;
      if (params.stock === "LOW_STOCK" && !item.isLowStock) return false;
      if (params.stock === "OUT_OF_STOCK" && !item.isOutOfStock) return false;

      if (params.expiry === "EXPIRED") {
        if (!item.batches.some((b) => b.classification === "EXPIRED")) return false;
      } else if (params.expiry === "WITHIN_30D") {
        if (!item.batches.some((b) => b.classification === "NEAR_EXPIRY_30")) return false;
      } else if (params.expiry === "WITHIN_60D") {
        if (
          !item.batches.some(
            (b) => b.classification === "NEAR_EXPIRY_30" || b.classification === "NEAR_EXPIRY_60"
          )
        ) {
          return false;
        }
      } else if (params.expiry === "WITHIN_90D") {
        if (
          !item.batches.some(
            (b) =>
              b.classification === "NEAR_EXPIRY_30" ||
              b.classification === "NEAR_EXPIRY_60" ||
              b.classification === "NEAR_EXPIRY_90"
          )
        ) {
          return false;
        }
      } else if (params.expiry === "QUARANTINED_RECALLED") {
        if (
          !item.batches.some(
            (b) => b.classification === "QUARANTINED" || b.classification === "RECALLED"
          )
        ) {
          return false;
        }
      }
      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize);

    return {
      items: slice,
      total,
      page,
      pageSize,
      totalPages,
      categories,
      lowStockThreshold: PHARMACY_LOW_STOCK_THRESHOLD,
    };
  },

  async getMedicineBatchDetail(
    actor: AuthenticatedActor,
    slugOrId: string
  ): Promise<PharmacistMedicineBatchDetail> {
    assertPharmacistOrAdmin(actor);
    const now = new Date();

    const med = await prisma.medicine.findFirst({
      where: { OR: [{ slug: slugOrId }, { id: slugOrId }] },
      include: {
        category: { select: { name: true } },
        batches: {
          orderBy: [{ expiryDate: "asc" }, { batchNumber: "asc" }],
          include: {
            stockReservationItems: {
              where: {
                reservation: {
                  status: ReservationStatus.ACTIVE,
                  expiresAt: { gt: now },
                },
              },
              include: {
                reservation: {
                  include: {
                    checkoutSession: { select: { checkoutNumber: true } },
                  },
                },
              },
            },
            orderItems: {
              where: {
                order: {
                  status: {
                    in: [
                      OrderStatus.CONFIRMED,
                      OrderStatus.PROCESSING,
                      OrderStatus.PACKING,
                      OrderStatus.PACKED,
                      OrderStatus.READY_FOR_DISPATCH,
                      OrderStatus.FULFILLMENT_BLOCKED,
                    ],
                  },
                },
              },
              include: {
                order: {
                  select: { id: true, orderNumber: true, status: true },
                },
              },
            },
          },
        },
      },
    });

    if (!med) {
      throw new DomainError("MEDICINE_NOT_FOUND", "Medicine record not found.", 404);
    }

    const stock = computePharmacistMedicineStock(med.batches, now, PHARMACY_LOW_STOCK_THRESHOLD);

    const batchIds = med.batches.map((b) => b.id);
    const auditRows = await prisma.auditLog.findMany({
      where: {
        OR: [
          { entityType: "Medicine", entityId: med.id },
          ...(batchIds.length > 0
            ? [{ entityType: "InventoryBatch", entityId: { in: batchIds } }]
            : []),
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: {
        id: true,
        action: true,
        actorRole: true,
        entityType: true,
        metadata: true,
        createdAt: true,
      },
    });

    let fefoCounter = 0;

    return {
      medicine: {
        id: med.id,
        slug: med.slug,
        name: med.name,
        genericName: med.genericName,
        manufacturer: med.manufacturer,
        categoryName: med.category.name,
        form: med.form,
        strength: med.strength,
        packSize: med.packSize,
        pricePaise: med.pricePaise,
        requiresPrescription: med.requiresPrescription,
        imageUrl: med.imageUrl,
        storageInstructions: med.storageInstructions,
        isActive: med.isActive,
      },
      stockSummary: {
        onHandTotal: stock.onHandTotal,
        reservedTotal: stock.reservedTotal,
        availableUnits: stock.availableUnits,
        isLowStock: stock.isLowStock,
        isOutOfStock: stock.isOutOfStock,
        nearestExpiryLabel: stock.nearestExpiryLabel,
        lowStockThreshold: PHARMACY_LOW_STOCK_THRESHOLD,
      },
      batches: med.batches.map((b) => {
        const cls = classifyInventoryBatch(b, now);
        const priority = cls.isSellable ? ++fefoCounter : null;
        return {
          id: b.id,
          batchNumber: b.batchNumber,
          fefoPriority: priority,
          quantityAvailable: b.quantityAvailable,
          quantityReserved: b.quantityReserved,
          netAvailableUnits: cls.netAvailableUnits,
          expiryDate: b.expiryDate.toISOString(),
          daysUntilExpiry: cls.daysUntilExpiry,
          receivedAt: b.receivedAt.toISOString(),
          isActive: b.isActive,
          isQuarantined: b.isQuarantined,
          isRecalled: b.isRecalled,
          classification: cls.status,
          classificationLabel: cls.label,
          isSellable: cls.isSellable,
          activeReservations: b.stockReservationItems.map((ri) => ({
            reservationId: ri.reservationId,
            checkoutNumber: ri.reservation.checkoutSession.checkoutNumber,
            quantity: ri.quantity,
            expiresAt: ri.reservation.expiresAt.toISOString(),
          })),
          committedOrders: b.orderItems.map((oi) => ({
            orderId: oi.order.id,
            orderNumber: oi.order.orderNumber,
            status: oi.order.status,
            quantity: oi.quantity,
          })),
        };
      }),
      auditHistory: auditRows.map((a) => ({
        id: a.id,
        action: a.action,
        actorRole: a.actorRole,
        createdAt: a.createdAt.toISOString(),
        summary: summarizeAuditAction(a.action, a.entityType, a.metadata),
      })),
    };
  },

  async listOperationalAlerts(
    actor: AuthenticatedActor,
    filters: { severity?: "ALL" | "CRITICAL" | "HIGH" | "MEDIUM"; type?: string } = {}
  ): Promise<PharmacistAlertsResponse> {
    assertPharmacistOrAdmin(actor);
    const now = new Date();
    const alerts: OperationalAlertItem[] = [];

    const [medicines, batches, activeRxOrders] = await Promise.all([
      prisma.medicine.findMany({
        where: { isActive: true },
        select: {
          id: true,
          slug: true,
          name: true,
          batches: {
            select: {
              quantityAvailable: true,
              quantityReserved: true,
              isActive: true,
              isQuarantined: true,
              isRecalled: true,
              expiryDate: true,
            },
          },
        },
      }),
      prisma.inventoryBatch.findMany({
        include: { medicine: { select: { slug: true, name: true } } },
        orderBy: { expiryDate: "asc" },
      }),
      prisma.order.findMany({
        where: {
          status: {
            in: [
              OrderStatus.CONFIRMED,
              OrderStatus.PROCESSING,
              OrderStatus.PACKING,
              OrderStatus.PACKED,
              OrderStatus.FULFILLMENT_BLOCKED,
            ],
          },
        },
        include: {
          items: {
            include: {
              medicine: { select: { name: true, isActive: true } },
              batch: true,
            },
          },
        },
      }),
    ]);

    for (const med of medicines) {
      const s = computePharmacistMedicineStock(med.batches, now, PHARMACY_LOW_STOCK_THRESHOLD);
      if (s.isOutOfStock) {
        alerts.push({
          id: `out-${med.id}`,
          type: "OUT_OF_STOCK",
          severity: "CRITICAL",
          title: `Out of Stock: ${med.name}`,
          detail: "0 sellable FEFO units available across active unexpired batches.",
          entityLabel: med.name,
          actionHref: `/pharmacist/inventory/${med.slug}`,
          actionLabel: "Inspect Batches",
        });
      } else if (s.isLowStock) {
        alerts.push({
          id: `low-${med.id}`,
          type: "LOW_STOCK",
          severity: "HIGH",
          title: `Low Stock: ${med.name}`,
          detail: `${s.availableUnits} sellable units left (threshold <= ${PHARMACY_LOW_STOCK_THRESHOLD}).`,
          entityLabel: med.name,
          actionHref: `/pharmacist/inventory/${med.slug}`,
          actionLabel: "View Stock",
        });
      }
    }

    for (const b of batches) {
      const cls = classifyInventoryBatch(b, now);
      if (cls.status === "RECALLED" || cls.status === "QUARANTINED") {
        alerts.push({
          id: `hold-${b.id}`,
          type: "QUARANTINED_OR_RECALLED",
          severity: "CRITICAL",
          title: `${cls.label} Batch: ${b.batchNumber}`,
          detail: `${b.medicine.name} — excluded from checkout & fulfillment (${b.quantityAvailable} on-hand units).`,
          entityLabel: b.batchNumber,
          actionHref: `/pharmacist/inventory/${b.medicine.slug}`,
          actionLabel: "View Batch",
        });
      } else if (cls.status === "EXPIRED" && b.quantityAvailable > 0) {
        alerts.push({
          id: `exp-${b.id}`,
          type: "EXPIRED_BATCH",
          severity: "CRITICAL",
          title: `Expired Stock Held: ${b.batchNumber}`,
          detail: `${b.medicine.name} expired on ${b.expiryDate.toISOString().slice(0, 10)} (${b.quantityAvailable} units non-sellable).`,
          entityLabel: b.batchNumber,
          actionHref: `/pharmacist/inventory/${b.medicine.slug}`,
          actionLabel: "Inspect Batch",
        });
      } else if (cls.status === "NEAR_EXPIRY_30") {
        alerts.push({
          id: `exp30-${b.id}`,
          type: "EXPIRY_30D",
          severity: "HIGH",
          title: `Expires in ${cls.daysUntilExpiry}d: ${b.batchNumber}`,
          detail: `${b.medicine.name} (${cls.netAvailableUnits} sellable units) expires within 30 days.`,
          entityLabel: b.batchNumber,
          actionHref: `/pharmacist/inventory/${b.medicine.slug}`,
          actionLabel: "Prioritize FEFO",
        });
      } else if (cls.status === "NEAR_EXPIRY_60") {
        alerts.push({
          id: `exp60-${b.id}`,
          type: "EXPIRY_60D",
          severity: "MEDIUM",
          title: `Expires in ${cls.daysUntilExpiry}d: ${b.batchNumber}`,
          detail: `${b.medicine.name} (${cls.netAvailableUnits} sellable units) expires within 60 days.`,
          entityLabel: b.batchNumber,
          actionHref: `/pharmacist/inventory/${b.medicine.slug}`,
          actionLabel: "Inspect Batch",
        });
      } else if (cls.status === "NEAR_EXPIRY_90") {
        alerts.push({
          id: `exp90-${b.id}`,
          type: "EXPIRY_90D",
          severity: "MEDIUM",
          title: `Expires in ${cls.daysUntilExpiry}d: ${b.batchNumber}`,
          detail: `${b.medicine.name} (${cls.netAvailableUnits} sellable units) expires within 90 days.`,
          entityLabel: b.batchNumber,
          actionHref: `/pharmacist/inventory/${b.medicine.slug}`,
          actionLabel: "Inspect Batch",
        });
      }
    }

    for (const ord of activeRxOrders) {
      const val = await computeOrderValidationState(ord, now);
      if (
        ord.status === OrderStatus.FULFILLMENT_BLOCKED ||
        !val.rxEligible ||
        !val.inventoryEligible
      ) {
        alerts.push({
          id: `ord-exc-${ord.id}`,
          type: "FULFILLMENT_EXCEPTION",
          severity: "CRITICAL",
          title: `Fulfillment Exception: ${ord.orderNumber}`,
          detail: !val.rxEligible
            ? val.rxReason
            : !val.inventoryEligible
              ? val.inventoryReason
              : (ord.fulfillmentBlockedReason ?? "Order placed on fulfillment hold."),
          entityLabel: ord.orderNumber,
          actionHref: `/pharmacist/orders/${ord.id}`,
          actionLabel: "Resolve Order",
        });
      }
    }

    const severityRank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 } as const;
    alerts.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

    const critical = alerts.filter((a) => a.severity === "CRITICAL").length;
    const high = alerts.filter((a) => a.severity === "HIGH").length;
    const medium = alerts.filter((a) => a.severity === "MEDIUM").length;

    const filtered = alerts.filter((a) => {
      if (filters.severity && filters.severity !== "ALL" && a.severity !== filters.severity) {
        return false;
      }
      if (filters.type && filters.type !== "ALL" && a.type !== filters.type) {
        return false;
      }
      return true;
    });

    return {
      alerts: filtered,
      counts: { critical, high, medium, total: alerts.length },
      thresholds: {
        lowStockUnits: PHARMACY_LOW_STOCK_THRESHOLD,
        expiryWindowsDays: PHARMACY_EXPIRY_WINDOWS_DAYS,
      },
    };
  },

  async syncAndListNotifications(
    actor: AuthenticatedActor,
    unreadOnly = false
  ): Promise<PharmacistNotificationsResponse> {
    assertPharmacistOrAdmin(actor);
    const now = new Date();
    await syncOperationalNotificationsTx(now);

    const rows = await prisma.staffNotification.findMany({
      where: { audienceRole: UserRole.PHARMACIST },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: {
        reads: {
          where: { userId: actor.userId },
          select: { readAt: true },
        },
      },
    });

    const mapped: PharmacistNotificationItem[] = rows.map((row) => {
      const readRecord = row.reads[0] ?? null;
      return {
        id: row.id,
        eventKey: row.eventKey,
        type: row.type,
        severity:
          row.severity === "CRITICAL"
            ? "CRITICAL"
            : row.severity === "WARNING"
              ? "WARNING"
              : "INFO",
        title: row.title,
        message: row.message,
        href: row.href,
        isRead: Boolean(readRecord),
        readAt: readRecord ? readRecord.readAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      };
    });

    const unreadCount = mapped.filter((n) => !n.isRead).length;
    return {
      notifications: unreadOnly ? mapped.filter((n) => !n.isRead) : mapped,
      unreadCount,
    };
  },

  async markNotificationRead(
    actor: AuthenticatedActor,
    notificationId: string
  ): Promise<{ unreadCount: number }> {
    assertPharmacistOrAdmin(actor);
    const now = new Date();

    if (notificationId === "ALL") {
      const allIds = await prisma.staffNotification.findMany({
        where: { audienceRole: UserRole.PHARMACIST },
        select: { id: true },
      });
      if (allIds.length > 0) {
        await prisma.staffNotificationRead.createMany({
          data: allIds.map((n) => ({
            notificationId: n.id,
            userId: actor.userId,
            readAt: now,
          })),
          skipDuplicates: true,
        });
      }
      return { unreadCount: 0 };
    }

    const exists = await prisma.staffNotification.findUnique({
      where: { id: notificationId },
      select: { id: true },
    });
    if (!exists) {
      throw new DomainError("NOTIFICATION_NOT_FOUND", "Notification not found.", 404);
    }

    await prisma.staffNotificationRead.upsert({
      where: {
        notificationId_userId: {
          notificationId,
          userId: actor.userId,
        },
      },
      update: {},
      create: {
        notificationId,
        userId: actor.userId,
        readAt: now,
      },
    });

    const res = await this.syncAndListNotifications(actor, false);
    return { unreadCount: res.unreadCount };
  },

  async getPharmacistActivityHistory(actor: AuthenticatedActor) {
    assertPharmacistOrAdmin(actor);
    const rows = await prisma.auditLog.findMany({
      where: { actorId: actor.userId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        metadata: true,
        createdAt: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      summary: summarizeAuditAction(r.action, r.entityType, r.metadata),
      createdAt: r.createdAt.toISOString(),
    }));
  },
};
