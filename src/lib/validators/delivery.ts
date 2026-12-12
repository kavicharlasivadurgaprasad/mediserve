import { DeliveryPartnerAvailability, DeliveryStatus } from "@prisma/client";
import { z } from "zod";

export const updateAvailabilitySchema = z
  .object({
    availability: z.nativeEnum(DeliveryPartnerAvailability),
  })
  .strict();

export const declineAssignmentSchema = z
  .object({
    reason: z.string().trim().min(5, "Provide a decline reason (minimum 5 characters)").max(240),
  })
  .strict();

export const deliveryFailureSchema = z
  .object({
    reasonCode: z.enum([
      "CUSTOMER_UNAVAILABLE",
      "INCORRECT_ADDRESS",
      "CUSTOMER_REFUSED",
      "COD_UNAVAILABLE_OR_MISMATCH",
      "PACKAGE_DAMAGED",
      "OTHER",
    ]),
    failureReason: z
      .string()
      .trim()
      .min(5, "Failure explanation must be at least 5 characters")
      .max(240),
    markReturnPending: z.boolean().default(false),
  })
  .strict();

export const completeDeliveryWithOtpSchema = z
  .object({
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Delivery verification OTP must be exactly 6 digits."),
    collectedAmountPaise: z
      .number()
      .int()
      .nonnegative("Collected COD amount must be non-negative integer paise."),
    notes: z.string().trim().max(240).optional(),
  })
  .strict();

export const submitCashHandoverSchema = z
  .object({
    orderIds: z.array(z.string().trim().min(5)).min(1).max(50),
    handoverReference: z.string().trim().min(4).max(60).optional(),
  })
  .strict();

export const deliveryHistoryQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z
    .union([
      z.literal("ALL"),
      z.literal(DeliveryStatus.DELIVERED),
      z.literal(DeliveryStatus.FAILED),
      z.literal(DeliveryStatus.RETURN_PENDING),
      z.literal(DeliveryStatus.RETURNED),
    ])
    .default("ALL"),
  dateFrom: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dateTo: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(30).default(10),
});
