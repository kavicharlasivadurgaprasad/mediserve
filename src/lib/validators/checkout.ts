import { z } from "zod";
import { entityIdParamSchema } from "@/lib/validators/customer";

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(12, "Idempotency key must be at least 12 characters")
  .max(128, "Idempotency key must be at most 128 characters")
  .regex(
    /^[a-zA-Z0-9._:-]+$/,
    "Idempotency key may contain only alphanumeric characters, dots, underscores, colons, or hyphens"
  );

export const createCheckoutRequestSchema = z
  .object({
    addressId: entityIdParamSchema,
    idempotencyKey: idempotencyKeySchema.optional(),
  })
  .strict();

export const cancelCheckoutRequestSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "Cancellation reason must be at least 3 characters")
      .max(200, "Cancellation reason must be at most 200 characters")
      .optional(),
  })
  .strict();

export const checkoutSessionIdParamSchema = entityIdParamSchema;
