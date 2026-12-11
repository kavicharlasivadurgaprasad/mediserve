import { DeliveryStatus, OrderStatus, UserRole } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  assertRoleCanTransitionOrder,
  assertValidDeliveryTransition,
  assertValidOrderTransition,
} from "@/lib/domain/order-state-machine";
import { placeOrderRequestSchema } from "@/lib/validators/orders";

describe("COD order & delivery state machine, role matrix, and strict validators", () => {
  it("allows valid pharmacy and dispatch progression while blocking illegal jumps", () => {
    expect(() =>
      assertValidOrderTransition(OrderStatus.CONFIRMED, OrderStatus.PROCESSING)
    ).not.toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.PROCESSING, OrderStatus.PACKED)
    ).not.toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.PACKED, OrderStatus.READY_FOR_DISPATCH)
    ).not.toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.READY_FOR_DISPATCH, OrderStatus.OUT_FOR_DELIVERY)
    ).not.toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED)
    ).not.toThrow();

    // Terminal / backwards jumps must fail
    expect(() =>
      assertValidOrderTransition(OrderStatus.DELIVERED, OrderStatus.CANCELLED)
    ).toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.CANCELLED, OrderStatus.CONFIRMED)
    ).toThrow();
    expect(() =>
      assertValidOrderTransition(OrderStatus.CONFIRMED, OrderStatus.DELIVERED)
    ).toThrow();
  });

  it("enforces role-specific authorization on order transitions", () => {
    expect(() =>
      assertRoleCanTransitionOrder(UserRole.CUSTOMER, OrderStatus.CONFIRMED, OrderStatus.CANCELLED)
    ).not.toThrow();
    expect(() =>
      assertRoleCanTransitionOrder(UserRole.CUSTOMER, OrderStatus.CONFIRMED, OrderStatus.PROCESSING)
    ).toThrow();
    expect(() =>
      assertRoleCanTransitionOrder(
        UserRole.CUSTOMER,
        OrderStatus.OUT_FOR_DELIVERY,
        OrderStatus.CANCELLED
      )
    ).toThrow();

    expect(() =>
      assertRoleCanTransitionOrder(UserRole.PHARMACIST, OrderStatus.CONFIRMED, OrderStatus.PACKED)
    ).not.toThrow();
    expect(() =>
      assertRoleCanTransitionOrder(
        UserRole.PHARMACIST,
        OrderStatus.READY_FOR_DISPATCH,
        OrderStatus.DELIVERED
      )
    ).toThrow();

    expect(() =>
      assertRoleCanTransitionOrder(
        UserRole.DELIVERY_PARTNER,
        OrderStatus.READY_FOR_DISPATCH,
        OrderStatus.OUT_FOR_DELIVERY
      )
    ).not.toThrow();
    expect(() =>
      assertRoleCanTransitionOrder(
        UserRole.DELIVERY_PARTNER,
        OrderStatus.CONFIRMED,
        OrderStatus.PACKED
      )
    ).toThrow();
  });

  it("enforces delivery transition invariants and rejects unsupported payment methods", () => {
    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.PENDING_ASSIGNMENT, DeliveryStatus.ASSIGNED)
    ).not.toThrow();
    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.OUT_FOR_DELIVERY, DeliveryStatus.DELIVERED)
    ).not.toThrow();
    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.DELIVERED, DeliveryStatus.ASSIGNED)
    ).toThrow();

    expect(
      placeOrderRequestSchema.safeParse({
        checkoutSessionId: "chk_1234567890",
        paymentMethod: "CASH_ON_DELIVERY",
      }).success
    ).toBe(true);

    expect(
      placeOrderRequestSchema.safeParse({
        checkoutSessionId: "chk_1234567890",
        paymentMethod: "RAZORPAY",
      }).success
    ).toBe(false);

    expect(
      placeOrderRequestSchema.safeParse({
        checkoutSessionId: "chk_1234567890",
        paymentMethod: "CASH_ON_DELIVERY",
        totalPaise: 100,
      }).success
    ).toBe(false);
  });
});
