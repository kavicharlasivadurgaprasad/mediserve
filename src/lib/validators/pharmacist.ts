import { OrderStatus, PrescriptionStatus } from "@prisma/client";
import { z } from "zod";
import { entityIdParamSchema } from "@/lib/validators/customer";

export const pharmacistPrescriptionsQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.union([z.literal("ALL"), z.nativeEnum(PrescriptionStatus)]).default("ALL"),
  assignment: z.enum(["ALL", "UNASSIGNED", "MINE"]).default("ALL"),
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

export const pharmacistOrdersQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z
    .enum([
      "ACTIVE",
      "AWAITING_PREP",
      "PROCESSING",
      "PACKED",
      "READY_FOR_DISPATCH",
      "FULFILLMENT_BLOCKED",
      "COMPLETED",
      "ALL",
    ])
    .default("ACTIVE"),
  rxFilter: z.enum(["ALL", "RX_ONLY", "OTC_ONLY"]).default("ALL"),
  sort: z.enum(["CREATED_DESC", "CREATED_ASC"]).default("CREATED_ASC"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(30).default(10),
});

export const orderPreparationChecklistSchema = z
  .object({
    checkedItemIds: z.array(entityIdParamSchema).max(100),
  })
  .strict();

export const pharmacistOrderActionSchema = z
  .object({
    action: z.enum([
      "START_PROCESSING",
      "MARK_PACKED",
      "MARK_READY_FOR_DISPATCH",
      "BLOCK_FULFILLMENT",
      "CANCEL_INVALID_RX",
    ]),
    note: z.string().trim().max(300).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (
      (val.action === "BLOCK_FULFILLMENT" || val.action === "CANCEL_INVALID_RX") &&
      (!val.note || val.note.trim().length < 5)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["note"],
        message: "Provide a clear clinical or inventory reason (minimum 5 characters).",
      });
    }
  });

export const pharmacistInventoryQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  categoryId: z.string().trim().max(64).optional(),
  stock: z.enum(["ALL", "IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"]).default("ALL"),
  expiry: z
    .enum(["ALL", "EXPIRED", "WITHIN_30D", "WITHIN_60D", "WITHIN_90D", "QUARANTINED_RECALLED"])
    .default("ALL"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(30).default(12),
});

export const pharmacistAlertsQuerySchema = z.object({
  severity: z.enum(["ALL", "CRITICAL", "HIGH", "MEDIUM"]).default("ALL"),
  type: z
    .enum([
      "ALL",
      "OUT_OF_STOCK",
      "LOW_STOCK",
      "EXPIRED_BATCH",
      "EXPIRY_30D",
      "EXPIRY_60D",
      "EXPIRY_90D",
      "QUARANTINED_OR_RECALLED",
      "FULFILLMENT_EXCEPTION",
    ])
    .default("ALL"),
});

export const markNotificationReadSchema = z
  .object({
    notificationId: z.union([z.literal("ALL"), entityIdParamSchema]),
  })
  .strict();

export const PHARMACIST_ORDER_STATUS_GROUPS = {
  AWAITING_PREP: [OrderStatus.CONFIRMED],
  PROCESSING: [OrderStatus.PROCESSING, OrderStatus.PACKING],
  PACKED: [OrderStatus.PACKED],
  READY_FOR_DISPATCH: [OrderStatus.READY_FOR_DISPATCH, OrderStatus.ASSIGNED_FOR_DELIVERY],
  FULFILLMENT_BLOCKED: [OrderStatus.FULFILLMENT_BLOCKED],
  COMPLETED: [
    OrderStatus.OUT_FOR_DELIVERY,
    OrderStatus.DELIVERED,
    OrderStatus.CANCELLED,
    OrderStatus.CANCELLED_RX_REJECTED,
  ],
} as const;
