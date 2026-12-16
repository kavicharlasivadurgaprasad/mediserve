import crypto from "node:crypto";
import {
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
import { clearSyncTask, getDeliveryAlertsSyncKey } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import {
  assertValidDeliveryTransition,
  assertValidOrderTransition,
} from "@/lib/domain/order-state-machine";
import { AuthorizationError, type AuthenticatedActor } from "@/lib/rbac";
import {
  deductPhysicalInventoryOnceOnDispatchTx,
  orderServerService,
} from "@/services/order.server";
import type { RequestAuditMeta } from "@/services/checkout.server";
import type { OrderDetailView } from "@/types/orders";

export const deliveryServerService = {
  /**
   * Assigns a verified DELIVERY_PARTNER to an order's foundational Delivery record.
   * Authorized exclusively for ADMIN.
   */
  async assignDeliveryPartner(
    actor: AuthenticatedActor,
    orderId: string,
    input: { partnerId: string; note?: string },
    meta?: RequestAuditMeta
  ): Promise<OrderDetailView> {
    if (actor.role !== UserRole.ADMIN) {
      throw new AuthorizationError(
        "FORBIDDEN",
        "Only administrators can assign delivery partners.",
        403
      );
    }

    const now = new Date();
    const note = input.note?.trim() || "Assigned delivery partner.";

    const previousPartnerId = await prisma.$transaction(async (tx) => {
      const partner = await tx.user.findUnique({
        where: { id: input.partnerId },
        select: { id: true, role: true, isActive: true, name: true },
      });

      if (!partner || !partner.isActive || partner.role !== UserRole.DELIVERY_PARTNER) {
        throw new DomainError(
          "INVALID_DELIVERY_PARTNER",
          "Target user must be an active Delivery Partner account.",
          400
        );
      }

      const orderRows = await tx.$queryRaw<
        Array<{
          id: string;
          status: OrderStatus;
          requiresPrescription: boolean;
          prescriptionId: string | null;
        }>
      >(
        Prisma.sql`
          SELECT id, status, "requiresPrescription", "prescriptionId"
          FROM "Order"
          WHERE id = ${orderId}
          FOR UPDATE
        `
      );
      const lockedOrder = orderRows[0];
      if (!lockedOrder) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }
      if (
        lockedOrder.status !== OrderStatus.READY_FOR_DISPATCH &&
        lockedOrder.status !== OrderStatus.ASSIGNED_FOR_DELIVERY
      ) {
        throw new DomainError(
          "ORDER_NOT_DISPATCH_READY",
          `Order must be READY_FOR_DISPATCH before partner assignment (current status: ${lockedOrder.status}).`,
          409
        );
      }

      if (lockedOrder.requiresPrescription && lockedOrder.prescriptionId) {
        const rx = await tx.prescription.findUnique({
          where: { id: lockedOrder.prescriptionId },
          select: { status: true, expiresAt: true },
        });
        if (!rx || rx.status !== PrescriptionStatus.APPROVED || rx.expiresAt <= now) {
          throw new DomainError(
            "RX_INVALIDATED_AT_ASSIGNMENT",
            "Cannot assign delivery partner: linked prescription approval is expired or revoked.",
            409
          );
        }
      }

      const deliveryRows = await tx.$queryRaw<
        Array<{ id: string; status: DeliveryStatus; orderId: string; partnerId: string | null }>
      >(
        Prisma.sql`
          SELECT id, status, "orderId", "partnerId"
          FROM "Delivery"
          WHERE "orderId" = ${orderId}
          FOR UPDATE
        `
      );
      const delivery = deliveryRows[0];
      if (!delivery) {
        throw new DomainError(
          "DELIVERY_NOT_FOUND",
          "Delivery record not found for this order.",
          404
        );
      }

      if (
        delivery.status !== DeliveryStatus.PENDING_ASSIGNMENT &&
        delivery.status !== DeliveryStatus.ASSIGNED &&
        delivery.status !== DeliveryStatus.ACCEPTED
      ) {
        throw new DomainError(
          "DELIVERY_ALREADY_DISPATCHED",
          `Cannot reassign delivery currently in ${delivery.status} state.`,
          409
        );
      }

      const previousPartnerId = delivery.partnerId;
      const nextStatus = DeliveryStatus.ASSIGNED;
      if (delivery.status === DeliveryStatus.PENDING_ASSIGNMENT) {
        assertValidDeliveryTransition(delivery.status, nextStatus);
      }

      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          partnerId: partner.id,
          assignedById: actor.userId,
          status: nextStatus,
          assignedAt: now,
          acceptedAt: null,
          declineReason: null,
          declinedAt: null,
          deliveryNotes: note,
        },
      });

      if (
        lockedOrder.status === OrderStatus.ASSIGNED_FOR_DELIVERY &&
        previousPartnerId !== partner.id
      ) {
        assertValidOrderTransition(lockedOrder.status, OrderStatus.READY_FOR_DISPATCH);
        await tx.order.update({
          where: { id: lockedOrder.id },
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
            orderId: lockedOrder.id,
            fromStatus: OrderStatus.ASSIGNED_FOR_DELIVERY,
            toStatus: OrderStatus.READY_FOR_DISPATCH,
            changedById: actor.userId,
            actorRole: actor.role,
            note: `Reassigned to delivery partner ${partner.name}`,
          },
        });
      } else {
        await tx.order.update({
          where: { id: lockedOrder.id },
          data: {
            deliveryPinHash: null,
            deliveryPinEncrypted: null,
            deliveryPinExpiresAt: null,
            deliveryPinConsumedAt: null,
            deliveryPinAttempts: 0,
            deliveryPinLockedUntil: null,
          },
        });
      }

      await tx.deliveryStatusHistory.create({
        data: {
          deliveryId: delivery.id,
          fromStatus: delivery.status,
          toStatus: nextStatus,
          changedById: actor.userId,
          actorRole: actor.role,
          note: `${note} (${partner.name})`,
        },
      });

      const orderSummary = await tx.order.findUnique({
        where: { id: lockedOrder.id },
        select: { orderNumber: true },
      });

      if (previousPartnerId && previousPartnerId !== partner.id) {
        await tx.staffNotification.upsert({
          where: {
            eventKey: `delivery-partner:${previousPartnerId}:${lockedOrder.id}:reassigned`,
          },
          update: {
            severity: "WARNING",
            title: "Assignment Reassigned",
            message: `Order ${orderSummary?.orderNumber ?? lockedOrder.id} was reassigned to another partner.`,
            href: "/delivery/assigned",
          },
          create: {
            eventKey: `delivery-partner:${previousPartnerId}:${lockedOrder.id}:reassigned`,
            audienceRole: UserRole.DELIVERY_PARTNER,
            type: "DELIVERY_REASSIGNED",
            severity: "WARNING",
            title: "Assignment Reassigned",
            message: `Order ${orderSummary?.orderNumber ?? lockedOrder.id} was reassigned to another partner.`,
            entityType: "Order",
            entityId: lockedOrder.id,
            href: "/delivery/assigned",
          },
        });
      }

      await tx.staffNotification.upsert({
        where: {
          eventKey: `delivery-partner:${partner.id}:${lockedOrder.id}:assigned`,
        },
        update: {
          severity: "INFO",
          title: "New Delivery Assigned",
          message: `Order ${orderSummary?.orderNumber ?? lockedOrder.id} has been assigned to you.`,
          href: `/delivery/orders/${lockedOrder.id}`,
        },
        create: {
          eventKey: `delivery-partner:${partner.id}:${lockedOrder.id}:assigned`,
          audienceRole: UserRole.DELIVERY_PARTNER,
          type: "DELIVERY_ASSIGNED",
          severity: "INFO",
          title: "New Delivery Assigned",
          message: `Order ${orderSummary?.orderNumber ?? lockedOrder.id} has been assigned to you.`,
          entityType: "Order",
          entityId: lockedOrder.id,
          href: `/delivery/orders/${lockedOrder.id}`,
        },
      });

      return previousPartnerId;
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "DELIVERY_PARTNER_ASSIGNED",
      entityType: "Order",
      entityId: orderId,
      metadata: { partnerId: input.partnerId, note },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    clearSyncTask(getDeliveryAlertsSyncKey(input.partnerId));
    if (previousPartnerId && previousPartnerId !== input.partnerId) {
      clearSyncTask(getDeliveryAlertsSyncKey(previousPartnerId));
    }

    return orderServerService.getOrderDetail(actor, orderId);
  },

  /**
   * Advances delivery workflow states cleanly (`ASSIGNED -> ACCEPTED -> PICKED_UP ->
   * OUT_FOR_DELIVERY -> DELIVERED / FAILED / RETURNED`) and keeps Order status synchronized.
   */
  async updateDeliveryStatus(
    actor: AuthenticatedActor,
    orderId: string,
    input: { toStatus: DeliveryStatus; note?: string; failureReason?: string },
    meta?: RequestAuditMeta
  ): Promise<OrderDetailView> {
    if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.DELIVERY_PARTNER) {
      throw new AuthorizationError(
        "FORBIDDEN",
        "Only assigned delivery partners or administrators can update delivery progress.",
        403
      );
    }

    if (
      actor.role === UserRole.DELIVERY_PARTNER &&
      (input.toStatus === DeliveryStatus.DELIVERED || input.toStatus === DeliveryStatus.RETURNED)
    ) {
      throw new AuthorizationError(
        "OTP_VERIFICATION_REQUIRED",
        "Doorstep delivery completion requires customer OTP and exact COD verification.",
        403
      );
    }

    const now = new Date();
    const note = input.note?.trim() || null;

    if (
      (input.toStatus === DeliveryStatus.FAILED ||
        input.toStatus === DeliveryStatus.FAILED_ATTEMPT ||
        input.toStatus === DeliveryStatus.RETURNED) &&
      (!input.failureReason || input.failureReason.trim().length < 3)
    ) {
      throw new DomainError(
        "FAILURE_REASON_REQUIRED",
        "A failure or return reason (minimum 3 characters) is required.",
        400
      );
    }

    await prisma.$transaction(async (tx) => {
      const lockedOrders = await tx.$queryRaw<
        Array<{
          id: string;
          status: OrderStatus;
          requiresPrescription: boolean;
          inventoryDeductedAt: Date | null;
        }>
      >(
        Prisma.sql`
          SELECT id, status, "requiresPrescription", "inventoryDeductedAt"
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
        Array<{ id: string; status: DeliveryStatus; partnerId: string | null }>
      >(
        Prisma.sql`
          SELECT id, status, "partnerId"
          FROM "Delivery"
          WHERE "orderId" = ${order.id}
          FOR UPDATE
        `
      );
      const delivery = lockedDeliveries[0];
      if (!delivery) {
        throw new DomainError("DELIVERY_NOT_FOUND", "Delivery record not found.", 404);
      }

      if (actor.role === UserRole.DELIVERY_PARTNER && delivery.partnerId !== actor.userId) {
        throw new AuthorizationError(
          "FORBIDDEN",
          "You can only update deliveries assigned to your partner account.",
          403
        );
      }

      assertValidDeliveryTransition(delivery.status, input.toStatus);

      let targetOrderStatus: OrderStatus | null = null;
      if (input.toStatus === DeliveryStatus.OUT_FOR_DELIVERY) {
        targetOrderStatus = OrderStatus.OUT_FOR_DELIVERY;
      } else if (input.toStatus === DeliveryStatus.DELIVERED) {
        targetOrderStatus = OrderStatus.DELIVERED;
      } else if (
        input.toStatus === DeliveryStatus.FAILED ||
        input.toStatus === DeliveryStatus.FAILED_ATTEMPT
      ) {
        targetOrderStatus = OrderStatus.DELIVERY_FAILED;
      } else if (input.toStatus === DeliveryStatus.RETURNED) {
        targetOrderStatus = OrderStatus.RETURNED;
      }

      if (targetOrderStatus) {
        assertValidOrderTransition(order.status, targetOrderStatus);
        if (targetOrderStatus === OrderStatus.OUT_FOR_DELIVERY) {
          if (order.requiresPrescription) {
            const fullOrder = await tx.order.findUniqueOrThrow({
              where: { id: order.id },
              select: { prescriptionId: true, prescriptionIds: true, customerId: true },
            });
            const ids = Array.isArray(fullOrder.prescriptionIds)
              ? fullOrder.prescriptionIds.filter((x): x is string => typeof x === "string")
              : [];
            if (fullOrder.prescriptionId && !ids.includes(fullOrder.prescriptionId)) {
              ids.push(fullOrder.prescriptionId);
            }
            const activeCount = await tx.prescription.count({
              where: {
                id: { in: ids },
                customerId: fullOrder.customerId,
                status: "APPROVED",
                expiresAt: { gt: now },
              },
            });
            if (ids.length === 0 || activeCount !== ids.length) {
              throw new DomainError(
                "RX_INVALIDATED_AT_FULFILLMENT",
                "Prescription approval invalidation blocks dispatch.",
                409
              );
            }
          }
          await deductPhysicalInventoryOnceOnDispatchTx(tx, order.id, now);
        }

        await tx.order.update({
          where: { id: order.id },
          data: {
            status: targetOrderStatus,
            ...(targetOrderStatus === OrderStatus.OUT_FOR_DELIVERY ? { dispatchedAt: now } : {}),
            ...(targetOrderStatus === OrderStatus.DELIVERED ? { deliveredAt: now } : {}),
          },
        });

        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: order.status,
            toStatus: targetOrderStatus,
            changedById: actor.userId,
            actorRole: actor.role,
            note: input.failureReason?.trim() ?? note,
          },
        });
      }

      const isPostDispatchFailure =
        input.toStatus === DeliveryStatus.FAILED ||
        input.toStatus === DeliveryStatus.FAILED_ATTEMPT ||
        input.toStatus === DeliveryStatus.RETURNED;

      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          status: input.toStatus,
          ...(input.toStatus === DeliveryStatus.ACCEPTED ? { acceptedAt: now } : {}),
          ...(input.toStatus === DeliveryStatus.PICKED_UP ? { pickedUpAt: now } : {}),
          ...(input.toStatus === DeliveryStatus.OUT_FOR_DELIVERY ? { outForDeliveryAt: now } : {}),
          ...(input.toStatus === DeliveryStatus.DELIVERED ? { deliveredAt: now } : {}),
          ...(input.toStatus === DeliveryStatus.FAILED ||
          input.toStatus === DeliveryStatus.FAILED_ATTEMPT
            ? { failedAt: now, failureReason: input.failureReason?.trim() ?? null }
            : {}),
          ...(input.toStatus === DeliveryStatus.RETURNED
            ? { returnedAt: now, failureReason: input.failureReason?.trim() ?? null }
            : {}),
          // Post-dispatch failures require explicit physical inspection; never auto-restore sellable inventory.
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
          toStatus: input.toStatus,
          changedById: actor.userId,
          actorRole: actor.role,
          note: input.failureReason?.trim() ?? note,
        },
      });

      if (input.toStatus === DeliveryStatus.DELIVERED) {
        const pay = await tx.payment.findUnique({
          where: { orderId: order.id },
          select: { id: true, status: true },
        });
        if (pay && pay.status === PaymentStatus.PENDING) {
          await tx.payment.update({
            where: { id: pay.id },
            data: {
              reconciliationStatus: "PENDING_CASH_COLLECTION",
              reconciliationNotes: "Delivered; awaiting cash collection confirmation.",
            },
          });
        }
      }

      if (isPostDispatchFailure) {
        await tx.payment.updateMany({
          where: { orderId: order.id, status: PaymentStatus.PENDING },
          data: {
            status: PaymentStatus.COLLECTION_FAILED,
            reconciliationStatus: "NO_CASH_COLLECTED_RETURN_INSPECTION",
          },
        });
      }
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "DELIVERY_STATUS_UPDATED",
      entityType: "Order",
      entityId: orderId,
      metadata: {
        toStatus: input.toStatus,
        note,
        failureReason: input.failureReason ?? null,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return orderServerService.getOrderDetail(actor, orderId);
  },

  /**
   * Authorized Cash on Delivery payment collection recording.
   * Strictly rejects customers, non-assigned partners, duplicate collection, and amount mismatches.
   */
  async recordCodCollection(
    actor: AuthenticatedActor,
    orderId: string,
    input: { collectedAmountPaise: number; collectionReference?: string; notes?: string },
    meta?: RequestAuditMeta
  ): Promise<OrderDetailView> {
    if (actor.role !== UserRole.ADMIN) {
      throw new AuthorizationError(
        actor.role === UserRole.DELIVERY_PARTNER ? "OTP_VERIFICATION_REQUIRED" : "FORBIDDEN",
        actor.role === UserRole.DELIVERY_PARTNER
          ? "Delivery partners must verify the customer delivery OTP together with COD collection."
          : "Customers and unauthorized roles cannot record Cash on Delivery collection.",
        403
      );
    }

    const now = new Date();
    const collectionRef =
      input.collectionReference?.trim() ||
      `COD-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const mismatch = await prisma.$transaction(async (tx) => {
      const orderRows = await tx.$queryRaw<
        Array<{ id: string; status: OrderStatus; totalPaise: number }>
      >(Prisma.sql`SELECT id, status, "totalPaise" FROM "Order" WHERE id = ${orderId} FOR UPDATE`);
      const order = orderRows[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }

      if (
        order.status === OrderStatus.CANCELLED ||
        order.status === OrderStatus.CANCELLED_RX_REJECTED ||
        order.status === OrderStatus.EXPIRED ||
        order.status === OrderStatus.RETURNED
      ) {
        throw new DomainError(
          "INVALID_ORDER_STATE_FOR_COLLECTION",
          `Cannot record COD cash collection when order is in ${order.status} status.`,
          409
        );
      }

      const deliveryRows = await tx.$queryRaw<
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
      const delivery = deliveryRows[0];
      if (!delivery) {
        throw new DomainError("DELIVERY_NOT_FOUND", "Delivery record missing.", 404);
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
          "COD cash collection cannot be recorded for non-COD payment methods.",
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
              `Expected ${payment.amountPaise} paise, reported ${input.collectedAmountPaise} paise. ${input.notes ?? ""}`.trim(),
          },
        });
        return { expectedAmountPaise: payment.amountPaise };
      }

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.COLLECTED,
          collectedAmountPaise: input.collectedAmountPaise,
          collectedById: actor.userId,
          collectedAt: now,
          collectionReference: collectionRef,
          reconciliationStatus:
            delivery.status === DeliveryStatus.DELIVERED
              ? "RECONCILED"
              : "AWAITING_DELIVERY_COMPLETION",
          reconciliationNotes: input.notes ?? null,
        },
      });

      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          codCollected: true,
          codCollectedAt: now,
        },
      });

      return null;
    });

    if (mismatch) {
      throw new DomainError(
        "COD_AMOUNT_MISMATCH",
        `Collected amount (${input.collectedAmountPaise} paise) does not match order payable amount (${mismatch.expectedAmountPaise} paise); flagged for reconciliation.`,
        409
      );
    }

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "COD_PAYMENT_COLLECTED",
      entityType: "Order",
      entityId: orderId,
      metadata: {
        collectedAmountPaise: input.collectedAmountPaise,
        collectionReference: collectionRef,
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return orderServerService.getOrderDetail(actor, orderId);
  },

  /**
   * Explicit authorized post-dispatch return inspection workflow.
   * Returned or failed post-dispatch deliveries never automatically return stock;
   * an Admin or Pharmacist must inspect before restocking undamaged non-expired units.
   */
  async inspectReturnedInventory(
    actor: AuthenticatedActor,
    orderId: string,
    input: { decision: "RESTOCK_ELIGIBLE" | "DISCARD_DAMAGED_EXPIRED"; notes: string },
    meta?: RequestAuditMeta
  ): Promise<OrderDetailView> {
    if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.PHARMACIST) {
      throw new AuthorizationError(
        "FORBIDDEN",
        "Only pharmacists or administrators can inspect returned inventory.",
        403
      );
    }

    const now = new Date();
    let restockedUnits = 0;

    await prisma.$transaction(async (tx) => {
      const orderRows = await tx.$queryRaw<
        Array<{ id: string; status: OrderStatus; inventoryDeductedAt: Date | null }>
      >(
        Prisma.sql`SELECT id, status, "inventoryDeductedAt" FROM "Order" WHERE id = ${orderId} FOR UPDATE`
      );
      const order = orderRows[0];
      if (!order) {
        throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
      }

      if (order.status !== OrderStatus.DELIVERY_FAILED && order.status !== OrderStatus.RETURNED) {
        throw new DomainError(
          "INVALID_RETURN_INSPECTION_STATE",
          "Return inspection is permitted only for DELIVERY_FAILED or RETURNED orders.",
          409
        );
      }

      const deliveryRows = await tx.$queryRaw<
        Array<{ id: string; returnInspectionStatus: string | null }>
      >(
        Prisma.sql`SELECT id, "returnInspectionStatus" FROM "Delivery" WHERE "orderId" = ${order.id} FOR UPDATE`
      );
      const delivery = deliveryRows[0];
      if (!delivery || delivery.returnInspectionStatus !== "PENDING_INSPECTION") {
        throw new DomainError(
          "RETURN_INSPECTION_ALREADY_COMPLETED",
          "No pending return inventory inspection exists for this order.",
          409
        );
      }

      if (input.decision === "RESTOCK_ELIGIBLE" && order.inventoryDeductedAt !== null) {
        const items = await tx.orderItem.findMany({
          where: { orderId: order.id },
          select: { batchId: true, quantity: true },
        });
        const batchIds = Array.from(
          new Set(items.map((i) => i.batchId).filter((b): b is string => Boolean(b)))
        ).sort();

        if (batchIds.length > 0) {
          const batches = await tx.$queryRaw<
            Array<{
              id: string;
              medicineId: string;
              quantityAvailable: number;
              expiryDate: Date;
              isActive: boolean;
              isQuarantined: boolean;
              isRecalled: boolean;
            }>
          >(
            Prisma.sql`
              SELECT id, "medicineId", "quantityAvailable", "expiryDate", "isActive", "isQuarantined", "isRecalled"
              FROM "InventoryBatch"
              WHERE id IN (${Prisma.join(batchIds)})
              ORDER BY id ASC
              FOR UPDATE
            `
          );

          const batchMap = new Map(batches.map((b) => [b.id, b]));
          for (const item of items) {
            if (!item.batchId) continue;
            const b = batchMap.get(item.batchId);
            if (!b || !b.isActive || b.isQuarantined || b.isRecalled || b.expiryDate <= now) {
              throw new DomainError(
                "RETURNED_BATCH_INELIGIBLE_FOR_RESTOCK",
                "Expired, quarantined, or recalled batches cannot be returned to sellable stock.",
                409
              );
            }
            await tx.$executeRaw(
              Prisma.sql`
                UPDATE "InventoryBatch"
                SET "quantityAvailable" = "quantityAvailable" + ${item.quantity}
                WHERE id = ${b.id}
              `
            );
            await tx.inventoryMovement.create({
              data: {
                batchId: b.id,
                medicineId: b.medicineId,
                movementType: InventoryMovementType.AUTHORIZED_RETURN_RESTOCK,
                previousQuantity: b.quantityAvailable,
                quantityChange: item.quantity,
                resultingQuantity: b.quantityAvailable + item.quantity,
                reason: input.notes,
                referenceType: "Order",
                referenceId: order.id,
                actorId: actor.userId,
                actorRole: actor.role,
              },
            });
            b.quantityAvailable += item.quantity;
            restockedUnits += item.quantity;
          }
        }
      }

      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          returnInspectionRequired: false,
          returnInspectionStatus:
            input.decision === "RESTOCK_ELIGIBLE" ? "INSPECTED_RESTOCKED" : "INSPECTED_DISCARDED",
          deliveryNotes: input.notes,
        },
      });
    });

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "RETURNED_INVENTORY_INSPECTED",
      entityType: "Order",
      entityId: orderId,
      metadata: { decision: input.decision, restockedUnits, notes: input.notes },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return orderServerService.getOrderDetail(actor, orderId);
  },
};
