import { z } from "zod";

const optionalPositiveInt = z.preprocess((value) => {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : value;
}, z.number().int().min(0).max(10_000_000).optional());

const optionalBooleanFlag = z.preprocess((value) => {
  if (value === undefined || value === null || value === "") {
    return false;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
  }
  return value;
}, z.boolean());

export const medicineQuerySchema = z
  .object({
    search: z.string().trim().max(100, "Search query must be under 100 characters").optional(),
    category: z
      .string()
      .trim()
      .max(80)
      .regex(/^[a-z0-9-]+$/, "Invalid category slug")
      .optional(),
    rx: z.enum(["all", "otc", "rx"]).default("all"),
    collection: z.enum(["all", "featured", "popular", "wellness", "essentials"]).default("all"),
    inStockOnly: optionalBooleanFlag.default(false),
    minPricePaise: optionalPositiveInt,
    maxPricePaise: optionalPositiveInt,
    sort: z.enum(["relevance", "price-asc", "price-desc", "name-asc"]).default("relevance"),
    page: z.coerce.number().int().min(1).max(500).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(12),
  })
  .refine(
    (data) =>
      data.minPricePaise === undefined ||
      data.maxPricePaise === undefined ||
      data.minPricePaise <= data.maxPricePaise,
    {
      message: "Minimum price cannot exceed maximum price",
      path: ["minPricePaise"],
    }
  );

export const medicineSlugSchema = z
  .string()
  .trim()
  .min(1, "Medicine slug is required")
  .max(140, "Medicine slug is too long")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid medicine slug");

export type MedicineQueryInput = z.input<typeof medicineQuerySchema>;
export type ParsedMedicineQuery = z.output<typeof medicineQuerySchema>;
