import { DeliveryStatus, OrderStatus } from "@prisma/client";
import { z } from "zod";
import { idempotencyKeySchema } from "@/lib/validators/checkout";
import { entityIdParamSchema } from "@/lib/validators/customer";

export const orderIdParamSchema = entityIdParamSchema;

export const placeOrderRequestSchema = z
  .object({
    checkoutSessionId: entityIdParamSchema,
    paymentMethod: z.literal("CASH_ON_DELIVERY", {
      error: "Only Cash on Delivery (CASH_ON_DELIVERY) is currently supported.",
    }),
    idempotencyKey: idempotencyKeySchema.optional(),
  })
  .strict();

export const cancelOrderRequestSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "Please provide a short cancellation reason (minimum 3 characters)")
      .max(240, "Cancellation reason must be at most 240 characters"),
  })
  .strict();

export const customerOrdersQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.nativeEnum(OrderStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(30).default(10),
});

export const staffOrderStatusTransitionSchema = z
  .object({
    toStatus: z.nativeEnum(OrderStatus),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export const assignDeliveryPartnerSchema = z
  .object({
    partnerId: entityIdParamSchema,
    note: z.string().trim().max(240).optional(),
  })
  .strict();

export const deliveryStatusUpdateSchema = z
  .object({
    toStatus: z.nativeEnum(DeliveryStatus),
    note: z.string().trim().max(240).optional(),
    failureReason: z.string().trim().max(240).optional(),
  })
  .strict();

export const recordCodCollectionSchema = z
  .object({
    collectedAmountPaise: z
      .number()
      .int()
      .positive("Collected amount must be positive integer paise"),
    collectionReference: z.string().trim().min(4).max(80).optional(),
    notes: z.string().trim().max(240).optional(),
  })
  .strict();

export const returnInspectionSchema = z
  .object({
    decision: z.enum(["RESTOCK_ELIGIBLE", "DISCARD_DAMAGED_EXPIRED"]),
    notes: z.string().trim().min(5, "Inspection note must be at least 5 characters").max(300),
  })
  .strict();
