import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import {
  CodSettlementStatus,
  DeliveryPartnerAvailability,
  DeliveryStatus,
  InventoryMovementType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PrescriptionStatus,
  Prisma,
  UserRole,
} from "@prisma/client";
import { recordAuditLog } from "@/lib/audit";
import {
  clearSyncTask,
  getDeliveryAlertsSyncKey,
  invalidateCacheTags,
  runDebouncedSingleFlight,
} from "@/lib/cache";
import { prisma } from "@/lib/db";
import {
  assertValidBatchAdjustment,
  buildSafeCsv,
  redactAuditMetadata,
  type StockAdjustmentMode,
} from "@/lib/domain/admin-ops";
import { DomainError } from "@/lib/domain/errors";
import {
  classifyInventoryBatch,
  computePharmacistMedicineStock,
  PHARMACY_LOW_STOCK_THRESHOLD,
} from "@/lib/domain/pharmacy-ops";
import { AuthorizationError, type AuthenticatedActor } from "@/lib/rbac";
import type { RequestAuditMeta } from "@/services/checkout.server";
import { deliveryServerService } from "@/services/delivery.server";
import { orderServerService } from "@/services/order.server";
import type {
  AdminAnalyticsReport,
  AdminAuditLogRow,
  AdminCategoryRow,
  AdminCodPaymentRow,
  AdminCustomerDetail,
  AdminCustomerRow,
  AdminDeliveryPartnerWorkload,
  AdminDeliveryQueueRow,
  AdminInventoryBatchRow,
  AdminInventoryMovementRow,
  AdminMedicineRow,
  AdminOrderRow,
  AdminOverviewStats,
  AdminPrescriptionOversight,
  AdminStaffRow,
  PlatformSettingsDto,
} from "@/types/admin";
import type { PharmacistNotificationsResponse } from "@/types/pharmacist";

function assertAdmin(actor: AuthenticatedActor): void {
  if (actor.role !== UserRole.ADMIN) {
    throw new AuthorizationError(
      "FORBIDDEN",
      "Only authorized administrator accounts can access platform administration.",
      403
    );
  }
}

function formatUtcDayLabel(date: Date): string {
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" });
}

function formatUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseAddressCityState(val: Prisma.JsonValue): { city: string; state: string } {
  const obj =
    typeof val === "object" && val !== null && !Array.isArray(val)
      ? (val as Record<string, unknown>)
      : {};
  return {
    city: typeof obj.city === "string" ? obj.city : "",
    state: typeof obj.state === "string" ? obj.state : "",
  };
}

async function getThresholds() {
  const settings = await prisma.platformSettings.findUnique({
    where: { id: "default" },
  });
  return {
    lowStock: settings?.lowStockThreshold ?? PHARMACY_LOW_STOCK_THRESHOLD,
    nearPrimary: settings?.nearExpiryDaysPrimary ?? 30,
    nearTertiary: settings?.nearExpiryDaysTertiary ?? 90,
  };
}

async function syncAdminNotificationsTx(now: Date): Promise<void> {
  await runDebouncedSingleFlight("sync:admin-alerts", 20_000, async () => {
    const thresholds = await getThresholds();
    const inTertiary = new Date(now.getTime() + thresholds.nearTertiary * 86_400_000);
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

    const [
      medicines,
      nearBatches,
      readyOrders,
      pendingRxCount,
      failedDeliveries,
      pendingSettlements,
    ] = await Promise.all([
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
          expiryDate: { gt: now, lte: inTertiary },
          quantityAvailable: { gt: 0 },
        },
        include: { medicine: { select: { name: true } } },
        take: 15,
      }),
      prisma.order.findMany({
        where: { status: OrderStatus.READY_FOR_DISPATCH },
        select: { id: true, orderNumber: true },
        take: 15,
      }),
      prisma.prescription.count({
        where: { status: PrescriptionStatus.PENDING_REVIEW },
      }),
      prisma.order.findMany({
        where: { status: { in: [OrderStatus.DELIVERY_FAILED, OrderStatus.RETURNED] } },
        select: { id: true, orderNumber: true, status: true },
        take: 15,
      }),
      prisma.payment.findMany({
        where: {
          method: PaymentMethod.CASH_ON_DELIVERY,
          status: PaymentStatus.COLLECTED,
          codSettlement: null,
        },
        include: { order: { select: { id: true, orderNumber: true } } },
        take: 15,
      }),
    ]);

    for (const med of medicines) {
      const s = computePharmacistMedicineStock(med.batches, now, thresholds.lowStock);
      if (s.isOutOfStock || s.isLowStock) {
        candidates.push({
          eventKey: `adm_stock:${med.id}:${s.isOutOfStock ? "out" : "low"}`,
          type: s.isOutOfStock ? "OUT_OF_STOCK" : "LOW_STOCK",
          severity: s.isOutOfStock ? "CRITICAL" : "WARNING",
          title: s.isOutOfStock ? `Out of stock: ${med.name}` : `Low stock: ${med.name}`,
          message: `${s.availableUnits} sellable FEFO units remaining (threshold <= ${thresholds.lowStock}).`,
          entityType: "Medicine",
          entityId: med.id,
          href: "/admin/inventory",
        });
      }
    }

    for (const b of nearBatches) {
      const days = Math.ceil((b.expiryDate.getTime() - now.getTime()) / 86_400_000);
      candidates.push({
        eventKey: `adm_expiry:${b.id}`,
        type: "NEAR_EXPIRY_BATCH",
        severity: days <= thresholds.nearPrimary ? "WARNING" : "INFO",
        title: `Near-expiry batch ${b.batchNumber}`,
        message: `${b.medicine.name} expires in ${days} day(s).`,
        entityType: "InventoryBatch",
        entityId: b.id,
        href: "/admin/inventory",
      });
    }

    for (const ord of readyOrders) {
      candidates.push({
        eventKey: `adm_dispatch_ready:${ord.id}`,
        type: "READY_FOR_DISPATCH",
        severity: "INFO",
        title: `Order ${ord.orderNumber} ready for partner assignment`,
        message: "Assign an active delivery partner from the Dispatch Board.",
        entityType: "Order",
        entityId: ord.id,
        href: "/admin/deliveries",
      });
    }

    if (pendingRxCount > 0) {
      candidates.push({
        eventKey: `adm_rx_backlog:${formatUtcDateKey(now)}:${pendingRxCount}`,
        type: "RX_BACKLOG",
        severity: pendingRxCount >= 5 ? "WARNING" : "INFO",
        title: `${pendingRxCount} prescription(s) awaiting pharmacist review`,
        message: "Monitor clinical turnaround queue metrics on Prescription Oversight.",
        entityType: "Prescription",
        entityId: "queue",
        href: "/admin/prescriptions",
      });
    }

    for (const ord of failedDeliveries) {
      candidates.push({
        eventKey: `adm_deliv_exc:${ord.id}:${ord.status}`,
        type: "DELIVERY_EXCEPTION",
        severity: "CRITICAL",
        title: `Delivery exception on ${ord.orderNumber}`,
        message: `Status is ${ord.status.replace(/_/g, " ")}; requires return inspection or handling.`,
        entityType: "Order",
        entityId: ord.id,
        href: `/admin/orders`,
      });
    }

    for (const pay of pendingSettlements) {
      candidates.push({
        eventKey: `adm_cod_settle:${pay.id}`,
        type: "PENDING_COD_SETTLEMENT",
        severity: "WARNING",
        title: `Pending COD settlement (${pay.order.orderNumber})`,
        message: "Collected COD cash awaits administrator verification and settlement.",
        entityType: "Payment",
        entityId: pay.id,
        href: "/admin/payments",
      });
    }

    if (candidates.length > 0) {
      await prisma.staffNotification.createMany({
        data: candidates.map((c) => ({ ...c, audienceRole: UserRole.ADMIN })),
        skipDuplicates: true,
      });
    }
  });
}

export const adminServerService = {
  async getOverviewStats(actor: AuthenticatedActor, days = 30): Promise<AdminOverviewStats> {
    assertAdmin(actor);
    const now = new Date();
    const safeDays = Math.min(365, Math.max(1, Math.floor(days)));
    const sinceDate = new Date(now.getTime() - safeDays * 86_400_000);
    const chartStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 6)
    );
    const thresholds = await getThresholds();
    const inNearWindow = new Date(now.getTime() + thresholds.nearTertiary * 86_400_000);

    await syncAdminNotificationsTx(now);

    const [
      totalCustomers,
      activeCustomers,
      activePharmacists,
      activeDeliveryPartners,
      activeCategories,
      medicines,
      batches,
      ordersInWindow,
      rxGroups,
      reviewedRxRows,
      paymentsAll,
      settlementsAll,
      orderItemsInWindow,
      totalNotifs,
      readNotifs,
    ] = await Promise.all([
      prisma.user.count({ where: { role: UserRole.CUSTOMER } }),
      prisma.user.count({ where: { role: UserRole.CUSTOMER, isActive: true } }),
      prisma.user.count({ where: { role: UserRole.PHARMACIST, isActive: true } }),
      prisma.user.count({ where: { role: UserRole.DELIVERY_PARTNER, isActive: true } }),
      prisma.category.count({ where: { isActive: true } }),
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
          isActive: true,
          isQuarantined: true,
          isRecalled: true,
          expiryDate: true,
          quantityAvailable: true,
        },
      }),
      prisma.order.findMany({
        where: { createdAt: { gte: sinceDate } },
        select: {
          id: true,
          status: true,
          totalPaise: true,
          createdAt: true,
        },
      }),
      prisma.prescription.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.prescription.findMany({
        where: { reviewedAt: { not: null } },
        select: { createdAt: true, reviewedAt: true },
        take: 200,
      }),
      prisma.payment.findMany({
        where: { order: { createdAt: { gte: sinceDate } } },
        include: {
          order: { select: { status: true } },
        },
      }),
      prisma.codSettlement.findMany({
        where: {
          settledAt: { gte: sinceDate },
          status: { in: [CodSettlementStatus.SETTLED, CodSettlementStatus.DISCREPANCY_RESOLVED] },
        },
        select: { settledAmountPaise: true },
      }),
      prisma.orderItem.findMany({
        where: {
          order: {
            createdAt: { gte: sinceDate },
            status: {
              notIn: [
                OrderStatus.CANCELLED,
                OrderStatus.CANCELLED_RX_REJECTED,
                OrderStatus.EXPIRED,
              ],
            },
          },
        },
        select: {
          medicineId: true,
          quantity: true,
          lineTotalPaise: true,
          medicine: {
            select: {
              name: true,
              category: { select: { name: true } },
            },
          },
        },
      }),
      prisma.staffNotification.count({ where: { audienceRole: UserRole.ADMIN } }),
      prisma.staffNotificationRead.count({
        where: {
          userId: actor.userId,
          notification: { audienceRole: UserRole.ADMIN },
        },
      }),
    ]);

    let lowStockMedicines = 0;
    let outOfStockMedicines = 0;
    for (const med of medicines) {
      const s = computePharmacistMedicineStock(med.batches, now, thresholds.lowStock);
      if (s.isOutOfStock) outOfStockMedicines += 1;
      else if (s.isLowStock) lowStockMedicines += 1;
    }

    let nearExpiryBatches = 0;
    let expiredOrBlockedBatches = 0;
    for (const b of batches) {
      if (b.isQuarantined || b.isRecalled || !b.isActive || b.expiryDate <= now) {
        expiredOrBlockedBatches += 1;
      } else if (b.expiryDate <= inNearWindow && b.quantityAvailable > 0) {
        nearExpiryBatches += 1;
      }
    }

    let awaitingPrep = 0;
    let readyForDispatch = 0;
    let outForDelivery = 0;
    let delivered = 0;
    let cancelled = 0;
    let blocked = 0;
    let grossOrderValuePaise = 0;

    for (const o of ordersInWindow) {
      if (
        o.status === OrderStatus.CONFIRMED ||
        o.status === OrderStatus.PROCESSING ||
        o.status === OrderStatus.PACKING ||
        o.status === OrderStatus.PACKED
      ) {
        awaitingPrep += 1;
      } else if (
        o.status === OrderStatus.READY_FOR_DISPATCH ||
        o.status === OrderStatus.ASSIGNED_FOR_DELIVERY
      ) {
        readyForDispatch += 1;
      } else if (o.status === OrderStatus.OUT_FOR_DELIVERY) {
        outForDelivery += 1;
      } else if (o.status === OrderStatus.DELIVERED) {
        delivered += 1;
      } else if (
        o.status === OrderStatus.CANCELLED ||
        o.status === OrderStatus.CANCELLED_RX_REJECTED
      ) {
        cancelled += 1;
      } else if (
        o.status === OrderStatus.FULFILLMENT_BLOCKED ||
        o.status === OrderStatus.DELIVERY_FAILED ||
        o.status === OrderStatus.RETURNED
      ) {
        blocked += 1;
      }

      if (
        o.status !== OrderStatus.CANCELLED &&
        o.status !== OrderStatus.CANCELLED_RX_REJECTED &&
        o.status !== OrderStatus.EXPIRED
      ) {
        grossOrderValuePaise += o.totalPaise;
      }
    }

    // Strict financial metric separation: unpaid PENDING COD NEVER counts as collected revenue
    let codOutstandingPaise = 0;
    let codCollectedPaise = 0;
    let discrepancyCount = 0;
    for (const p of paymentsAll) {
      const inactiveOrder =
        p.order.status === OrderStatus.CANCELLED ||
        p.order.status === OrderStatus.CANCELLED_RX_REJECTED ||
        p.order.status === OrderStatus.EXPIRED ||
        p.order.status === OrderStatus.RETURNED;
      if (p.status === PaymentStatus.PENDING && !inactiveOrder) {
        codOutstandingPaise += p.amountPaise;
      } else if (p.status === PaymentStatus.COLLECTED) {
        codCollectedPaise += p.collectedAmountPaise ?? p.amountPaise;
      } else if (p.status === PaymentStatus.RECONCILIATION_REQUIRED) {
        discrepancyCount += 1;
      }
    }

    const codReconciledPaise = settlementsAll.reduce((sum, s) => sum + s.settledAmountPaise, 0);

    // Order trends & collected cash over last 7 UTC days
    const buckets = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(chartStart.getTime() + i * 86_400_000);
      return {
        key: formatUtcDateKey(d),
        dayLabel: formatUtcDayLabel(d),
        orderCount: 0,
        collectedRevenuePaise: 0,
      };
    });
    const bucketMap = new Map(buckets.map((b) => [b.key, b]));
    for (const o of ordersInWindow) {
      const b = bucketMap.get(formatUtcDateKey(o.createdAt));
      if (b) b.orderCount += 1;
    }
    for (const p of paymentsAll) {
      if (p.status === PaymentStatus.COLLECTED && p.collectedAt) {
        const b = bucketMap.get(formatUtcDateKey(p.collectedAt));
        if (b) b.collectedRevenuePaise += p.collectedAmountPaise ?? p.amountPaise;
      }
    }

    // Popular products & category aggregation
    const prodAgg = new Map<
      string,
      { medicineId: string; name: string; unitsOrdered: number; grossPaise: number }
    >();
    const catAgg = new Map<
      string,
      { categoryName: string; unitsSold: number; revenuePaise: number }
    >();
    for (const item of orderItemsInWindow) {
      const existingProd = prodAgg.get(item.medicineId) ?? {
        medicineId: item.medicineId,
        name: item.medicine.name,
        unitsOrdered: 0,
        grossPaise: 0,
      };
      existingProd.unitsOrdered += item.quantity;
      existingProd.grossPaise += item.lineTotalPaise;
      prodAgg.set(item.medicineId, existingProd);

      const catName = item.medicine.category.name;
      const existingCat = catAgg.get(catName) ?? {
        categoryName: catName,
        unitsSold: 0,
        revenuePaise: 0,
      };
      existingCat.unitsSold += item.quantity;
      existingCat.revenuePaise += item.lineTotalPaise;
      catAgg.set(catName, existingCat);
    }

    const rxMap = new Map(rxGroups.map((r) => [r.status, r._count._all]));
    const turnarounds = reviewedRxRows
      .filter((r) => r.reviewedAt)
      .map((r) => Math.max(0, (r.reviewedAt!.getTime() - r.createdAt.getTime()) / 3_600_000));
    const avgTurnaroundHours =
      turnarounds.length > 0
        ? Math.round((turnarounds.reduce((s, v) => s + v, 0) / turnarounds.length) * 10) / 10
        : null;

    return {
      dateRangeDays: safeDays,
      users: {
        totalCustomers,
        activeCustomers,
        activePharmacists,
        activeDeliveryPartners,
      },
      catalogue: {
        activeMedicines: medicines.length,
        activeCategories,
        lowStockMedicines,
        outOfStockMedicines,
        nearExpiryBatches,
        expiredOrBlockedBatches,
      },
      orders: {
        totalOrders: ordersInWindow.length,
        awaitingPrep,
        readyForDispatch,
        outForDelivery,
        delivered,
        cancelled,
        blocked,
      },
      prescriptions: {
        pendingReview: rxMap.get(PrescriptionStatus.PENDING_REVIEW) ?? 0,
        underReview: rxMap.get(PrescriptionStatus.UNDER_REVIEW) ?? 0,
        approved: rxMap.get(PrescriptionStatus.APPROVED) ?? 0,
        rejected: rxMap.get(PrescriptionStatus.REJECTED) ?? 0,
        avgTurnaroundHours,
      },
      finance: {
        grossOrderValuePaise,
        codOutstandingPaise,
        codCollectedPaise,
        codReconciledPaise,
        discrepancyCount,
      },
      orderTrendsSeries: buckets.map(({ dayLabel, orderCount, collectedRevenuePaise }) => ({
        dayLabel,
        orderCount,
        collectedRevenuePaise,
      })),
      statusDistributionSeries: [
        { label: "Preparing / Packing", count: awaitingPrep, tone: "sapphire" },
        { label: "Ready for Dispatch", count: readyForDispatch, tone: "sapphire" },
        { label: "Out for Delivery", count: outForDelivery, tone: "amber" },
        { label: "Delivered", count: delivered, tone: "emerald" },
        { label: "Cancelled / Hold", count: cancelled + blocked, tone: "rose" },
      ],
      popularProducts: Array.from(prodAgg.values())
        .sort((a, b) => b.unitsOrdered - a.unitsOrdered)
        .slice(0, 6),
      categoryPerformance: Array.from(catAgg.values())
        .sort((a, b) => b.revenuePaise - a.revenuePaise)
        .slice(0, 6),
      unreadNotificationsCount: Math.max(0, totalNotifs - readNotifs),
    };
  },

  async listCustomers(
    actor: AuthenticatedActor,
    params: {
      search?: string;
      status?: "ALL" | "ACTIVE" | "SUSPENDED";
      dateFrom?: string;
      dateTo?: string;
      page?: number;
      pageSize?: number;
    } = {}
  ): Promise<{
    items: AdminCustomerRow[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    assertAdmin(actor);
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(30, Math.max(1, params.pageSize ?? 12));
    const where: Prisma.UserWhereInput = { role: UserRole.CUSTOMER };

    if (params.status === "ACTIVE") where.isActive = true;
    else if (params.status === "SUSPENDED") where.isActive = false;

    if (params.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ];
    }
    if (params.dateFrom || params.dateTo) {
      where.createdAt = {
        ...(params.dateFrom ? { gte: new Date(`${params.dateFrom}T00:00:00.000Z`) } : {}),
        ...(params.dateTo ? { lte: new Date(`${params.dateTo}T23:59:59.999Z`) } : {}),
      };
    }

    const [total, rows] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          isActive: true,
          createdAt: true,
          orders: {
            where: { status: { notIn: [OrderStatus.CANCELLED, OrderStatus.EXPIRED] } },
            select: { totalPaise: true },
          },
          _count: {
            select: { orders: true, prescriptions: true },
          },
        },
      }),
    ]);

    return {
      items: rows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        isActive: u.isActive,
        createdAt: u.createdAt.toISOString(),
        orderCount: u._count.orders,
        prescriptionCount: u._count.prescriptions,
        totalSpentPaise: u.orders.reduce((s, o) => s + o.totalPaise, 0),
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  },

  async getCustomerDetail(
    actor: AuthenticatedActor,
    customerId: string
  ): Promise<AdminCustomerDetail> {
    assertAdmin(actor);
    const row = await prisma.user.findUnique({
      where: { id: customerId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
        orders: {
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalPaise: true,
            createdAt: true,
            payment: { select: { status: true } },
          },
        },
        _count: { select: { orders: true, prescriptions: true } },
      },
    });
    if (!row || row.role !== UserRole.CUSTOMER) {
      throw new DomainError("CUSTOMER_NOT_FOUND", "Customer account not found.", 404);
    }

    const audits = await prisma.auditLog.findMany({
      where: { actorId: row.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, action: true, entityType: true, createdAt: true },
    });

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      orderCount: row._count.orders,
      prescriptionCount: row._count.prescriptions,
      totalSpentPaise: row.orders
        .filter((o) => o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.EXPIRED)
        .reduce((s, o) => s + o.totalPaise, 0),
      recentOrders: row.orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        totalPaise: o.totalPaise,
        paymentStatus: o.payment?.status ?? null,
        createdAt: o.createdAt.toISOString(),
      })),
      recentActivity: audits.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  },

  async setUserAccountStatus(
    actor: AuthenticatedActor,
    targetUserId: string,
    input: { isActive: boolean; reason: string },
    meta?: RequestAuditMeta
  ) {
    assertAdmin(actor);
    if (targetUserId === actor.userId && !input.isActive) {
      throw new DomainError(
        "CANNOT_SUSPEND_SELF",
        "Administrators cannot suspend their own active session.",
        409
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, name: true, email: true, role: true, isActive: true },
      });
      if (!target) {
        throw new DomainError("USER_NOT_FOUND", "Target account not found.", 404);
      }

      if (target.role === UserRole.ADMIN && !input.isActive && target.isActive) {
        const activeAdminsCount = await tx.user.count({
          where: { role: UserRole.ADMIN, isActive: true },
        });
        if (activeAdminsCount <= 1) {
          throw new DomainError(
            "LAST_ADMIN_PROTECTION",
            "Cannot suspend the last remaining active administrator account.",
            409
          );
        }
      }

      return tx.user.update({
        where: { id: target.id },
        data: { isActive: input.isActive },
        select: { id: true, name: true, email: true, role: true, isActive: true },
      });
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: input.isActive ? "ACCOUNT_ACTIVATED_BY_ADMIN" : "ACCOUNT_SUSPENDED_BY_ADMIN",
      entityType: "User",
      entityId: updated.id,
      metadata: {
        targetRole: updated.role,
        isActive: updated.isActive,
        reason: input.reason,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return updated;
  },

  async listStaff(actor: AuthenticatedActor): Promise<AdminStaffRow[]> {
    assertAdmin(actor);
    const rows = await prisma.user.findMany({
      where: {
        role: { in: [UserRole.PHARMACIST, UserRole.DELIVERY_PARTNER, UserRole.ADMIN] },
      },
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            deliveries: true,
            reviewedPrescriptions: true,
          },
        },
      },
    });

    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      isActive: u.isActive,
      mustChangePassword: u.mustChangePassword,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
      assignedDeliveriesCount: u._count.deliveries,
      reviewedPrescriptionsCount: u._count.reviewedPrescriptions,
    }));
  },

  async provisionStaffAccount(
    actor: AuthenticatedActor,
    input: {
      name: string;
      email: string;
      phone?: string;
      role: "PHARMACIST" | "DELIVERY_PARTNER";
      password: string;
      isActive?: boolean;
      mustChangePassword?: boolean;
    },
    meta?: RequestAuditMeta
  ): Promise<AdminStaffRow> {
    assertAdmin(actor);
    if (input.role !== UserRole.PHARMACIST && input.role !== UserRole.DELIVERY_PARTNER) {
      throw new AuthorizationError(
        "FORBIDDEN",
        "Additional administrator provisioning is restricted to controlled CLI tooling.",
        403
      );
    }

    const normalizedEmail = input.email.toLowerCase();
    const isActive = input.isActive ?? true;
    const mustChangePassword = input.mustChangePassword ?? true;

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existing) {
      throw new DomainError(
        "EMAIL_ALREADY_REGISTERED",
        "An account with this email address already exists.",
        409
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: input.name,
          email: normalizedEmail,
          phone: input.phone?.trim() || null,
          passwordHash,
          role: input.role,
          ...(input.role === UserRole.DELIVERY_PARTNER
            ? { deliveryAvailability: DeliveryPartnerAvailability.AVAILABLE }
            : {}),
          isActive,
          mustChangePassword,
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          isActive: true,
          mustChangePassword: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          actorRole: actor.role,
          action: "STAFF_ACCOUNT_PROVISIONED",
          entityType: "User",
          entityId: user.id,
          metadata: {
            assignedRole: user.role,
            email: user.email,
            isActive: user.isActive,
            mustChangePassword: user.mustChangePassword,
          },
          ipAddress: meta?.ipAddress ?? null,
          userAgent: meta?.userAgent ?? null,
        },
      });

      return user;
    });

    return {
      ...created,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
      assignedDeliveriesCount: 0,
      reviewedPrescriptionsCount: 0,
    };

    return {
      ...created,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
      assignedDeliveriesCount: 0,
      reviewedPrescriptionsCount: 0,
    };
  },

  async listAdminMedicines(
    actor: AuthenticatedActor,
    params: { search?: string; categoryId?: string; status?: "ALL" | "ACTIVE" | "INACTIVE" } = {}
  ): Promise<AdminMedicineRow[]> {
    assertAdmin(actor);
    const now = new Date();
    const where: Prisma.MedicineWhereInput = {};
    if (params.categoryId && params.categoryId !== "ALL") where.categoryId = params.categoryId;
    if (params.status === "ACTIVE") where.isActive = true;
    else if (params.status === "INACTIVE") where.isActive = false;
    if (params.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { genericName: { contains: q, mode: "insensitive" } },
        { manufacturer: { contains: q, mode: "insensitive" } },
      ];
    }

    const rows = await prisma.medicine.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
      include: {
        category: { select: { name: true } },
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
    });

    return rows.map((m) => {
      const s = computePharmacistMedicineStock(m.batches, now);
      return {
        id: m.id,
        slug: m.slug,
        name: m.name,
        genericName: m.genericName,
        manufacturer: m.manufacturer,
        categoryId: m.categoryId,
        categoryName: m.category.name,
        form: m.form,
        strength: m.strength,
        packSize: m.packSize,
        pricePaise: m.pricePaise,
        mrpPaise: m.mrpPaise,
        requiresPrescription: m.requiresPrescription,
        description: m.description,
        storageInstructions: m.storageInstructions,
        imageUrl: m.imageUrl,
        isActive: m.isActive,
        availableUnits: s.availableUnits,
        reservedUnits: s.reservedTotal,
        onHandUnits: s.onHandTotal,
        batchCount: m.batches.length,
        updatedAt: m.updatedAt.toISOString(),
      };
    });
  },

  async createMedicine(
    actor: AuthenticatedActor,
    input: {
      name: string;
      slug: string;
      genericName: string;
      manufacturer: string;
      categoryId: string;
      form: AdminMedicineRow["form"];
      strength: string;
      packSize: string;
      pricePaise: number;
      mrpPaise: number;
      requiresPrescription: boolean;
      description: string;
      storageInstructions: string;
      imageUrl: string;
      imageAltText?: string;
      isActive: boolean;
    },
    meta?: RequestAuditMeta
  ): Promise<AdminMedicineRow> {
    assertAdmin(actor);
    const cat = await prisma.category.findUnique({ where: { id: input.categoryId } });
    if (!cat) {
      throw new DomainError("CATEGORY_NOT_FOUND", "Selected category does not exist.", 404);
    }

    const slugTaken = await prisma.medicine.findUnique({ where: { slug: input.slug } });
    if (slugTaken) {
      throw new DomainError("SLUG_EXISTS", "A medicine with this slug already exists.", 409);
    }

    const created = await prisma.medicine.create({
      data: {
        categoryId: input.categoryId,
        name: input.name,
        slug: input.slug,
        genericName: input.genericName,
        manufacturer: input.manufacturer,
        form: input.form,
        strength: input.strength,
        packSize: input.packSize,
        pricePaise: input.pricePaise,
        mrpPaise: input.mrpPaise,
        requiresPrescription: input.requiresPrescription,
        description: input.description,
        dosageSummary: input.description,
        sideEffects: "Synthetic catalogue record — consult a licensed clinician.",
        storageInstructions: input.storageInstructions,
        imageUrl: input.imageUrl,
        isActive: input.isActive,
        images: {
          create: {
            url: input.imageUrl,
            altText: input.imageAltText?.trim() || `${input.name} packaging`,
            isPrimary: true,
            sortOrder: 0,
          },
        },
      },
      include: { category: { select: { name: true } } },
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "MEDICINE_CREATED",
      entityType: "Medicine",
      entityId: created.id,
      metadata: {
        slug: created.slug,
        name: created.name,
        pricePaise: created.pricePaise,
        requiresPrescription: created.requiresPrescription,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    invalidateCacheTags(["catalogue:categories"]);
    clearSyncTask("sync:admin-alerts");
    clearSyncTask("sync:pharmacist-alerts");

    return {
      id: created.id,
      slug: created.slug,
      name: created.name,
      genericName: created.genericName,
      manufacturer: created.manufacturer,
      categoryId: created.categoryId,
      categoryName: created.category.name,
      form: created.form,
      strength: created.strength,
      packSize: created.packSize,
      pricePaise: created.pricePaise,
      mrpPaise: created.mrpPaise,
      requiresPrescription: created.requiresPrescription,
      description: created.description,
      storageInstructions: created.storageInstructions,
      imageUrl: created.imageUrl,
      isActive: created.isActive,
      availableUnits: 0,
      reservedUnits: 0,
      onHandUnits: 0,
      batchCount: 0,
      updatedAt: created.updatedAt.toISOString(),
    };
  },

  async updateMedicine(
    actor: AuthenticatedActor,
    medicineId: string,
    input: {
      name?: string;
      genericName?: string;
      manufacturer?: string;
      categoryId?: string;
      form?: AdminMedicineRow["form"];
      strength?: string;
      packSize?: string;
      pricePaise?: number;
      mrpPaise?: number;
      requiresPrescription?: boolean;
      description?: string;
      storageInstructions?: string;
      imageUrl?: string;
      imageAltText?: string;
      isActive?: boolean;
      auditReason?: string;
    },
    meta?: RequestAuditMeta
  ) {
    assertAdmin(actor);

    const existing = await prisma.medicine.findUnique({ where: { id: medicineId } });
    if (!existing) {
      throw new DomainError("MEDICINE_NOT_FOUND", "Medicine record not found.", 404);
    }

    const nextPrice = input.pricePaise ?? existing.pricePaise;
    const nextMrp = input.mrpPaise ?? existing.mrpPaise;
    if (nextMrp < nextPrice) {
      throw new DomainError(
        "INVALID_MRP",
        "MRP must be greater than or equal to selling price.",
        400
      );
    }

    if (input.categoryId) {
      const cat = await prisma.category.findUnique({ where: { id: input.categoryId } });
      if (!cat) throw new DomainError("CATEGORY_NOT_FOUND", "Category not found.", 404);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const med = await tx.medicine.update({
        where: { id: medicineId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.genericName !== undefined ? { genericName: input.genericName } : {}),
          ...(input.manufacturer !== undefined ? { manufacturer: input.manufacturer } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.form !== undefined ? { form: input.form } : {}),
          ...(input.strength !== undefined ? { strength: input.strength } : {}),
          ...(input.packSize !== undefined ? { packSize: input.packSize } : {}),
          ...(input.pricePaise !== undefined ? { pricePaise: input.pricePaise } : {}),
          ...(input.mrpPaise !== undefined ? { mrpPaise: input.mrpPaise } : {}),
          ...(input.requiresPrescription !== undefined
            ? { requiresPrescription: input.requiresPrescription }
            : {}),
          ...(input.description !== undefined
            ? { description: input.description, dosageSummary: input.description }
            : {}),
          ...(input.storageInstructions !== undefined
            ? { storageInstructions: input.storageInstructions }
            : {}),
          ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
        include: { category: { select: { name: true } } },
      });

      if (input.imageUrl) {
        await tx.medicineImage.updateMany({
          where: { medicineId: med.id, isPrimary: true },
          data: { isPrimary: false },
        });
        await tx.medicineImage.create({
          data: {
            medicineId: med.id,
            url: input.imageUrl,
            altText: input.imageAltText?.trim() || `${med.name} packaging`,
            isPrimary: true,
            sortOrder: 0,
          },
        });
      }

      return med;
    });

    if (
      input.requiresPrescription !== undefined &&
      input.requiresPrescription !== existing.requiresPrescription
    ) {
      await recordAuditLog({
        actorId: actor.userId,
        actorRole: actor.role,
        action: "MEDICINE_RX_CLASSIFICATION_CHANGED",
        entityType: "Medicine",
        entityId: updated.id,
        metadata: {
          fromRequiresPrescription: existing.requiresPrescription,
          toRequiresPrescription: updated.requiresPrescription,
          reason: input.auditReason ?? "Catalogue clinical classification update",
        },
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
      });
    }

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "MEDICINE_UPDATED",
      entityType: "Medicine",
      entityId: updated.id,
      metadata: {
        previousPricePaise: existing.pricePaise,
        newPricePaise: updated.pricePaise,
        isActive: updated.isActive,
        reason: input.auditReason ?? "Catalogue record update",
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    invalidateCacheTags(["catalogue:categories"]);
    clearSyncTask("sync:admin-alerts");
    clearSyncTask("sync:pharmacist-alerts");

    return updated;
  },

  async listCategories(actor: AuthenticatedActor): Promise<AdminCategoryRow[]> {
    assertAdmin(actor);
    const rows = await prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { _count: { select: { medicines: true } } },
    });
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      iconName: c.iconName,
      sortOrder: c.sortOrder,
      isActive: c.isActive,
      medicineCount: c._count.medicines,
    }));
  },

  async createCategory(
    actor: AuthenticatedActor,
    input: {
      name: string;
      slug: string;
      description?: string | null;
      iconName?: string | null;
      sortOrder: number;
      isActive: boolean;
    },
    meta?: RequestAuditMeta
  ): Promise<AdminCategoryRow> {
    assertAdmin(actor);
    const dup = await prisma.category.findFirst({
      where: { OR: [{ slug: input.slug }, { name: input.name }] },
    });
    if (dup) {
      throw new DomainError(
        "CATEGORY_EXISTS",
        "A category with this name or slug already exists.",
        409
      );
    }

    const created = await prisma.category.create({
      data: {
        name: input.name,
        slug: input.slug,
        description: input.description ?? null,
        iconName: input.iconName ?? "activity",
        sortOrder: input.sortOrder,
        isActive: input.isActive,
      },
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "CATEGORY_CREATED",
      entityType: "Category",
      entityId: created.id,
      metadata: { slug: created.slug, name: created.name },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    invalidateCacheTags(["catalogue:categories"]);
    return { ...created, medicineCount: 0 };
  },

  async updateCategory(
    actor: AuthenticatedActor,
    categoryId: string,
    input: {
      name?: string;
      slug?: string;
      description?: string | null;
      iconName?: string | null;
      sortOrder?: number;
      isActive?: boolean;
    },
    meta?: RequestAuditMeta
  ): Promise<AdminCategoryRow> {
    assertAdmin(actor);
    const existing = await prisma.category.findUnique({ where: { id: categoryId } });
    if (!existing) {
      throw new DomainError("CATEGORY_NOT_FOUND", "Category not found.", 404);
    }

    const updated = await prisma.category.update({
      where: { id: categoryId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.iconName !== undefined ? { iconName: input.iconName } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: { _count: { select: { medicines: true } } },
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "CATEGORY_UPDATED",
      entityType: "Category",
      entityId: updated.id,
      metadata: { slug: updated.slug, isActive: updated.isActive, sortOrder: updated.sortOrder },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    invalidateCacheTags(["catalogue:categories"]);

    return {
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      description: updated.description,
      iconName: updated.iconName,
      sortOrder: updated.sortOrder,
      isActive: updated.isActive,
      medicineCount: updated._count.medicines,
    };
  },

  async listInventoryBatchesAndMovements(
    actor: AuthenticatedActor,
    params: { search?: string } = {}
  ): Promise<{
    batches: AdminInventoryBatchRow[];
    movements: AdminInventoryMovementRow[];
    medicines: Array<{ id: string; name: string; packSize: string }>;
    lowStockThreshold: number;
  }> {
    assertAdmin(actor);
    const now = new Date();
    const thresholds = await getThresholds();

    const batchWhere: Prisma.InventoryBatchWhereInput = {};
    if (params.search?.trim()) {
      const q = params.search.trim();
      batchWhere.OR = [
        { batchNumber: { contains: q, mode: "insensitive" } },
        { medicine: { name: { contains: q, mode: "insensitive" } } },
      ];
    }

    const [batchRows, movementRows, meds] = await Promise.all([
      prisma.inventoryBatch.findMany({
        where: batchWhere,
        orderBy: [{ expiryDate: "asc" }, { batchNumber: "asc" }],
        include: {
          medicine: {
            select: { id: true, slug: true, name: true, imageUrl: true, packSize: true },
          },
        },
      }),
      prisma.inventoryMovement.findMany({
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          batch: { select: { batchNumber: true } },
          medicine: { select: { name: true } },
          actor: { select: { name: true } },
        },
      }),
      prisma.medicine.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, packSize: true },
      }),
    ]);

    return {
      batches: batchRows.map((b) => {
        const cls = classifyInventoryBatch(b, now);
        return {
          id: b.id,
          medicineId: b.medicineId,
          medicineSlug: b.medicine.slug,
          medicineName: b.medicine.name,
          medicineImageUrl: b.medicine.imageUrl,
          packSize: b.medicine.packSize,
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
        };
      }),
      movements: movementRows.map((m) => ({
        id: m.id,
        batchNumber: m.batch.batchNumber,
        medicineName: m.medicine.name,
        movementType: m.movementType,
        previousQuantity: m.previousQuantity,
        quantityChange: m.quantityChange,
        resultingQuantity: m.resultingQuantity,
        reason: m.reason,
        actorRole: m.actorRole,
        actorName: m.actor?.name ?? null,
        createdAt: m.createdAt.toISOString(),
      })),
      medicines: meds,
      lowStockThreshold: thresholds.lowStock,
    };
  },

  async createBatch(
    actor: AuthenticatedActor,
    input: {
      medicineId: string;
      batchNumber: string;
      quantityAvailable: number;
      expiryDate: string;
      reason: string;
    },
    meta?: RequestAuditMeta
  ) {
    assertAdmin(actor);
    const med = await prisma.medicine.findUnique({ where: { id: input.medicineId } });
    if (!med) {
      throw new DomainError("MEDICINE_NOT_FOUND", "Medicine record not found.", 404);
    }

    const dup = await prisma.inventoryBatch.findUnique({
      where: {
        medicineId_batchNumber: {
          medicineId: input.medicineId,
          batchNumber: input.batchNumber,
        },
      },
    });
    if (dup) {
      throw new DomainError(
        "DUPLICATE_BATCH_NUMBER",
        `Batch ${input.batchNumber} already exists for ${med.name}.`,
        409
      );
    }

    const expiryDate = new Date(`${input.expiryDate}T23:59:59.000Z`);

    const batch = await prisma.$transaction(async (tx) => {
      const created = await tx.inventoryBatch.create({
        data: {
          medicineId: input.medicineId,
          batchNumber: input.batchNumber,
          quantityAvailable: input.quantityAvailable,
          quantityReserved: 0,
          expiryDate,
        },
      });

      await tx.inventoryMovement.create({
        data: {
          batchId: created.id,
          medicineId: created.medicineId,
          movementType: InventoryMovementType.STOCK_RECEIVED,
          previousQuantity: 0,
          quantityChange: input.quantityAvailable,
          resultingQuantity: input.quantityAvailable,
          reason: input.reason,
          referenceType: "InventoryBatch",
          referenceId: created.id,
          actorId: actor.userId,
          actorRole: actor.role,
        },
      });

      return created;
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "INVENTORY_BATCH_CREATED",
      entityType: "InventoryBatch",
      entityId: batch.id,
      metadata: {
        medicineId: med.id,
        batchNumber: batch.batchNumber,
        quantityAvailable: batch.quantityAvailable,
        expiryDate: input.expiryDate,
        reason: input.reason,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    clearSyncTask("sync:admin-alerts");
    clearSyncTask("sync:pharmacist-alerts");

    return batch;
  },

  async adjustBatchStock(
    actor: AuthenticatedActor,
    batchId: string,
    input: { mode: StockAdjustmentMode; quantityDelta: number; reason: string },
    meta?: RequestAuditMeta
  ) {
    assertAdmin(actor);
    const outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          medicineId: string;
          batchNumber: string;
          quantityAvailable: number;
          quantityReserved: number;
        }>
      >(
        Prisma.sql`
          SELECT id, "medicineId", "batchNumber", "quantityAvailable", "quantityReserved"
          FROM "InventoryBatch"
          WHERE id = ${batchId}
          FOR UPDATE
        `
      );
      const batch = locked[0];
      if (!batch) {
        throw new DomainError("BATCH_NOT_FOUND", "Inventory batch not found.", 404);
      }

      const { resultingAvailable } = assertValidBatchAdjustment({
        mode: input.mode,
        currentAvailable: batch.quantityAvailable,
        currentReserved: batch.quantityReserved,
        quantityDelta: input.quantityDelta,
      });

      await tx.$executeRaw(
        Prisma.sql`
          UPDATE "InventoryBatch"
          SET "quantityAvailable" = ${resultingAvailable}
          WHERE id = ${batch.id}
            AND ${resultingAvailable} >= "quantityReserved"
            AND ${resultingAvailable} >= 0
        `
      );

      const movementType =
        input.mode === "STOCK_RECEIVED"
          ? InventoryMovementType.STOCK_RECEIVED
          : input.mode === "DAMAGED_WRITE_OFF"
            ? InventoryMovementType.DAMAGED_WRITE_OFF
            : InventoryMovementType.MANUAL_ADJUSTMENT;

      await tx.inventoryMovement.create({
        data: {
          batchId: batch.id,
          medicineId: batch.medicineId,
          movementType,
          previousQuantity: batch.quantityAvailable,
          quantityChange: input.quantityDelta,
          resultingQuantity: resultingAvailable,
          reason: input.reason,
          referenceType: "InventoryBatch",
          referenceId: batch.id,
          actorId: actor.userId,
          actorRole: actor.role,
        },
      });

      return {
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        previousQuantity: batch.quantityAvailable,
        resultingQuantity: resultingAvailable,
      };
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "INVENTORY_BATCH_ADJUSTED",
      entityType: "InventoryBatch",
      entityId: outcome.batchId,
      metadata: {
        mode: input.mode,
        batchNumber: outcome.batchNumber,
        previousQuantity: outcome.previousQuantity,
        quantityDelta: input.quantityDelta,
        resultingQuantity: outcome.resultingQuantity,
        reason: input.reason,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    clearSyncTask("sync:admin-alerts");
    clearSyncTask("sync:pharmacist-alerts");

    return outcome;
  },

  async flagBatchStatus(
    actor: AuthenticatedActor,
    batchId: string,
    input: {
      action: "QUARANTINE" | "UNQUARANTINE" | "RECALL" | "ACTIVATE" | "DEACTIVATE";
      reason: string;
    },
    meta?: RequestAuditMeta
  ) {
    assertAdmin(actor);
    const updated = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          medicineId: string;
          batchNumber: string;
          quantityAvailable: number;
          isQuarantined: boolean;
          isRecalled: boolean;
          isActive: boolean;
        }>
      >(
        Prisma.sql`
          SELECT id, "medicineId", "batchNumber", "quantityAvailable", "isQuarantined", "isRecalled", "isActive"
          FROM "InventoryBatch"
          WHERE id = ${batchId}
          FOR UPDATE
        `
      );
      const batch = locked[0];
      if (!batch) {
        throw new DomainError("BATCH_NOT_FOUND", "Inventory batch not found.", 404);
      }

      const data: Prisma.InventoryBatchUpdateInput = {};
      let movementType: InventoryMovementType = InventoryMovementType.MANUAL_ADJUSTMENT;
      if (input.action === "QUARANTINE") {
        data.isQuarantined = true;
        movementType = InventoryMovementType.STOCK_QUARANTINED;
      } else if (input.action === "UNQUARANTINE") {
        data.isQuarantined = false;
        movementType = InventoryMovementType.QUARANTINE_CLEARED;
      } else if (input.action === "RECALL") {
        data.isRecalled = true;
        data.isActive = false;
        movementType = InventoryMovementType.STOCK_RECALLED;
      } else if (input.action === "ACTIVATE") {
        data.isActive = true;
      } else if (input.action === "DEACTIVATE") {
        data.isActive = false;
      }

      const next = await tx.inventoryBatch.update({ where: { id: batch.id }, data });

      await tx.inventoryMovement.create({
        data: {
          batchId: batch.id,
          medicineId: batch.medicineId,
          movementType,
          previousQuantity: batch.quantityAvailable,
          quantityChange: 0,
          resultingQuantity: batch.quantityAvailable,
          reason: `[${input.action}] ${input.reason}`,
          referenceType: "InventoryBatch",
          referenceId: batch.id,
          actorId: actor.userId,
          actorRole: actor.role,
        },
      });

      return next;
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: `INVENTORY_BATCH_${input.action}`,
      entityType: "InventoryBatch",
      entityId: updated.id,
      metadata: { batchNumber: updated.batchNumber, reason: input.reason },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    clearSyncTask("sync:admin-alerts");
    clearSyncTask("sync:pharmacist-alerts");

    return updated;
  },

  async listAdminOrders(
    actor: AuthenticatedActor,
    params: {
      search?: string;
      status?: "ALL" | OrderStatus;
      dateFrom?: string;
      dateTo?: string;
      sort?: "CREATED_DESC" | "CREATED_ASC";
      page?: number;
      pageSize?: number;
    } = {}
  ): Promise<{
    items: AdminOrderRow[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    assertAdmin(actor);
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(30, Math.max(1, params.pageSize ?? 12));
    const where: Prisma.OrderWhereInput = {};

    if (params.status && params.status !== "ALL") where.status = params.status;
    if (params.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { orderNumber: { contains: q, mode: "insensitive" } },
        { customer: { name: { contains: q, mode: "insensitive" } } },
      ];
    }
    if (params.dateFrom || params.dateTo) {
      where.createdAt = {
        ...(params.dateFrom ? { gte: new Date(`${params.dateFrom}T00:00:00.000Z`) } : {}),
        ...(params.dateTo ? { lte: new Date(`${params.dateTo}T23:59:59.999Z`) } : {}),
      };
    }

    const [total, rows] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        orderBy: { createdAt: params.sort === "CREATED_ASC" ? "asc" : "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          customer: { select: { name: true } },
          payment: { select: { status: true } },
          prescription: { select: { status: true } },
          delivery: {
            select: {
              status: true,
              partner: { select: { name: true } },
            },
          },
          items: {
            select: {
              quantity: true,
              medicine: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    return {
      items: rows.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerId: o.customerId,
        customerName: o.customer.name,
        status: o.status,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.payment?.status ?? null,
        deliveryStatus: o.delivery?.status ?? null,
        deliveryPartnerName: o.delivery?.partner?.name ?? null,
        requiresPrescription: o.requiresPrescription,
        rxStatusLabel: !o.requiresPrescription
          ? "OTC"
          : o.prescription?.status
            ? `Rx: ${o.prescription.status}`
            : "Rx Linked",
        totalPaise: o.totalPaise,
        itemSummary: o.items
          .slice(0, 2)
          .map((i) => `${i.medicine.name}×${i.quantity}`)
          .join(", ")
          .concat(o.items.length > 2 ? ` +${o.items.length - 2}` : ""),
        createdAt: o.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  },

  async interveneOrder(
    actor: AuthenticatedActor,
    orderId: string,
    input: {
      action: "CANCEL_ORDER" | "CANCEL_INVALID_RX" | "RELEASE_HOLD_TO_PROCESSING";
      reason: string;
    },
    meta?: RequestAuditMeta
  ) {
    assertAdmin(actor);
    const targetMap: Record<typeof input.action, OrderStatus> = {
      CANCEL_ORDER: OrderStatus.CANCELLED,
      CANCEL_INVALID_RX: OrderStatus.CANCELLED_RX_REJECTED,
      RELEASE_HOLD_TO_PROCESSING: OrderStatus.PROCESSING,
    };
    const res = await orderServerService.transitionOrderStatus(
      actor,
      orderId,
      { toStatus: targetMap[input.action], note: `[Admin Intervention] ${input.reason}` },
      meta
    );
    return res.order;
  },

  async listDeliveryBoard(actor: AuthenticatedActor): Promise<{
    queue: AdminDeliveryQueueRow[];
    partners: AdminDeliveryPartnerWorkload[];
  }> {
    assertAdmin(actor);
    const now = new Date();

    const [orders, partners] = await Promise.all([
      prisma.order.findMany({
        where: {
          status: {
            in: [
              OrderStatus.READY_FOR_DISPATCH,
              OrderStatus.ASSIGNED_FOR_DELIVERY,
              OrderStatus.OUT_FOR_DELIVERY,
              OrderStatus.DELIVERY_FAILED,
            ],
          },
        },
        orderBy: { createdAt: "asc" },
        include: {
          prescription: { select: { status: true, expiresAt: true } },
          delivery: {
            include: { partner: { select: { id: true, name: true } } },
          },
          items: {
            include: {
              batch: {
                select: {
                  isActive: true,
                  isQuarantined: true,
                  isRecalled: true,
                  expiryDate: true,
                },
              },
            },
          },
        },
      }),
      prisma.user.findMany({
        where: { role: UserRole.DELIVERY_PARTNER },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          isActive: true,
          deliveryAvailability: true,
          deliveries: { select: { status: true } },
        },
      }),
    ]);

    return {
      queue: orders.map((o) => {
        const addr = parseAddressCityState(o.addressSnapshot);
        const rxOk =
          !o.requiresPrescription ||
          Boolean(
            o.prescription &&
            o.prescription.status === PrescriptionStatus.APPROVED &&
            o.prescription.expiresAt > now
          );
        const invOk = o.items.every(
          (i) =>
            i.batch &&
            i.batch.isActive &&
            !i.batch.isQuarantined &&
            !i.batch.isRecalled &&
            i.batch.expiryDate > now
        );
        return {
          orderId: o.id,
          orderNumber: o.orderNumber,
          orderStatus: o.status,
          deliveryStatus: o.delivery?.status ?? DeliveryStatus.PENDING_ASSIGNMENT,
          partnerId: o.delivery?.partnerId ?? null,
          partnerName: o.delivery?.partner?.name ?? null,
          city: addr.city,
          state: addr.state,
          codAmountPaise: o.delivery?.codAmountPaise ?? o.totalPaise,
          codCollected: o.delivery?.codCollected ?? false,
          requiresPrescription: o.requiresPrescription,
          rxEligible: rxOk,
          inventoryEligible: invOk,
          assignedAt: o.delivery?.assignedAt ? o.delivery.assignedAt.toISOString() : null,
          createdAt: o.createdAt.toISOString(),
        };
      }),
      partners: partners.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        phone: p.phone,
        isActive: p.isActive,
        deliveryAvailability: p.deliveryAvailability,
        activeAssignedCount: p.deliveries.filter(
          (d) =>
            d.status === DeliveryStatus.ASSIGNED ||
            d.status === DeliveryStatus.ACCEPTED ||
            d.status === DeliveryStatus.PICKED_UP ||
            d.status === DeliveryStatus.IN_TRANSIT ||
            d.status === DeliveryStatus.OUT_FOR_DELIVERY
        ).length,
        deliveredCount: p.deliveries.filter((d) => d.status === DeliveryStatus.DELIVERED).length,
      })),
    };
  },

  async assignDeliveryPartner(
    actor: AuthenticatedActor,
    input: { orderId: string; partnerId: string; note?: string },
    meta?: RequestAuditMeta
  ) {
    assertAdmin(actor);
    return deliveryServerService.assignDeliveryPartner(
      actor,
      input.orderId,
      { partnerId: input.partnerId, note: input.note },
      meta
    );
  },

  async listCodPayments(actor: AuthenticatedActor): Promise<{
    rows: AdminCodPaymentRow[];
    summary: {
      expectedOutstandingPaise: number;
      collectedUnsettledPaise: number;
      settledTotalPaise: number;
      discrepancyCount: number;
    };
  }> {
    assertAdmin(actor);
    const payments = await prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            delivery: {
              select: { partner: { select: { name: true } } },
            },
          },
        },
        codSettlement: {
          include: { settledBy: { select: { name: true } } },
        },
      },
    });

    let expectedOutstandingPaise = 0;
    let collectedUnsettledPaise = 0;
    let settledTotalPaise = 0;
    let discrepancyCount = 0;

    for (const p of payments) {
      const inactive =
        p.order.status === OrderStatus.CANCELLED ||
        p.order.status === OrderStatus.CANCELLED_RX_REJECTED ||
        p.order.status === OrderStatus.EXPIRED ||
        p.order.status === OrderStatus.RETURNED;
      if (p.status === PaymentStatus.PENDING && !inactive) {
        expectedOutstandingPaise += p.amountPaise;
      } else if (p.status === PaymentStatus.COLLECTED && !p.codSettlement) {
        collectedUnsettledPaise += p.collectedAmountPaise ?? p.amountPaise;
      }
      if (
        p.codSettlement &&
        (p.codSettlement.status === CodSettlementStatus.SETTLED ||
          p.codSettlement.status === CodSettlementStatus.DISCREPANCY_RESOLVED)
      ) {
        settledTotalPaise += p.codSettlement.settledAmountPaise;
      }
      if (
        p.status === PaymentStatus.RECONCILIATION_REQUIRED ||
        p.codSettlement?.status === CodSettlementStatus.DISCREPANCY_OPEN
      ) {
        discrepancyCount += 1;
      }
    }

    return {
      rows: payments.map((p) => ({
        paymentId: p.id,
        orderId: p.order.id,
        orderNumber: p.order.orderNumber,
        orderStatus: p.order.status,
        paymentMethod: p.method,
        paymentStatus: p.status,
        reconciliationStatus: p.reconciliationStatus,
        expectedAmountPaise: p.amountPaise,
        collectedAmountPaise: p.collectedAmountPaise,
        collectedAt: p.collectedAt ? p.collectedAt.toISOString() : null,
        collectionReference: p.collectionReference,
        deliveryPartnerName: p.order.delivery?.partner?.name ?? null,
        settlement: p.codSettlement
          ? {
              id: p.codSettlement.id,
              status: p.codSettlement.status,
              settledAmountPaise: p.codSettlement.settledAmountPaise,
              settlementReference: p.codSettlement.settlementReference,
              notes: p.codSettlement.notes,
              settledAt: p.codSettlement.settledAt.toISOString(),
              settledByName: p.codSettlement.settledBy.name,
            }
          : null,
      })),
      summary: {
        expectedOutstandingPaise,
        collectedUnsettledPaise,
        settledTotalPaise,
        discrepancyCount,
      },
    };
  },

  async reconcileCodPayment(
    actor: AuthenticatedActor,
    paymentId: string,
    input: {
      settledAmountPaise: number;
      status: CodSettlementStatus;
      settlementReference?: string;
      notes?: string;
    },
    meta?: RequestAuditMeta
  ) {
    assertAdmin(actor);
    const now = new Date();
    const ref =
      input.settlementReference?.trim() ||
      `STL-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const settlementResult = await prisma.$transaction(async (tx) => {
      const lockedPayments = await tx.$queryRaw<
        Array<{
          id: string;
          orderId: string;
          method: PaymentMethod;
          status: PaymentStatus;
          amountPaise: number;
          collectedAmountPaise: number | null;
        }>
      >(
        Prisma.sql`
          SELECT id, "orderId", method, status, "amountPaise", "collectedAmountPaise"
          FROM "Payment"
          WHERE id = ${paymentId}
          FOR UPDATE
        `
      );
      const payment = lockedPayments[0];
      if (!payment) {
        throw new DomainError("PAYMENT_NOT_FOUND", "Payment record not found.", 404);
      }
      if (payment.method !== PaymentMethod.CASH_ON_DELIVERY) {
        throw new DomainError(
          "INVALID_PAYMENT_METHOD",
          "COD settlement applies only to Cash on Delivery records.",
          409
        );
      }
      if (payment.status === PaymentStatus.PENDING) {
        throw new DomainError(
          "CANNOT_SETTLE_UNCOLLECTED_COD",
          "Cannot settle uncollected COD payment while cash collection is still PENDING.",
          409
        );
      }
      if (
        payment.status !== PaymentStatus.COLLECTED &&
        payment.status !== PaymentStatus.RECONCILIATION_REQUIRED
      ) {
        throw new DomainError(
          "PAYMENT_NOT_RECONCILABLE",
          `Payment in ${payment.status} status cannot be settled.`,
          409
        );
      }

      const existing = await tx.codSettlement.findUnique({
        where: { paymentId: payment.id },
      });
      if (existing) {
        throw new DomainError(
          "DUPLICATE_COD_SETTLEMENT",
          "COD settlement has already been recorded for this payment.",
          409
        );
      }

      const created = await tx.codSettlement.create({
        data: {
          orderId: payment.orderId,
          paymentId: payment.id,
          status: input.status,
          expectedAmountPaise: payment.amountPaise,
          collectedAmountPaise: payment.collectedAmountPaise ?? 0,
          settledAmountPaise: input.settledAmountPaise,
          settlementReference: ref,
          notes: input.notes?.trim() || null,
          settledById: actor.userId,
          settledAt: now,
        },
      });

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          reconciliationStatus:
            input.status === CodSettlementStatus.DISCREPANCY_OPEN
              ? "DISCREPANCY_OPEN"
              : "RECONCILED_SETTLED",
          reconciliationNotes: input.notes?.trim() || `Settled (${ref})`,
        },
      });

      const deliveryRow = await tx.delivery.findUnique({
        where: { orderId: payment.orderId },
        select: { partnerId: true },
      });

      return { settlement: created, partnerId: deliveryRow?.partnerId ?? null };
    });

    const { settlement, partnerId } = settlementResult;
    if (partnerId) {
      clearSyncTask(getDeliveryAlertsSyncKey(partnerId));
    }

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "COD_SETTLEMENT_RECORDED",
      entityType: "Payment",
      entityId: paymentId,
      metadata: {
        settlementId: settlement.id,
        status: settlement.status,
        settledAmountPaise: settlement.settledAmountPaise,
        settlementReference: settlement.settlementReference,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return settlement;
  },

  async getPrescriptionOversight(actor: AuthenticatedActor): Promise<AdminPrescriptionOversight> {
    assertAdmin(actor);
    const [rxGroups, reviewedRx, pharmacists, blockedOrders] = await Promise.all([
      prisma.prescription.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.prescription.findMany({
        where: { reviewedAt: { not: null } },
        select: { createdAt: true, reviewedAt: true },
        take: 200,
      }),
      prisma.user.findMany({
        where: { role: UserRole.PHARMACIST, isActive: true },
        select: {
          id: true,
          name: true,
          assignedPrescriptions: {
            where: { status: PrescriptionStatus.UNDER_REVIEW },
            select: { id: true },
          },
          reviewedPrescriptions: { select: { id: true } },
        },
      }),
      prisma.order.findMany({
        where: {
          status: { in: [OrderStatus.FULFILLMENT_BLOCKED, OrderStatus.CANCELLED_RX_REJECTED] },
        },
        orderBy: { updatedAt: "desc" },
        take: 15,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          fulfillmentBlockedReason: true,
          cancellationReason: true,
          createdAt: true,
        },
      }),
    ]);

    const rxMap = new Map(rxGroups.map((g) => [g.status, g._count._all]));
    const counts = {
      PENDING_REVIEW: rxMap.get(PrescriptionStatus.PENDING_REVIEW) ?? 0,
      UNDER_REVIEW: rxMap.get(PrescriptionStatus.UNDER_REVIEW) ?? 0,
      APPROVED: rxMap.get(PrescriptionStatus.APPROVED) ?? 0,
      REJECTED: rxMap.get(PrescriptionStatus.REJECTED) ?? 0,
      RESUBMISSION_REQUIRED: rxMap.get(PrescriptionStatus.RESUBMISSION_REQUIRED) ?? 0,
      EXPIRED: rxMap.get(PrescriptionStatus.EXPIRED) ?? 0,
    };

    const hours = reviewedRx
      .filter((r) => r.reviewedAt)
      .map((r) => Math.max(0, (r.reviewedAt!.getTime() - r.createdAt.getTime()) / 3_600_000));

    return {
      counts,
      avgTurnaroundHours:
        hours.length > 0
          ? Math.round((hours.reduce((s, h) => s + h, 0) / hours.length) * 10) / 10
          : null,
      blockedOrdersCount: blockedOrders.length,
      workload: pharmacists.map((p) => ({
        pharmacistId: p.id,
        name: p.name,
        activeAssigned: p.assignedPrescriptions.length,
        totalReviewed: p.reviewedPrescriptions.length,
      })),
      exceptions: blockedOrders.map((o) => ({
        orderId: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        reason:
          o.fulfillmentBlockedReason ??
          o.cancellationReason ??
          "Prescription or clinical safety exception",
        createdAt: o.createdAt.toISOString(),
      })),
    };
  },

  async getAnalyticsReport(actor: AuthenticatedActor, days = 30): Promise<AdminAnalyticsReport> {
    assertAdmin(actor);
    const overview = await this.getOverviewStats(actor, days);
    const sinceDate = new Date(Date.now() - overview.dateRangeDays * 86_400_000);

    const [pharmacists, partners] = await Promise.all([
      prisma.user.findMany({
        where: { role: UserRole.PHARMACIST },
        select: {
          id: true,
          name: true,
          prescriptionReviewEvents: {
            where: { createdAt: { gte: sinceDate } },
            select: { toStatus: true },
          },
        },
      }),
      prisma.user.findMany({
        where: { role: UserRole.DELIVERY_PARTNER },
        select: {
          id: true,
          name: true,
          deliveries: {
            where: { createdAt: { gte: sinceDate } },
            select: { status: true },
          },
        },
      }),
    ]);

    return {
      dateRangeDays: overview.dateRangeDays,
      grossOrderValuePaise: overview.finance.grossOrderValuePaise,
      collectedCodRevenuePaise: overview.finance.codCollectedPaise,
      reconciledCodSettlementsPaise: overview.finance.codReconciledPaise,
      deliveredCount: overview.orders.delivered,
      cancelledCount: overview.orders.cancelled,
      shortagesCount: overview.catalogue.lowStockMedicines + overview.catalogue.outOfStockMedicines,
      expiringSoonBatchesCount: overview.catalogue.nearExpiryBatches,
      pharmacistWorkload: pharmacists.map((p) => ({
        pharmacistId: p.id,
        name: p.name,
        reviewedCount: p.prescriptionReviewEvents.length,
        approvedCount: p.prescriptionReviewEvents.filter(
          (e) => e.toStatus === PrescriptionStatus.APPROVED
        ).length,
        rejectedCount: p.prescriptionReviewEvents.filter(
          (e) => e.toStatus === PrescriptionStatus.REJECTED
        ).length,
      })),
      deliveryPerformance: partners.map((p) => ({
        partnerId: p.id,
        name: p.name,
        assignedCount: p.deliveries.length,
        deliveredCount: p.deliveries.filter((d) => d.status === DeliveryStatus.DELIVERED).length,
        failedCount: p.deliveries.filter(
          (d) => d.status === DeliveryStatus.FAILED || d.status === DeliveryStatus.RETURNED
        ).length,
      })),
      popularProducts: overview.popularProducts,
      categoryPerformance: overview.categoryPerformance,
    };
  },

  async exportScopedAnalyticsCsv(actor: AuthenticatedActor, days = 30): Promise<string> {
    assertAdmin(actor);
    const report = await this.getAnalyticsReport(actor, days);
    const headers = ["Category/Product Metric", "Label", "Units", "Amount (INR)", "Window (Days)"];
    const rows: Array<Array<unknown>> = [
      [
        "Summary",
        "Gross Order Value (INR)",
        report.deliveredCount + report.cancelledCount,
        (report.grossOrderValuePaise / 100).toFixed(2),
        report.dateRangeDays,
      ],
      [
        "Summary",
        "Collected COD Revenue (INR)",
        "-",
        (report.collectedCodRevenuePaise / 100).toFixed(2),
        report.dateRangeDays,
      ],
      [
        "Summary",
        "Reconciled COD Settlements (INR)",
        "-",
        (report.reconciledCodSettlementsPaise / 100).toFixed(2),
        report.dateRangeDays,
      ],
      ...report.popularProducts.map((p) => [
        "Popular Product",
        p.name,
        p.unitsOrdered,
        (p.grossPaise / 100).toFixed(2),
        report.dateRangeDays,
      ]),
      ...report.categoryPerformance.map((c) => [
        "Category",
        c.categoryName,
        c.unitsSold,
        (c.revenuePaise / 100).toFixed(2),
        report.dateRangeDays,
      ]),
    ];

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "ANALYTICS_CSV_EXPORTED",
      entityType: "AnalyticsReport",
      entityId: `${report.dateRangeDays}d`,
      metadata: { windowDays: report.dateRangeDays, rowCount: rows.length },
    });

    return buildSafeCsv(headers, rows);
  },

  async queryAuditLogs(
    actor: AuthenticatedActor,
    params: {
      search?: string;
      actorRole?: "ALL" | UserRole;
      entityType?: string;
      page?: number;
      pageSize?: number;
    } = {}
  ): Promise<{
    items: AdminAuditLogRow[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    assertAdmin(actor);
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, params.pageSize ?? 20));
    const where: Prisma.AuditLogWhereInput = {};

    if (params.actorRole && params.actorRole !== "ALL") where.actorRole = params.actorRole;
    if (params.entityType && params.entityType !== "ALL") where.entityType = params.entityType;
    if (params.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { action: { contains: q, mode: "insensitive" } },
        { entityType: { contains: q, mode: "insensitive" } },
        { entityId: { contains: q, mode: "insensitive" } },
      ];
    }

    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { actor: { select: { name: true } } },
      }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        actorId: r.actorId,
        actorName: r.actor?.name ?? null,
        actorRole: r.actorRole,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        metadata: redactAuditMetadata(r.metadata),
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  },

  async getPlatformSettings(actor: AuthenticatedActor): Promise<PlatformSettingsDto> {
    assertAdmin(actor);
    const row = await prisma.platformSettings.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
    });
    return {
      ...row,
      updatedAt: row.updatedAt.toISOString(),
    };
  },

  async updatePlatformSettings(
    actor: AuthenticatedActor,
    input: Omit<PlatformSettingsDto, "id" | "updatedAt">,
    meta?: RequestAuditMeta
  ): Promise<PlatformSettingsDto> {
    assertAdmin(actor);
    const updated = await prisma.platformSettings.upsert({
      where: { id: "default" },
      update: {
        ...input,
        updatedById: actor.userId,
      },
      create: {
        id: "default",
        ...input,
        updatedById: actor.userId,
      },
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "PLATFORM_SETTINGS_UPDATED",
      entityType: "PlatformSettings",
      entityId: "default",
      metadata: {
        deliveryFeePaise: updated.deliveryFeePaise,
        freeDeliveryThresholdPaise: updated.freeDeliveryThresholdPaise,
        reservationMinutes: updated.reservationMinutes,
        lowStockThreshold: updated.lowStockThreshold,
        allowCustomerPreDispatchCancel: updated.allowCustomerPreDispatchCancel,
        codEnabled: updated.codEnabled,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return {
      ...updated,
      updatedAt: updated.updatedAt.toISOString(),
    };
  },

  async syncAndListAdminNotifications(
    actor: AuthenticatedActor,
    unreadOnly = false
  ): Promise<PharmacistNotificationsResponse> {
    assertAdmin(actor);
    const now = new Date();
    await syncAdminNotificationsTx(now);

    const rows = await prisma.staffNotification.findMany({
      where: { audienceRole: UserRole.ADMIN },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: {
        reads: {
          where: { userId: actor.userId },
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

  async markAdminNotificationRead(
    actor: AuthenticatedActor,
    notificationId: string
  ): Promise<{ unreadCount: number }> {
    assertAdmin(actor);
    const now = new Date();
    if (notificationId === "ALL") {
      const allIds = await prisma.staffNotification.findMany({
        where: { audienceRole: UserRole.ADMIN },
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

    const exists = await prisma.staffNotification.findFirst({
      where: { id: notificationId, audienceRole: UserRole.ADMIN },
      select: { id: true },
    });
    if (!exists) {
      throw new DomainError("NOTIFICATION_NOT_FOUND", "Notification not found.", 404);
    }

    await prisma.staffNotificationRead.upsert({
      where: {
        notificationId_userId: { notificationId, userId: actor.userId },
      },
      update: {},
      create: { notificationId, userId: actor.userId, readAt: now },
    });

    const res = await this.syncAndListAdminNotifications(actor, false);
    return { unreadCount: res.unreadCount };
  },
};
