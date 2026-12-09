import { z } from "zod";
import { MAX_CART_ITEM_QUANTITY } from "@/lib/domain/pricing";

const idSchema = z
  .string()
  .trim()
  .min(8, "Invalid identifier")
  .max(64, "Invalid identifier")
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid identifier format");

export function normalizeIndianPhone(raw: string): string | null {
  const digits = raw.replace(/[\s\-()]/g, "");
  const withoutPrefix = digits.startsWith("+91")
    ? digits.slice(3)
    : digits.startsWith("91") && digits.length === 12
      ? digits.slice(2)
      : digits.startsWith("0") && digits.length === 11
        ? digits.slice(1)
        : digits;

  if (!/^[6-9]\d{9}$/.test(withoutPrefix)) {
    return null;
  }

  return `+91${withoutPrefix}`;
}

const requiredIndianPhoneSchema = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizeIndianPhone(value);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter a valid 10-digit Indian mobile number starting with 6–9",
      });
      return z.NEVER;
    }
    return normalized;
  });

const optionalIndianPhoneSchema = z
  .string()
  .nullish()
  .transform((value, ctx) => {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    const normalized = normalizeIndianPhone(trimmed);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter a valid 10-digit Indian mobile number starting with 6–9",
      });
      return z.NEVER;
    }
    return normalized;
  })
  .default(null);

const optionalTrimmedText = (maxLen: number) =>
  z
    .string()
    .nullish()
    .transform((value) => {
      if (value === undefined || value === null) return null;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .refine((val) => val === null || val.length <= maxLen, {
      message: `Must be at most ${maxLen} characters`,
    })
    .default(null);

export const entityIdParamSchema = idSchema;

export const cartAddItemSchema = z
  .object({
    medicineId: idSchema,
    quantity: z
      .number()
      .int("Quantity must be a whole number")
      .min(1, "Quantity must be at least 1")
      .max(MAX_CART_ITEM_QUANTITY, `Maximum ${MAX_CART_ITEM_QUANTITY} units allowed per medicine`)
      .default(1),
  })
  .strict();

export const cartUpdateItemSchema = z
  .object({
    quantity: z
      .number()
      .int("Quantity must be a whole number")
      .min(0, "Quantity cannot be negative")
      .max(MAX_CART_ITEM_QUANTITY, `Maximum ${MAX_CART_ITEM_QUANTITY} units allowed per medicine`),
  })
  .strict();

export const wishlistMutationSchema = z
  .object({
    medicineId: idSchema,
    action: z.enum(["add", "toggle"]).default("toggle"),
  })
  .strict();

export const profileUpdateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Display name must be at least 2 characters")
      .max(80, "Display name must be at most 80 characters"),
    phone: optionalIndianPhoneSchema,
  })
  .strict();

export const addressInputSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(2, "Address label must be at least 2 characters")
      .max(40, "Address label must be at most 40 characters"),
    recipientName: z
      .string()
      .trim()
      .min(2, "Recipient name must be at least 2 characters")
      .max(80, "Recipient name must be at most 80 characters"),
    phone: requiredIndianPhoneSchema,
    line1: z
      .string()
      .trim()
      .min(5, "Address line 1 must be at least 5 characters")
      .max(160, "Address line 1 must be at most 160 characters"),
    line2: optionalTrimmedText(160),
    landmark: optionalTrimmedText(120),
    city: z
      .string()
      .trim()
      .min(2, "City must be at least 2 characters")
      .max(80, "City must be at most 80 characters"),
    state: z
      .string()
      .trim()
      .min(2, "State must be at least 2 characters")
      .max(80, "State must be at most 80 characters"),
    postalCode: z
      .string()
      .trim()
      .regex(/^[1-9]\d{5}$/, "Enter a valid 6-digit Indian PIN code"),
    country: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .default("India")
      .refine((val) => val.toLowerCase() === "india", {
        message: "MediServe currently serves delivery addresses in India only",
      })
      .transform(() => "India"),
    isDefault: z.boolean().default(false),
  })
  .strict();

export type CartAddItemInput = z.infer<typeof cartAddItemSchema>;
export type CartUpdateItemInput = z.infer<typeof cartUpdateItemSchema>;
export type WishlistMutationInput = z.infer<typeof wishlistMutationSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type AddressInput = z.infer<typeof addressInputSchema>;
