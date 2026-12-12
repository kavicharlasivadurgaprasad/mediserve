import { CodSettlementStatus, MedicineForm, OrderStatus, UserRole } from "@prisma/client";
import { z } from "zod";
import { entityIdParamSchema } from "@/lib/validators/customer";

export const adminOverviewQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});

export const adminCustomersQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.enum(["ALL", "ACTIVE", "SUSPENDED"]).default("ALL"),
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
  pageSize: z.coerce.number().int().min(1).max(30).default(12),
});

export const adminUserStatusUpdateSchema = z
  .object({
    isActive: z.boolean(),
    reason: z.string().trim().min(5, "Audit reason must be at least 5 characters").max(240),
  })
  .strict();

export const adminStaffCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email(),
    phone: z.string().trim().max(24).optional(),
    role: z.enum([UserRole.PHARMACIST, UserRole.DELIVERY_PARTNER], {
      error: "Staff portal can only provision PHARMACIST or DELIVERY_PARTNER roles.",
    }),
    password: z
      .string()
      .min(10, "Initial password must be at least 10 characters")
      .regex(/[A-Z]/, "Must contain an uppercase letter")
      .regex(/[a-z]/, "Must contain a lowercase letter")
      .regex(/[0-9]/, "Must contain a digit")
      .regex(/[^A-Za-z0-9]/, "Must contain a symbol"),
    isActive: z.boolean().default(true),
    mustChangePassword: z.boolean().default(true),
  })
  .strict();

export const adminMedicineCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must use lowercase letters, numbers, and hyphens")
      .min(2)
      .max(100),
    genericName: z.string().trim().min(2).max(120),
    manufacturer: z.string().trim().min(2).max(120),
    categoryId: entityIdParamSchema,
    form: z.nativeEnum(MedicineForm),
    strength: z.string().trim().min(1).max(60),
    packSize: z.string().trim().min(1).max(60),
    pricePaise: z.number().int().positive("Price must be positive integer paise").max(50_000_000),
    mrpPaise: z.number().int().positive("MRP must be positive integer paise").max(50_000_000),
    requiresPrescription: z.boolean(),
    description: z.string().trim().min(5).max(800),
    storageInstructions: z.string().trim().min(3).max(240),
    imageUrl: z.string().trim().min(1).max(300),
    imageAltText: z.string().trim().min(2).max(160).optional(),
    isActive: z.boolean().default(true),
  })
  .strict()
  .refine((val) => val.mrpPaise >= val.pricePaise, {
    path: ["mrpPaise"],
    message: "MRP must be greater than or equal to selling price.",
  });

export const adminMedicineUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    genericName: z.string().trim().min(2).max(120).optional(),
    manufacturer: z.string().trim().min(2).max(120).optional(),
    categoryId: entityIdParamSchema.optional(),
    form: z.nativeEnum(MedicineForm).optional(),
    strength: z.string().trim().min(1).max(60).optional(),
    packSize: z.string().trim().min(1).max(60).optional(),
    pricePaise: z.number().int().positive().max(50_000_000).optional(),
    mrpPaise: z.number().int().positive().max(50_000_000).optional(),
    requiresPrescription: z.boolean().optional(),
    description: z.string().trim().min(5).max(800).optional(),
    storageInstructions: z.string().trim().min(3).max(240).optional(),
    imageUrl: z.string().trim().min(1).max(300).optional(),
    imageAltText: z.string().trim().min(2).max(160).optional(),
    isActive: z.boolean().optional(),
    auditReason: z.string().trim().min(3).max(240).optional(),
  })
  .strict();

export const adminCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .min(2)
      .max(80),
    description: z.string().trim().max(300).nullable().optional(),
    iconName: z.string().trim().max(50).nullable().optional(),
    sortOrder: z.number().int().min(0).max(999).default(0),
    isActive: z.boolean().default(true),
  })
  .strict();

export const adminBatchCreateSchema = z
  .object({
    medicineId: entityIdParamSchema,
    batchNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{3,40}$/, "Batch number must use A-Z, 0-9, hyphens (3-40 chars)"),
    quantityAvailable: z.number().int().positive().max(100_000),
    expiryDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD expiry date"),
    reason: z.string().trim().min(3).max(240).default("Initial batch stock receipt"),
  })
  .strict();

export const adminInventoryAdjustSchema = z
  .object({
    mode: z.enum(["STOCK_RECEIVED", "MANUAL_ADJUSTMENT", "DAMAGED_WRITE_OFF"]),
    quantityDelta: z
      .number()
      .int()
      .refine((n) => n !== 0, "Delta cannot be zero"),
    reason: z.string().trim().min(5, "Audit reason required (minimum 5 characters)").max(240),
  })
  .strict();

export const adminInventoryFlagSchema = z
  .object({
    action: z.enum(["QUARANTINE", "UNQUARANTINE", "RECALL", "ACTIVATE", "DEACTIVATE"]),
    reason: z.string().trim().min(5, "Reason required (minimum 5 characters)").max(240),
  })
  .strict();

export const adminOrdersQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.union([z.literal("ALL"), z.nativeEnum(OrderStatus)]).default("ALL"),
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
  sort: z.enum(["CREATED_DESC", "CREATED_ASC"]).default("CREATED_DESC"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(30).default(12),
});

export const adminOrderInterventionSchema = z
  .object({
    action: z.enum(["CANCEL_ORDER", "CANCEL_INVALID_RX", "RELEASE_HOLD_TO_PROCESSING"]),
    reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(280),
  })
  .strict();

export const adminDeliveryAssignSchema = z
  .object({
    orderId: entityIdParamSchema,
    partnerId: entityIdParamSchema,
    note: z.string().trim().max(240).optional(),
  })
  .strict();

export const adminCodReconcileSchema = z
  .object({
    settledAmountPaise: z.number().int().nonnegative(),
    status: z.enum([
      CodSettlementStatus.SETTLED,
      CodSettlementStatus.DISCREPANCY_OPEN,
      CodSettlementStatus.DISCREPANCY_RESOLVED,
    ]),
    settlementReference: z.string().trim().min(4).max(80).optional(),
    notes: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export const adminAuditLogsQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  actorRole: z.union([z.literal("ALL"), z.nativeEnum(UserRole)]).default("ALL"),
  entityType: z.string().trim().max(50).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminPlatformSettingsUpdateSchema = z
  .object({
    deliveryFeePaise: z.number().int().min(0).max(50_000),
    freeDeliveryThresholdPaise: z.number().int().min(0).max(1_000_000),
    reservationMinutes: z.number().int().min(5).max(60),
    fefoMinShelfLifeDays: z.number().int().min(0).max(90),
    lowStockThreshold: z.number().int().min(1).max(500),
    nearExpiryDaysPrimary: z.number().int().min(7).max(90),
    nearExpiryDaysSecondary: z.number().int().min(14).max(180),
    nearExpiryDaysTertiary: z.number().int().min(30).max(365),
    allowCustomerPreDispatchCancel: z.boolean(),
    codEnabled: z.boolean(),
  })
  .strict()
  .refine((v) => v.nearExpiryDaysSecondary >= v.nearExpiryDaysPrimary, {
    path: ["nearExpiryDaysSecondary"],
    message: "Secondary expiry threshold must be >= primary threshold.",
  })
  .refine((v) => v.nearExpiryDaysTertiary >= v.nearExpiryDaysSecondary, {
    path: ["nearExpiryDaysTertiary"],
    message: "Tertiary expiry threshold must be >= secondary threshold.",
  });
