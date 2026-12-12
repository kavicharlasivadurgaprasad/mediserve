import { DeliveryPartnerAvailability, DeliveryStatus, OrderStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  decryptDeliveryOtpForCustomer,
  encryptDeliveryOtpForCustomer,
  generateSixDigitOtp,
  hashDeliveryOtp,
  verifyDeliveryOtpDigest,
} from "@/lib/domain/delivery-otp";
import { DomainError } from "@/lib/domain/errors";
import {
  assertValidDeliveryTransition,
  assertValidOrderTransition,
} from "@/lib/domain/order-state-machine";
import {
  completeDeliveryWithOtpSchema,
  declineAssignmentSchema,
  deliveryFailureSchema,
  deliveryHistoryQuerySchema,
  submitCashHandoverSchema,
  updateAvailabilitySchema,
} from "@/lib/validators/delivery";

describe("Delivery Partner OTP cryptography, state machine, and validators", () => {
  it("generates 6-digit OTPs and binds HMAC digest strictly to order, customer, and partner", () => {
    const otp = generateSixDigitOtp();
    expect(otp).toMatch(/^\d{6}$/);

    const hash = hashDeliveryOtp({
      otp,
      orderId: "ord_101",
      customerId: "cust_1",
      partnerId: "part_1",
    });
    expect(hash).toMatch(/^[a-f0-9]{64}$/);

    expect(
      verifyDeliveryOtpDigest({
        otp,
        orderId: "ord_101",
        customerId: "cust_1",
        partnerId: "part_1",
        expectedHash: hash,
      })
    ).toBe(true);

    // Tampering orderId, customerId, partnerId, or OTP digit must fail
    expect(
      verifyDeliveryOtpDigest({
        otp,
        orderId: "ord_999",
        customerId: "cust_1",
        partnerId: "part_1",
        expectedHash: hash,
      })
    ).toBe(false);
    expect(
      verifyDeliveryOtpDigest({
        otp,
        orderId: "ord_101",
        customerId: "cust_1",
        partnerId: "part_2",
        expectedHash: hash,
      })
    ).toBe(false);
    expect(
      verifyDeliveryOtpDigest({
        otp: otp === "123456" ? "654321" : "123456",
        orderId: "ord_101",
        customerId: "cust_1",
        partnerId: "part_1",
        expectedHash: hash,
      })
    ).toBe(false);
  });

  it("encrypts and decrypts customer OTP via AES-256-GCM and rejects tampered ciphertext", () => {
    const otp = "482915";
    const encrypted = encryptDeliveryOtpForCustomer(otp);
    expect(encrypted).not.toContain(otp);
    expect(decryptDeliveryOtpForCustomer(encrypted)).toBe(otp);
    expect(decryptDeliveryOtpForCustomer(`${encrypted.slice(0, -4)}AAAA`)).toBeNull();
  });

  it("enforces valid delivery and order state machine transitions", () => {
    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.ASSIGNED, DeliveryStatus.ACCEPTED)
    ).not.toThrow();
    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.ASSIGNED, DeliveryStatus.PENDING_ASSIGNMENT)
    ).not.toThrow();
    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.ACCEPTED, DeliveryStatus.PICKED_UP)
    ).not.toThrow();
    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.PICKED_UP, DeliveryStatus.OUT_FOR_DELIVERY)
    ).not.toThrow();
    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.OUT_FOR_DELIVERY, DeliveryStatus.DELIVERED)
    ).not.toThrow();
    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.OUT_FOR_DELIVERY, DeliveryStatus.RETURN_PENDING)
    ).not.toThrow();
    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.RETURN_PENDING, DeliveryStatus.RETURNED)
    ).not.toThrow();

    expect(() =>
      assertValidDeliveryTransition(DeliveryStatus.ASSIGNED, DeliveryStatus.DELIVERED)
    ).toThrow(DomainError);
    expect(() =>
      assertValidOrderTransition(OrderStatus.ASSIGNED_FOR_DELIVERY, OrderStatus.READY_FOR_DISPATCH)
    ).not.toThrow();
    expect(() => assertValidOrderTransition(OrderStatus.DELIVERED, OrderStatus.PROCESSING)).toThrow(
      DomainError
    );
  });

  it("validates delivery partner availability, OTP+COD completion, decline, failure, and handover schemas", () => {
    expect(
      updateAvailabilitySchema.parse({ availability: DeliveryPartnerAvailability.BUSY })
    ).toEqual({ availability: DeliveryPartnerAvailability.BUSY });

    expect(() => declineAssignmentSchema.parse({ reason: "No" })).toThrow();
    expect(
      declineAssignmentSchema.parse({ reason: "Vehicle breakdown near Jubilee Hills" }).reason
    ).toContain("Vehicle breakdown");

    expect(
      completeDeliveryWithOtpSchema.parse({
        otp: "849201",
        collectedAmountPaise: 54900,
        notes: "Paid exact cash",
      })
    ).toMatchObject({ otp: "849201", collectedAmountPaise: 54900 });

    expect(() =>
      completeDeliveryWithOtpSchema.parse({ otp: "12ab56", collectedAmountPaise: 54900 })
    ).toThrow();

    expect(
      deliveryFailureSchema.parse({
        reasonCode: "CUSTOMER_UNAVAILABLE",
        failureReason: "Recipient unreachable after 2 calls",
        markReturnPending: true,
      }).markReturnPending
    ).toBe(true);

    expect(
      submitCashHandoverSchema.parse({
        orderIds: ["ord_abc123"],
        handoverReference: "DESK-001",
      }).orderIds
    ).toEqual(["ord_abc123"]);

    expect(deliveryHistoryQuerySchema.parse({ page: "2", pageSize: "15" })).toMatchObject({
      status: "ALL",
      page: 2,
      pageSize: 15,
    });
  });
});
