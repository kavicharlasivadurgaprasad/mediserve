import { OrderStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { calculateServerCheckoutPricing } from "@/lib/domain/checkout-pricing";
import { allocateFefoBatches, getFefoMinExpiryCutoff } from "@/lib/domain/fefo";
import { assertValidOrderTransition } from "@/lib/domain/order-state-machine";
import { FREE_DELIVERY_THRESHOLD_PAISE, STANDARD_DELIVERY_FEE_PAISE } from "@/lib/domain/pricing";
import { createCheckoutRequestSchema, idempotencyKeySchema } from "@/lib/validators/checkout";

describe("FEFO allocation, checkout pricing, order state machine, and validators", () => {
  const fixedNow = new Date("2026-12-10T00:00:00.000Z");

  it("allocates strictly earliest non-expired batch when single batch suffices (FEFO)", () => {
    const result = allocateFefoBatches(
      "med-1",
      3,
      [
        {
          id: "b-later",
          medicineId: "med-1",
          batchNumber: "B-LATER",
          quantityAvailable: 10,
          quantityReserved: 0,
          expiryDate: new Date("2028-06-01T00:00:00.000Z"),
        },
        {
          id: "b-expired",
          medicineId: "med-1",
          batchNumber: "B-EXPIRED",
          quantityAvailable: 50,
          quantityReserved: 0,
          expiryDate: new Date("2026-12-01T00:00:00.000Z"),
        },
        {
          id: "b-earliest-valid",
          medicineId: "med-1",
          batchNumber: "B-EARLIEST",
          quantityAvailable: 5,
          quantityReserved: 1,
          expiryDate: new Date("2027-02-01T00:00:00.000Z"),
        },
      ],
      { now: fixedNow, minShelfLifeDays: 7 }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.totalAvailable).toBe(14);
    expect(result.allocations).toHaveLength(1);
    expect(result.allocations[0]).toMatchObject({
      batchId: "b-earliest-valid",
      batchNumber: "B-EARLIEST",
      quantity: 3,
    });
  });

  it("spans across multiple FEFO batches and breaks equal expiry ties deterministically by id", () => {
    const sharedExpiry = new Date("2027-04-15T00:00:00.000Z");
    const result = allocateFefoBatches(
      "med-1",
      6,
      [
        {
          id: "b-tie-z",
          medicineId: "med-1",
          batchNumber: "B-TIE-Z",
          quantityAvailable: 5,
          quantityReserved: 0,
          expiryDate: sharedExpiry,
        },
        {
          id: "b-tie-a",
          medicineId: "med-1",
          batchNumber: "B-TIE-A",
          quantityAvailable: 3,
          quantityReserved: 1, // 2 available
          expiryDate: sharedExpiry,
        },
        {
          id: "b-future",
          medicineId: "med-1",
          batchNumber: "B-FUTURE",
          quantityAvailable: 10,
          quantityReserved: 0,
          expiryDate: new Date("2028-01-01T00:00:00.000Z"),
        },
      ],
      { now: fixedNow, minShelfLifeDays: 7 }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.allocations.map((a) => ({ id: a.batchId, qty: a.quantity }))).toEqual([
      { id: "b-tie-a", qty: 2 },
      { id: "b-tie-z", qty: 4 },
    ]);
  });

  it("excludes near-expiry batches violating minShelfLifeDays, quarantined, recalled, and inactive batches", () => {
    const cutoff = getFefoMinExpiryCutoff(fixedNow, 7);
    const result = allocateFefoBatches(
      "med-1",
      2,
      [
        {
          id: "b-near-exp",
          medicineId: "med-1",
          batchNumber: "B-NEAR",
          quantityAvailable: 10,
          quantityReserved: 0,
          expiryDate: new Date(cutoff.getTime() - 1000),
        },
        {
          id: "b-quarantine",
          medicineId: "med-1",
          batchNumber: "B-QUAR",
          quantityAvailable: 10,
          quantityReserved: 0,
          expiryDate: new Date("2028-01-01T00:00:00.000Z"),
          isQuarantined: true,
        },
        {
          id: "b-recalled",
          medicineId: "med-1",
          batchNumber: "B-REC",
          quantityAvailable: 10,
          quantityReserved: 0,
          expiryDate: new Date("2028-01-01T00:00:00.000Z"),
          isRecalled: true,
        },
        {
          id: "b-inactive",
          medicineId: "med-1",
          batchNumber: "B-INACT",
          quantityAvailable: 10,
          quantityReserved: 0,
          expiryDate: new Date("2028-01-01T00:00:00.000Z"),
          isActive: false,
        },
        {
          id: "b-valid",
          medicineId: "med-1",
          batchNumber: "B-VALID",
          quantityAvailable: 1,
          quantityReserved: 0,
          expiryDate: new Date("2028-02-01T00:00:00.000Z"),
        },
      ],
      { now: fixedNow, minShelfLifeDays: 7 }
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("INSUFFICIENT_STOCK");
    expect(result.totalAvailable).toBe(1);
  });

  it("computes integer-paise server totals with exact delivery fee threshold boundary", () => {
    const belowThreshold = calculateServerCheckoutPricing([
      { medicineId: "m1", quantity: 1, unitPricePaise: FREE_DELIVERY_THRESHOLD_PAISE - 100 },
    ]);
    expect(belowThreshold.deliveryFeePaise).toBe(STANDARD_DELIVERY_FEE_PAISE);
    expect(belowThreshold.taxPaise).toBe(0);
    expect(belowThreshold.discountPaise).toBe(0);
    expect(belowThreshold.totalPaise).toBe(
      FREE_DELIVERY_THRESHOLD_PAISE - 100 + STANDARD_DELIVERY_FEE_PAISE
    );

    const atThreshold = calculateServerCheckoutPricing([
      { medicineId: "m1", quantity: 1, unitPricePaise: FREE_DELIVERY_THRESHOLD_PAISE },
    ]);
    expect(atThreshold.deliveryFeePaise).toBe(0);
    expect(atThreshold.totalPaise).toBe(FREE_DELIVERY_THRESHOLD_PAISE);
  });

  it("enforces order state machine transitions cleanly", () => {
    expect(() =>
      assertValidOrderTransition(OrderStatus.PENDING_PAYMENT, OrderStatus.CANCELLED)
    ).not.toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.PENDING_PAYMENT, OrderStatus.EXPIRED)
    ).not.toThrow();
    expect(() => assertValidOrderTransition(OrderStatus.EXPIRED, OrderStatus.CONFIRMED)).toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.CANCELLED, OrderStatus.PENDING_PAYMENT)
    ).toThrow();
  });

  it("rejects client-submitted price/discount/total tampering via strict Zod checkout schemas", () => {
    const tampered = createCheckoutRequestSchema.safeParse({
      addressId: "addr_12345678",
      idempotencyKey: "chk_valid_key_1234",
      totalPaise: 100,
      discountPaise: 99999,
      unitPricePaise: 1,
    });
    expect(tampered.success).toBe(false);

    expect(idempotencyKeySchema.safeParse("short").success).toBe(false);
    expect(idempotencyKeySchema.safeParse("chk_1234567890abcdef").success).toBe(true);
  });
});
