import crypto from "node:crypto";
import {
  CheckoutStatus,
  OrderStatus,
  PrescriptionStatus,
  Prisma,
  ReservationStatus,
  UserRole,
} from "@prisma/client";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { calculateServerCheckoutPricing } from "@/lib/domain/checkout-pricing";
import { DomainError } from "@/lib/domain/errors";
import { allocateFefoBatches, getFefoMinExpiryCutoff } from "@/lib/domain/fefo";
import { assertValidOrderTransition } from "@/lib/domain/order-state-machine";
import { MAX_CART_ITEM_QUANTITY } from "@/lib/domain/pricing";
import { getEnv } from "@/lib/env";
import { assertOwnerOrRole, AuthorizationError, type AuthenticatedActor } from "@/lib/rbac";

export interface RequestAuditMeta {
  actorRole?: UserRole;
  ipAddress?: string | null;
  userAgent?: string | null;
}
import { accountServerService } from "@/services/account.server";
import { cartServerService } from "@/services/cart.server";
import { prescriptionServerService } from "@/services/prescription.server";
import type {
  CheckoutAddressSnapshot,
  CheckoutContextPayload,
  CheckoutPrescriptionSummary,
  CheckoutReservedMedicineLine,
  CheckoutSessionView,
} from "@/types/checkout";

interface LockedBatchRow {
  id: string;
  medicineId: string;
  batchNumber: string;
  quantityAvailable: number;
  quantityReserved: number;
  expiryDate: Date;
  isActive: boolean;
  isQuarantined: boolean;
  isRecalled: boolean;
}

interface LockedApprovalRow {
  id: string;
  prescriptionId: string;
  medicineId: string;
  approvedQuantity: number;
  expiresAt: Date;
  referenceCode: string;
}

function generateReferenceCode(prefix: "CHK" | "ORD"): string {
  const timestamp = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${timestamp}-${suffix}`;
}

function parsePrescriptionIdsJson(value: Prisma.JsonValue | null | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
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

const CHECKOUT_SESSION_INCLUDE = {
  stockReservation: {
    include: {
      items: {
        include: {
          batch: {
            select: {
              batchNumber: true,
              expiryDate: true,
            },
          },
          medicine: {
            select: {
              id: true,
              name: true,
              slug: true,
              imageUrl: true,
              packSize: true,
              requiresPrescription: true,
            },
          },
        },
      },
    },
  },
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
    },
  },
} satisfies Prisma.CheckoutSessionInclude;

type CheckoutSessionWithRelations = Prisma.CheckoutSessionGetPayload<{
  include: typeof CHECKOUT_SESSION_INCLUDE;
}>;

async function buildCheckoutSessionViews(
  rows: CheckoutSessionWithRelations[],
  now: Date
): Promise<CheckoutSessionView[]> {
  if (rows.length === 0) return [];

  const allRxIds = Array.from(
    new Set(rows.flatMap((row) => parsePrescriptionIdsJson(row.prescriptionIds)))
  );

  const rxSummaryMap = new Map<string, CheckoutPrescriptionSummary>();
  if (allRxIds.length > 0) {
    const rxRows = await prisma.prescription.findMany({
      where: { id: { in: allRxIds } },
      select: {
        id: true,
        referenceCode: true,
        status: true,
        expiresAt: true,
      },
    });
    for (const rx of rxRows) {
      rxSummaryMap.set(rx.id, {
        id: rx.id,
        referenceCode: rx.referenceCode,
        status: rx.status,
        expiresAt: rx.expiresAt.toISOString(),
      });
    }
  }

  return rows.map((row) => {
    const prescriptionIds = parsePrescriptionIdsJson(row.prescriptionIds);
    const prescriptions = prescriptionIds
      .map((id) => rxSummaryMap.get(id))
      .filter((entry): entry is CheckoutPrescriptionSummary => Boolean(entry));

    const remainingSeconds =
      row.status === CheckoutStatus.ACTIVE || row.status === CheckoutStatus.READY_FOR_PAYMENT
        ? Math.max(0, Math.floor((row.expiresAt.getTime() - now.getTime()) / 1000))
        : 0;

    let reservationView: CheckoutSessionView["reservation"] = null;
    if (row.stockReservation) {
      const medicineMap = new Map<string, CheckoutReservedMedicineLine>();
      for (const item of row.stockReservation.items) {
        const existing = medicineMap.get(item.medicineId);
        const batchEntry = {
          batchNumber: item.batch.batchNumber,
          expiryDate: item.batch.expiryDate.toISOString(),
          quantity: item.quantity,
        };
        if (existing) {
          existing.quantity += item.quantity;
          existing.lineTotalPaise += item.quantity * item.unitPricePaise;
          existing.batches.push(batchEntry);
        } else {
          medicineMap.set(item.medicineId, {
            medicineId: item.medicineId,
            medicineName: item.medicine.name,
            medicineSlug: item.medicine.slug,
            medicineImageUrl: item.medicine.imageUrl,
            packSize: item.medicine.packSize,
            requiresPrescription: item.medicine.requiresPrescription,
            quantity: item.quantity,
            unitPricePaise: item.unitPricePaise,
            lineTotalPaise: item.quantity * item.unitPricePaise,
            batches: [batchEntry],
          });
        }
      }

      const items = Array.from(medicineMap.values());
      const totalReservedUnits = items.reduce((sum, item) => sum + item.quantity, 0);

      reservationView = {
        id: row.stockReservation.id,
        status: row.stockReservation.status,
        expiresAt: row.stockReservation.expiresAt.toISOString(),
        totalReservedUnits,
        items,
      };
    }

    const orderPaymentReady =
      row.status === CheckoutStatus.READY_FOR_PAYMENT &&
      row.order?.status === OrderStatus.PENDING_PAYMENT &&
      remainingSeconds > 0;

    return {
      id: row.id,
      checkoutNumber: row.checkoutNumber,
      status: row.status,
      idempotencyKey: row.idempotencyKey,
      expiresAt: row.expiresAt.toISOString(),
      remainingSeconds,
      createdAt: row.createdAt.toISOString(),
      cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
      expiredAt: row.expiredAt ? row.expiredAt.toISOString() : null,
      failureReason: row.failureReason,
      addressSnapshot: parseAddressSnapshot(row.addressSnapshot),
      requiresPrescription: row.requiresPrescription,
      prescriptionIds,
      prescriptions,
      pricing: {
        currency: "INR",
        subtotalPaise: row.subtotalPaise,
        deliveryFeePaise: row.deliveryFeePaise,
        discountPaise: row.discountPaise,
        taxPaise: row.taxPaise,
        totalPaise: row.totalPaise,
      },
      reservation: reservationView,
      order: row.order
        ? {
            id: row.order.id,
            orderNumber: row.order.orderNumber,
            status: row.order.status,
            paymentReady: orderPaymentReady,
            paymentStepLabel: orderPaymentReady
              ? "Ready to confirm with Cash on Delivery"
              : row.order.status === OrderStatus.CANCELLED
                ? "Order cancelled & reserved stock released"
                : row.order.status === OrderStatus.EXPIRED
                  ? "Order reservation expired & stock released"
                  : `Order status: ${row.order.status}`,
          }
        : null,
    };
  });
}

async function releaseBatchesInDeterministicOrderTx(
  tx: Prisma.TransactionClient,
  items: ReadonlyArray<{ batchId: string; quantity: number }>
): Promise<number> {
  if (items.length === 0) return 0;

  const qtyByBatchId = new Map<string, number>();
  for (const item of items) {
    qtyByBatchId.set(item.batchId, (qtyByBatchId.get(item.batchId) ?? 0) + item.quantity);
  }

  const sortedBatchIds = Array.from(qtyByBatchId.keys()).sort();

  // Always lock batches in sorted ID order to prevent lock-inversion deadlocks.
  await tx.$queryRaw(
    Prisma.sql`
      SELECT id
      FROM "InventoryBatch"
      WHERE id IN (${Prisma.join(sortedBatchIds)})
      ORDER BY id ASC
      FOR UPDATE
    `
  );

  let totalReleased = 0;
  for (const batchId of sortedBatchIds) {
    const releaseQty = qtyByBatchId.get(batchId) ?? 0;
    if (releaseQty <= 0) continue;

    await tx.$executeRaw(
      Prisma.sql`
        UPDATE "InventoryBatch"
        SET "quantityReserved" = GREATEST(0, "quantityReserved" - ${releaseQty})
        WHERE id = ${batchId}
      `
    );
    totalReleased += releaseQty;
  }

  return totalReleased;
}

export const checkoutServerService = {
  /**
   * Atomically and idempotently expires any active checkout reservations past expiresAt,
   * restoring batch availability and transitioning foundational orders to EXPIRED.
   */
  async expireStaleCheckouts(
    now: Date = new Date(),
    meta?: RequestAuditMeta
  ): Promise<{ expiredCount: number; releasedBatchUnits: number }> {
    const expiredDetails: Array<{
      checkoutSessionId: string;
      reservationId: string;
      customerId: string;
      releasedUnits: number;
      orderId: string | null;
    }> = [];

    await prisma.$transaction(async (tx) => {
      // Atomic state flip guarantees concurrent workers/requests can never double-release stock.
      const claimedReservations = await tx.$queryRaw<
        Array<{ id: string; checkoutSessionId: string; customerId: string }>
      >(
        Prisma.sql`
          UPDATE "StockReservation"
          SET "status" = 'EXPIRED'::"ReservationStatus",
              "releasedAt" = ${now},
              "updatedAt" = ${now}
          WHERE "status" = 'ACTIVE'::"ReservationStatus"
            AND "expiresAt" <= ${now}
          RETURNING id, "checkoutSessionId", "customerId"
        `
      );

      let releasedTotal = 0;
      const claimedSessionIds = claimedReservations.map((r) => r.checkoutSessionId);
      const claimedResIds = claimedReservations.map((r) => r.id);

      if (claimedResIds.length > 0) {
        const resItems = await tx.stockReservationItem.findMany({
          where: { reservationId: { in: claimedResIds } },
          select: { reservationId: true, batchId: true, quantity: true },
        });

        releasedTotal = await releaseBatchesInDeterministicOrderTx(tx, resItems);

        await tx.prescriptionAllocation.updateMany({
          where: {
            OR: [
              { checkoutSessionId: { in: claimedSessionIds }, status: ReservationStatus.ACTIVE },
              { status: ReservationStatus.ACTIVE, expiresAt: { lte: now } },
            ],
          },
          data: {
            status: ReservationStatus.EXPIRED,
            releasedAt: now,
          },
        });

        await tx.checkoutSession.updateMany({
          where: {
            id: { in: claimedSessionIds },
            status: { in: [CheckoutStatus.ACTIVE, CheckoutStatus.READY_FOR_PAYMENT] },
          },
          data: {
            status: CheckoutStatus.EXPIRED,
            expiredAt: now,
            failureReason: "Reservation window expired before payment initiation.",
          },
        });

        const ordersToExpire = await tx.order.findMany({
          where: {
            checkoutSessionId: { in: claimedSessionIds },
            status: {
              in: [
                OrderStatus.PENDING_PAYMENT,
                OrderStatus.READY_FOR_PAYMENT,
                OrderStatus.AWAITING_PRESCRIPTION_APPROVAL,
              ],
            },
          },
          select: {
            id: true,
            checkoutSessionId: true,
            status: true,
          },
        });

        const orderBySessionId = new Map<string, { id: string; status: OrderStatus }>();
        for (const order of ordersToExpire) {
          assertValidOrderTransition(order.status, OrderStatus.EXPIRED);
          await tx.order.update({
            where: { id: order.id },
            data: {
              status: OrderStatus.EXPIRED,
              expiredAt: now,
            },
          });
          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: order.status,
              toStatus: OrderStatus.EXPIRED,
              changedById:
                claimedReservations.find((r) => r.checkoutSessionId === order.checkoutSessionId)
                  ?.customerId ?? "SYSTEM",
              actorRole: meta?.actorRole ?? UserRole.ADMIN,
              note: "Checkout reservation expired before payment.",
            },
          });
          if (order.checkoutSessionId) {
            orderBySessionId.set(order.checkoutSessionId, { id: order.id, status: order.status });
          }
        }

        const unitsByRes = new Map<string, number>();
        for (const item of resItems) {
          unitsByRes.set(
            item.reservationId,
            (unitsByRes.get(item.reservationId) ?? 0) + item.quantity
          );
        }

        for (const res of claimedReservations) {
          expiredDetails.push({
            checkoutSessionId: res.checkoutSessionId,
            reservationId: res.id,
            customerId: res.customerId,
            releasedUnits: unitsByRes.get(res.id) ?? 0,
            orderId: orderBySessionId.get(res.checkoutSessionId)?.id ?? null,
          });
        }
      } else {
        // Sweep any orphan active allocations or sessions without active reservation locks.
        await tx.prescriptionAllocation.updateMany({
          where: { status: ReservationStatus.ACTIVE, expiresAt: { lte: now } },
          data: { status: ReservationStatus.EXPIRED, releasedAt: now },
        });

        await tx.checkoutSession.updateMany({
          where: {
            status: { in: [CheckoutStatus.ACTIVE, CheckoutStatus.READY_FOR_PAYMENT] },
            expiresAt: { lte: now },
          },
          data: {
            status: CheckoutStatus.EXPIRED,
            expiredAt: now,
            failureReason: "Reservation window expired before payment initiation.",
          },
        });
      }

      void releasedTotal;
    });

    for (const detail of expiredDetails) {
      await recordAuditLog({
        actorId: detail.customerId,
        actorRole: UserRole.CUSTOMER,
        action: "CHECKOUT_EXPIRED",
        entityType: "CheckoutSession",
        entityId: detail.checkoutSessionId,
        metadata: {
          reservationId: detail.reservationId,
          orderId: detail.orderId,
          releasedUnits: detail.releasedUnits,
        },
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
      });

      await recordAuditLog({
        actorId: detail.customerId,
        actorRole: UserRole.CUSTOMER,
        action: "STOCK_RELEASED",
        entityType: "StockReservation",
        entityId: detail.reservationId,
        metadata: {
          reason: "RESERVATION_EXPIRED",
          checkoutSessionId: detail.checkoutSessionId,
          releasedUnits: detail.releasedUnits,
        },
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
      });
    }

    const releasedBatchUnits = expiredDetails.reduce((sum, item) => sum + item.releasedUnits, 0);
    return {
      expiredCount: expiredDetails.length,
      releasedBatchUnits,
    };
  },

  async getCustomerCheckoutContext(customerId: string): Promise<CheckoutContextPayload> {
    const now = new Date();
    const env = getEnv();

    await this.expireStaleCheckouts(now);

    const [cart, addresses, sessionRows] = await Promise.all([
      cartServerService.getCart(customerId),
      accountServerService.listAddresses(customerId),
      prisma.checkoutSession.findMany({
        where: { customerId },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: CHECKOUT_SESSION_INCLUDE,
      }),
    ]);

    const eligibility = await prescriptionServerService.evaluateCartPrescriptionEligibility(
      customerId,
      cart,
      now
    );

    const sessionViews = await buildCheckoutSessionViews(sessionRows, now);
    const activeSession =
      sessionViews.find(
        (s) =>
          (s.status === CheckoutStatus.ACTIVE || s.status === CheckoutStatus.READY_FOR_PAYMENT) &&
          s.remainingSeconds > 0
      ) ?? null;

    return {
      cart,
      addresses,
      eligibility,
      activeSession,
      recentSessions: sessionViews,
      reservationWindowMinutes: env.CHECKOUT_RESERVATION_MINUTES,
      minShelfLifeDays: env.FEFO_MIN_SHELF_LIFE_DAYS,
    };
  },

  async getCheckoutSession(
    actor: AuthenticatedActor,
    checkoutSessionId: string
  ): Promise<CheckoutSessionView> {
    const now = new Date();
    await this.expireStaleCheckouts(now);

    const row = await prisma.checkoutSession.findUnique({
      where: { id: checkoutSessionId },
      include: CHECKOUT_SESSION_INCLUDE,
    });

    if (!row) {
      throw new DomainError("CHECKOUT_NOT_FOUND", "Checkout session not found.", 404);
    }

    assertOwnerOrRole(actor, row.customerId, [UserRole.ADMIN]);

    const views = await buildCheckoutSessionViews([row], now);
    const view = views[0];
    if (!view) {
      throw new DomainError("CHECKOUT_NOT_FOUND", "Checkout session not found.", 404);
    }
    return view;
  },

  async createCheckoutSession(
    actor: AuthenticatedActor,
    input: { addressId: string; idempotencyKey: string },
    meta?: RequestAuditMeta
  ): Promise<{ session: CheckoutSessionView; idempotentReplay: boolean }> {
    if (actor.role !== UserRole.CUSTOMER) {
      throw new AuthorizationError(
        "FORBIDDEN",
        "Only customer accounts can initiate medicine checkouts.",
        403
      );
    }

    const now = new Date();
    const env = getEnv();

    // Release expired reservations first so their held stock becomes available immediately.
    await this.expireStaleCheckouts(now, meta);

    // Fast path idempotency replay check before locking
    const existingPreCheck = await prisma.checkoutSession.findUnique({
      where: {
        customerId_idempotencyKey: {
          customerId: actor.userId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      include: CHECKOUT_SESSION_INCLUDE,
    });

    if (existingPreCheck) {
      const views = await buildCheckoutSessionViews([existingPreCheck], now);
      if (views[0]) {
        return { session: views[0], idempotentReplay: true };
      }
    }

    let rejectionAudit: { code: string; message: string; details?: unknown } | null = null;

    try {
      const txResult = await prisma.$transaction(async (tx) => {
        // Load platform settings so updated fees/thresholds/reservation policy govern new checkouts cleanly.
        const platformSettings = await tx.platformSettings.findUnique({
          where: { id: "default" },
        });
        const effectiveReservationMinutes =
          platformSettings?.reservationMinutes ?? env.CHECKOUT_RESERVATION_MINUTES;
        const effectiveMinShelfLifeDays =
          platformSettings?.fefoMinShelfLifeDays ?? env.FEFO_MIN_SHELF_LIFE_DAYS;

        // Lock customer row to serialize concurrent idempotency / Rx consumption from the same account.
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "User" WHERE id = ${actor.userId} FOR UPDATE`);

        // Re-check idempotency inside lock so concurrent retries cannot create duplicates.
        const existingLocked = await tx.checkoutSession.findUnique({
          where: {
            customerId_idempotencyKey: {
              customerId: actor.userId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          select: { id: true },
        });

        if (existingLocked) {
          return { checkoutSessionId: existingLocked.id, idempotentReplay: true as const };
        }

        // Validate delivery address ownership.
        const address = await tx.address.findUnique({
          where: { id: input.addressId },
          select: {
            id: true,
            userId: true,
            label: true,
            recipientName: true,
            phone: true,
            line1: true,
            line2: true,
            landmark: true,
            city: true,
            state: true,
            postalCode: true,
            country: true,
          },
        });

        if (!address) {
          throw new DomainError(
            "ADDRESS_NOT_FOUND",
            "Selected delivery address was not found.",
            404
          );
        }
        if (address.userId !== actor.userId) {
          throw new AuthorizationError(
            "FORBIDDEN",
            "Selected delivery address does not belong to your account.",
            403
          );
        }

        // Load cart and authoritative Medicine records directly inside the transaction.
        const cart = await tx.cart.findUnique({
          where: { userId: actor.userId },
          select: {
            id: true,
            items: {
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
              select: {
                id: true,
                medicineId: true,
                quantity: true,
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
                    mrpPaise: true,
                    requiresPrescription: true,
                    imageUrl: true,
                    isActive: true,
                  },
                },
              },
            },
          },
        });

        if (!cart || cart.items.length === 0) {
          throw new DomainError(
            "CART_EMPTY",
            "Your shopping cart is empty. Add medicines before starting checkout.",
            400
          );
        }

        for (const item of cart.items) {
          if (!item.medicine.isActive) {
            throw new DomainError(
              "MEDICINE_INACTIVE",
              `${item.medicine.name} is no longer available for checkout.`,
              409
            );
          }
          if (
            !Number.isInteger(item.quantity) ||
            item.quantity <= 0 ||
            item.quantity > MAX_CART_ITEM_QUANTITY
          ) {
            throw new DomainError(
              "INVALID_CART_QUANTITY",
              `Quantity for ${item.medicine.name} must be between 1 and ${MAX_CART_ITEM_QUANTITY}.`,
              400
            );
          }
        }

        // Enforce server-side Prescription Gate + remaining approved quantity accounting inside TX.
        const rxCartItems = cart.items.filter((item) => item.medicine.requiresPrescription);
        const rxAllocationsToCreate: Array<{
          approvalId: string;
          prescriptionId: string;
          medicineId: string;
          quantity: number;
        }> = [];
        const matchedPrescriptionIds = new Set<string>();

        if (rxCartItems.length > 0) {
          const allCustomerRx = await tx.prescription.findMany({
            where: { customerId: actor.userId },
            select: {
              id: true,
              status: true,
              expiresAt: true,
              approvedMedicines: {
                select: {
                  medicineId: true,
                  approvedQuantity: true,
                },
              },
            },
          });

          for (const rxItem of rxCartItems) {
            const lockedApprovals = await tx.$queryRaw<LockedApprovalRow[]>(
              Prisma.sql`
                SELECT
                  pma.id,
                  pma."prescriptionId",
                  pma."medicineId",
                  pma."approvedQuantity",
                  rx."expiresAt",
                  rx."referenceCode"
                FROM "PrescriptionMedicineApproval" pma
                INNER JOIN "Prescription" rx ON rx.id = pma."prescriptionId"
                WHERE rx."customerId" = ${actor.userId}
                  AND rx."status" = 'APPROVED'::"PrescriptionStatus"
                  AND rx."expiresAt" > ${now}
                  AND pma."medicineId" = ${rxItem.medicineId}
                ORDER BY rx."reviewedAt" DESC NULLS LAST, pma.id ASC
                FOR UPDATE OF pma
              `
            );

            let selectedApproval: LockedApprovalRow | null = null;
            let bestRemainingQty = 0;

            if (lockedApprovals.length > 0) {
              const approvalIds = lockedApprovals.map((a) => a.id);
              const existingAllocs = await tx.$queryRaw<
                Array<{ approvalId: string; usedQuantity: bigint | number }>
              >(
                Prisma.sql`
                  SELECT
                    "approvalId",
                    COALESCE(SUM("quantity"), 0) AS "usedQuantity"
                  FROM "PrescriptionAllocation"
                  WHERE "approvalId" IN (${Prisma.join(approvalIds)})
                    AND (
                      "status" = 'COMMITTED'::"ReservationStatus"
                      OR ("status" = 'ACTIVE'::"ReservationStatus" AND "expiresAt" > ${now})
                    )
                  GROUP BY "approvalId"
                `
              );

              const usedMap = new Map<string, number>();
              for (const row of existingAllocs) {
                usedMap.set(row.approvalId, Number(row.usedQuantity));
              }

              for (const candidate of lockedApprovals) {
                const used = usedMap.get(candidate.id) ?? 0;
                const remaining = Math.max(0, candidate.approvedQuantity - used);
                if (remaining > bestRemainingQty) {
                  bestRemainingQty = remaining;
                }
                if (remaining >= rxItem.quantity) {
                  selectedApproval = candidate;
                  break;
                }
              }
            }

            if (!selectedApproval) {
              if (lockedApprovals.length > 0) {
                throw new DomainError(
                  "RX_QUANTITY_EXCEEDED",
                  `Only ${bestRemainingQty} unit(s) remain approved for ${rxItem.medicine.name} across active checkouts/orders (requested ${rxItem.quantity}).`,
                  409,
                  {
                    medicineId: rxItem.medicineId,
                    requestedQuantity: rxItem.quantity,
                    remainingApprovedQuantity: bestRemainingQty,
                  }
                );
              }

              const hasExpired = allCustomerRx.some(
                (rx) =>
                  (rx.status === PrescriptionStatus.EXPIRED ||
                    (rx.status === PrescriptionStatus.APPROVED && rx.expiresAt <= now)) &&
                  rx.approvedMedicines.some((a) => a.medicineId === rxItem.medicineId)
              );

              if (hasExpired) {
                throw new DomainError(
                  "RX_EXPIRED",
                  `Your prescription approval for ${rxItem.medicine.name} has expired. Upload a current prescription for verification.`,
                  409,
                  { medicineId: rxItem.medicineId }
                );
              }

              const onlyRejected =
                allCustomerRx.length > 0 &&
                allCustomerRx.every((rx) => rx.status === PrescriptionStatus.REJECTED);

              if (onlyRejected) {
                throw new DomainError(
                  "RX_REJECTED",
                  `Your submitted prescription was rejected. Upload a clear new prescription before purchasing ${rxItem.medicine.name}.`,
                  409,
                  { medicineId: rxItem.medicineId }
                );
              }

              throw new DomainError(
                "RX_APPROVAL_REQUIRED",
                `Pharmacist prescription approval is required for ${rxItem.medicine.name} before checkout.`,
                409,
                { medicineId: rxItem.medicineId }
              );
            }

            matchedPrescriptionIds.add(selectedApproval.prescriptionId);
            rxAllocationsToCreate.push({
              approvalId: selectedApproval.id,
              prescriptionId: selectedApproval.prescriptionId,
              medicineId: rxItem.medicineId,
              quantity: rxItem.quantity,
            });
          }
        }

        // Lock eligible InventoryBatch rows in deterministic order across all cart medicines
        // to prevent deadlocks and concurrent overselling.
        const sortedMedicineIds = Array.from(
          new Set(cart.items.map((item) => item.medicineId))
        ).sort();
        const lockedBatches = await tx.$queryRaw<LockedBatchRow[]>(
          Prisma.sql`
            SELECT
              id,
              "medicineId",
              "batchNumber",
              "quantityAvailable",
              "quantityReserved",
              "expiryDate",
              "isActive",
              "isQuarantined",
              "isRecalled"
            FROM "InventoryBatch"
            WHERE "medicineId" IN (${Prisma.join(sortedMedicineIds)})
            ORDER BY "medicineId" ASC, "expiryDate" ASC, id ASC
            FOR UPDATE
          `
        );

        const batchesByMed = new Map<string, LockedBatchRow[]>();
        for (const batch of lockedBatches) {
          const list = batchesByMed.get(batch.medicineId) ?? [];
          list.push(batch);
          batchesByMed.set(batch.medicineId, list);
        }

        const itemAllocations: Array<{
          cartItem: (typeof cart.items)[number];
          batchAllocations: Array<{ batchId: string; batchNumber: string; quantity: number }>;
        }> = [];

        for (const cartItem of cart.items) {
          const allocation = allocateFefoBatches(
            cartItem.medicineId,
            cartItem.quantity,
            batchesByMed.get(cartItem.medicineId) ?? [],
            { now, minShelfLifeDays: effectiveMinShelfLifeDays }
          );

          if (!allocation.ok) {
            throw new DomainError(
              allocation.code,
              allocation.totalAvailable === 0
                ? `${cartItem.medicine.name} has no eligible non-expired stock remaining (minimum ${effectiveMinShelfLifeDays} days shelf life required).`
                : `Only ${allocation.totalAvailable} eligible unit(s) available for ${cartItem.medicine.name} (requested ${allocation.requestedQuantity}).`,
              409,
              {
                medicineId: cartItem.medicineId,
                requestedQuantity: allocation.requestedQuantity,
                availableQuantity: allocation.totalAvailable,
              }
            );
          }

          itemAllocations.push({
            cartItem,
            batchAllocations: allocation.allocations.map((a) => ({
              batchId: a.batchId,
              batchNumber: a.batchNumber,
              quantity: a.quantity,
            })),
          });
        }

        // Reserve allocated batch quantities atomically inside the lock.
        for (const itemAlloc of itemAllocations) {
          for (const bAlloc of itemAlloc.batchAllocations) {
            const minCutoff = getFefoMinExpiryCutoff(now, effectiveMinShelfLifeDays);
            const updatedRows = await tx.$executeRaw(
              Prisma.sql`
                UPDATE "InventoryBatch"
                SET "quantityReserved" = "quantityReserved" + ${bAlloc.quantity}
                WHERE id = ${bAlloc.batchId}
                  AND "isActive" = true
                  AND "isQuarantined" = false
                  AND "isRecalled" = false
                  AND "expiryDate" > ${minCutoff}
                  AND ("quantityAvailable" - "quantityReserved") >= ${bAlloc.quantity}
              `
            );

            if (updatedRows !== 1) {
              throw new DomainError(
                "INSUFFICIENT_STOCK",
                `Concurrent inventory change prevented reserving ${itemAlloc.cartItem.medicine.name}.`,
                409
              );
            }
          }
        }

        // Compute authoritative integer-paise totals exclusively from database prices + active platform settings.
        const pricing = calculateServerCheckoutPricing(
          cart.items.map((item) => ({
            medicineId: item.medicineId,
            quantity: item.quantity,
            unitPricePaise: item.medicine.pricePaise,
          })),
          platformSettings
            ? {
                deliveryFeePaise: platformSettings.deliveryFeePaise,
                freeDeliveryThresholdPaise: platformSettings.freeDeliveryThresholdPaise,
              }
            : undefined
        );

        const expiresAt = new Date(now.getTime() + effectiveReservationMinutes * 60_000);

        const addressSnapshot: CheckoutAddressSnapshot = {
          addressId: address.id,
          label: address.label,
          recipientName: address.recipientName,
          phone: address.phone,
          line1: address.line1,
          line2: address.line2,
          landmark: address.landmark,
          city: address.city,
          state: address.state,
          postalCode: address.postalCode,
          country: address.country,
        };

        const prescriptionIds = Array.from(matchedPrescriptionIds);
        const primaryPrescriptionId = prescriptionIds[0] ?? null;

        const checkoutSession = await tx.checkoutSession.create({
          data: {
            checkoutNumber: generateReferenceCode("CHK"),
            customerId: actor.userId,
            idempotencyKey: input.idempotencyKey,
            status: CheckoutStatus.READY_FOR_PAYMENT,
            addressId: address.id,
            addressSnapshot: addressSnapshot as unknown as Prisma.InputJsonValue,
            requiresPrescription: rxCartItems.length > 0,
            prescriptionIds: prescriptionIds as Prisma.InputJsonValue,
            currency: pricing.currency,
            subtotalPaise: pricing.subtotalPaise,
            deliveryFeePaise: pricing.deliveryFeePaise,
            discountPaise: pricing.discountPaise,
            taxPaise: pricing.taxPaise,
            totalPaise: pricing.totalPaise,
            expiresAt,
          },
          select: { id: true },
        });

        const stockReservation = await tx.stockReservation.create({
          data: {
            checkoutSessionId: checkoutSession.id,
            customerId: actor.userId,
            status: ReservationStatus.ACTIVE,
            expiresAt,
          },
          select: { id: true },
        });

        const reservationItemsData = itemAllocations.flatMap((entry) =>
          entry.batchAllocations.map((bAlloc) => ({
            reservationId: stockReservation.id,
            batchId: bAlloc.batchId,
            medicineId: entry.cartItem.medicineId,
            quantity: bAlloc.quantity,
            unitPricePaise: entry.cartItem.medicine.pricePaise,
          }))
        );

        await tx.stockReservationItem.createMany({
          data: reservationItemsData,
        });

        if (rxAllocationsToCreate.length > 0) {
          await tx.prescriptionAllocation.createMany({
            data: rxAllocationsToCreate.map((alloc) => ({
              approvalId: alloc.approvalId,
              checkoutSessionId: checkoutSession.id,
              prescriptionId: alloc.prescriptionId,
              medicineId: alloc.medicineId,
              customerId: actor.userId,
              quantity: alloc.quantity,
              status: ReservationStatus.ACTIVE,
              expiresAt,
            })),
          });
        }

        const order = await tx.order.create({
          data: {
            orderNumber: generateReferenceCode("ORD"),
            customerId: actor.userId,
            checkoutSessionId: checkoutSession.id,
            stockReservationId: stockReservation.id,
            addressSnapshot: addressSnapshot as unknown as Prisma.InputJsonValue,
            requiresPrescription: rxCartItems.length > 0,
            prescriptionId: primaryPrescriptionId,
            prescriptionIds: prescriptionIds as Prisma.InputJsonValue,
            status: OrderStatus.PENDING_PAYMENT,
            subtotalPaise: pricing.subtotalPaise,
            deliveryFeePaise: pricing.deliveryFeePaise,
            discountPaise: pricing.discountPaise,
            taxPaise: pricing.taxPaise,
            totalPaise: pricing.totalPaise,
            deliveryPinHash: null,
            expiresAt,
          },
          select: { id: true },
        });

        await tx.orderItem.createMany({
          data: itemAllocations.flatMap((entry) =>
            entry.batchAllocations.map((bAlloc) => ({
              orderId: order.id,
              medicineId: entry.cartItem.medicineId,
              batchId: bAlloc.batchId,
              medicineSnapshot: {
                id: entry.cartItem.medicine.id,
                name: entry.cartItem.medicine.name,
                slug: entry.cartItem.medicine.slug,
                genericName: entry.cartItem.medicine.genericName,
                manufacturer: entry.cartItem.medicine.manufacturer,
                form: entry.cartItem.medicine.form,
                strength: entry.cartItem.medicine.strength,
                packSize: entry.cartItem.medicine.packSize,
                batchNumber: bAlloc.batchNumber,
              } as Prisma.InputJsonValue,
              requiresPrescriptionSnapshot: entry.cartItem.medicine.requiresPrescription,
              quantity: bAlloc.quantity,
              unitPricePaise: entry.cartItem.medicine.pricePaise,
              lineTotalPaise: bAlloc.quantity * entry.cartItem.medicine.pricePaise,
            }))
          ),
        });

        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: null,
            toStatus: OrderStatus.PENDING_PAYMENT,
            changedById: actor.userId,
            actorRole: actor.role,
            note: "Foundational order created with FEFO temporary stock reservation.",
          },
        });

        return {
          checkoutSessionId: checkoutSession.id,
          stockReservationId: stockReservation.id,
          orderId: order.id,
          totalPaise: pricing.totalPaise,
          reservedUnits: reservationItemsData.reduce((s, r) => s + r.quantity, 0),
          batchCount: reservationItemsData.length,
          idempotentReplay: false as const,
        };
      });

      const createdRow = await prisma.checkoutSession.findUniqueOrThrow({
        where: { id: txResult.checkoutSessionId },
        include: CHECKOUT_SESSION_INCLUDE,
      });

      const [sessionView] = await buildCheckoutSessionViews([createdRow], now);
      if (!sessionView) {
        throw new DomainError("CHECKOUT_LOAD_FAILED", "Failed to load checkout session.", 500);
      }

      if (!txResult.idempotentReplay) {
        await recordAuditLog({
          actorId: actor.userId,
          actorRole: actor.role,
          action: "CHECKOUT_SESSION_CREATED",
          entityType: "CheckoutSession",
          entityId: sessionView.id,
          metadata: {
            checkoutNumber: sessionView.checkoutNumber,
            orderId: txResult.orderId,
            totalPaise: txResult.totalPaise,
            requiresPrescription: sessionView.requiresPrescription,
            prescriptionIds: sessionView.prescriptionIds,
          },
          ipAddress: meta?.ipAddress ?? null,
          userAgent: meta?.userAgent ?? null,
        });

        await recordAuditLog({
          actorId: actor.userId,
          actorRole: actor.role,
          action: "STOCK_RESERVED",
          entityType: "StockReservation",
          entityId: txResult.stockReservationId,
          metadata: {
            checkoutSessionId: sessionView.id,
            reservedUnits: txResult.reservedUnits,
            batchAllocations: txResult.batchCount,
            expiresAt: sessionView.expiresAt,
          },
          ipAddress: meta?.ipAddress ?? null,
          userAgent: meta?.userAgent ?? null,
        });
      }

      return { session: sessionView, idempotentReplay: txResult.idempotentReplay };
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
          action: "CHECKOUT_VALIDATION_REJECTED",
          entityType: "CheckoutSession",
          entityId: input.addressId,
          metadata: rejectionAudit as Prisma.InputJsonValue,
          ipAddress: meta?.ipAddress ?? null,
          userAgent: meta?.userAgent ?? null,
        });
      }
      throw err;
    }
  },

  async cancelCheckoutSession(
    actor: AuthenticatedActor,
    checkoutSessionId: string,
    reason?: string,
    meta?: RequestAuditMeta
  ): Promise<{ session: CheckoutSessionView; releasedUnits: number; alreadyClosed: boolean }> {
    const now = new Date();
    const cleanReason = reason?.trim() || "Cancelled by customer before payment.";

    const preCheck = await prisma.checkoutSession.findUnique({
      where: { id: checkoutSessionId },
      select: { id: true, customerId: true },
    });

    if (!preCheck) {
      throw new DomainError("CHECKOUT_NOT_FOUND", "Checkout session not found.", 404);
    }

    assertOwnerOrRole(actor, preCheck.customerId, [UserRole.ADMIN]);

    const txOutcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; status: CheckoutStatus; customerId: string }>
      >(
        Prisma.sql`
          SELECT id, status, "customerId"
          FROM "CheckoutSession"
          WHERE id = ${checkoutSessionId}
          FOR UPDATE
        `
      );

      const sessionRow = locked[0];
      if (!sessionRow) {
        throw new DomainError("CHECKOUT_NOT_FOUND", "Checkout session not found.", 404);
      }

      if (sessionRow.status === CheckoutStatus.COMPLETED) {
        throw new DomainError(
          "CHECKOUT_ALREADY_COMPLETED",
          "Completed checkouts cannot be cancelled here.",
          409
        );
      }

      if (
        sessionRow.status === CheckoutStatus.CANCELLED ||
        sessionRow.status === CheckoutStatus.EXPIRED
      ) {
        return { releasedUnits: 0, alreadyClosed: true, reservationId: null as string | null };
      }

      const reservationRows = await tx.$queryRaw<Array<{ id: string; status: ReservationStatus }>>(
        Prisma.sql`
          SELECT id, status
          FROM "StockReservation"
          WHERE "checkoutSessionId" = ${checkoutSessionId}
          FOR UPDATE
        `
      );

      let releasedUnits = 0;
      let reservationId: string | null = null;
      const reservation = reservationRows[0];

      if (reservation && reservation.status === ReservationStatus.ACTIVE) {
        reservationId = reservation.id;
        const items = await tx.stockReservationItem.findMany({
          where: { reservationId: reservation.id },
          select: { batchId: true, quantity: true },
        });

        releasedUnits = await releaseBatchesInDeterministicOrderTx(tx, items);

        await tx.stockReservation.update({
          where: { id: reservation.id },
          data: {
            status: ReservationStatus.RELEASED,
            releasedAt: now,
          },
        });
      }

      await tx.prescriptionAllocation.updateMany({
        where: {
          checkoutSessionId,
          status: ReservationStatus.ACTIVE,
        },
        data: {
          status: ReservationStatus.RELEASED,
          releasedAt: now,
        },
      });

      await tx.checkoutSession.update({
        where: { id: checkoutSessionId },
        data: {
          status: CheckoutStatus.CANCELLED,
          cancelledAt: now,
          failureReason: cleanReason,
        },
      });

      const order = await tx.order.findUnique({
        where: { checkoutSessionId },
        select: { id: true, status: true },
      });

      if (
        order &&
        (order.status === OrderStatus.PENDING_PAYMENT ||
          order.status === OrderStatus.READY_FOR_PAYMENT ||
          order.status === OrderStatus.AWAITING_PRESCRIPTION_APPROVAL)
      ) {
        assertValidOrderTransition(order.status, OrderStatus.CANCELLED);
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.CANCELLED,
            cancelledAt: now,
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
      }

      return { releasedUnits, alreadyClosed: false, reservationId };
    });

    if (!txOutcome.alreadyClosed) {
      await recordAuditLog({
        actorId: actor.userId,
        actorRole: actor.role,
        action: "CHECKOUT_CANCELLED",
        entityType: "CheckoutSession",
        entityId: checkoutSessionId,
        metadata: {
          reason: cleanReason,
          releasedUnits: txOutcome.releasedUnits,
        },
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
      });

      if (txOutcome.reservationId) {
        await recordAuditLog({
          actorId: actor.userId,
          actorRole: actor.role,
          action: "STOCK_RELEASED",
          entityType: "StockReservation",
          entityId: txOutcome.reservationId,
          metadata: {
            reason: "CHECKOUT_CANCELLED",
            checkoutSessionId,
            releasedUnits: txOutcome.releasedUnits,
          },
          ipAddress: meta?.ipAddress ?? null,
          userAgent: meta?.userAgent ?? null,
        });
      }
    }

    const updated = await prisma.checkoutSession.findUniqueOrThrow({
      where: { id: checkoutSessionId },
      include: CHECKOUT_SESSION_INCLUDE,
    });
    const [sessionView] = await buildCheckoutSessionViews([updated], now);
    if (!sessionView) {
      throw new DomainError("CHECKOUT_NOT_FOUND", "Checkout session not found.", 404);
    }

    return {
      session: sessionView,
      releasedUnits: txOutcome.releasedUnits,
      alreadyClosed: txOutcome.alreadyClosed,
    };
  },
};
