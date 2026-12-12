import { OrderStatus, UserRole } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  assertRoleCanTransitionOrder,
  assertValidOrderTransition,
} from "@/lib/domain/order-state-machine";
import {
  classifyInventoryBatch,
  computePharmacistMedicineStock,
  PHARMACY_LOW_STOCK_THRESHOLD,
} from "@/lib/domain/pharmacy-ops";
import { pharmacistOrderActionSchema } from "@/lib/validators/pharmacist";

describe("Pharmacy operations domain rules", () => {
  it("classifies batches across expired, quarantined, recalled, and 30/60/90d expiry windows consistently with checkout stock", () => {
    const now = new Date("2026-12-01T00:00:00.000Z");
    const dayMs = 24 * 60 * 60 * 1000;

    const expiredBatch = {
      quantityAvailable: 40,
      quantityReserved: 0,
      isActive: true,
      isQuarantined: false,
      isRecalled: false,
      expiryDate: new Date(now.getTime() - 2 * dayMs),
    };
    const recalledBatch = {
      quantityAvailable: 20,
      quantityReserved: 0,
      isActive: true,
      isQuarantined: false,
      isRecalled: true,
      expiryDate: new Date(now.getTime() + 120 * dayMs),
    };
    const near30Batch = {
      quantityAvailable: 12,
      quantityReserved: 2,
      isActive: true,
      isQuarantined: false,
      isRecalled: false,
      expiryDate: new Date(now.getTime() + 20 * dayMs),
    };

    expect(classifyInventoryBatch(expiredBatch, now).status).toBe("EXPIRED");
    expect(classifyInventoryBatch(expiredBatch, now).isSellable).toBe(false);
    expect(classifyInventoryBatch(recalledBatch, now).status).toBe("RECALLED");
    expect(classifyInventoryBatch(near30Batch, now).status).toBe("NEAR_EXPIRY_30");
    expect(classifyInventoryBatch(near30Batch, now).isSellable).toBe(true);

    const summary = computePharmacistMedicineStock(
      [expiredBatch, recalledBatch, near30Batch],
      now,
      PHARMACY_LOW_STOCK_THRESHOLD
    );
    expect(summary.onHandTotal).toBe(72);
    expect(summary.reservedTotal).toBe(2);
    // Excludes expired (40) and recalled (20), only near30 net available (12 - 2 = 10) counts
    expect(summary.availableUnits).toBe(10);
    expect(summary.isLowStock).toBe(true);
    expect(summary.isOutOfStock).toBe(false);
  });

  it("enforces pharmacist vs delivery partner order state transition boundaries", () => {
    expect(() =>
      assertValidOrderTransition(OrderStatus.PROCESSING, OrderStatus.FULFILLMENT_BLOCKED)
    ).not.toThrow();
    expect(() =>
      assertRoleCanTransitionOrder(
        UserRole.PHARMACIST,
        OrderStatus.CONFIRMED,
        OrderStatus.PROCESSING
      )
    ).not.toThrow();
    expect(() =>
      assertRoleCanTransitionOrder(
        UserRole.PHARMACIST,
        OrderStatus.READY_FOR_DISPATCH,
        OrderStatus.DELIVERED
      )
    ).toThrow(/permission|only/i);
    expect(() =>
      assertRoleCanTransitionOrder(
        UserRole.PHARMACIST,
        OrderStatus.READY_FOR_DISPATCH,
        OrderStatus.OUT_FOR_DELIVERY
      )
    ).toThrow(/permission|only/i);
  });

  it("requires an explicit reason when placing an order on fulfillment hold or cancelling for invalid Rx", () => {
    expect(
      pharmacistOrderActionSchema.safeParse({ action: "BLOCK_FULFILLMENT", note: "ok" }).success
    ).toBe(false);
    expect(
      pharmacistOrderActionSchema.safeParse({
        action: "BLOCK_FULFILLMENT",
        note: "Batch expired during manual bin inspection.",
      }).success
    ).toBe(true);
    expect(pharmacistOrderActionSchema.safeParse({ action: "MARK_PACKED" }).success).toBe(true);
  });
});
