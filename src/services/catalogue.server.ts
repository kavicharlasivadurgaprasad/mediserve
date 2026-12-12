import { Prisma } from "@prisma/client";
import { getOrSetCached } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { computeAvailableInventory } from "@/lib/domain/inventory";
import {
  medicineQuerySchema,
  medicineSlugSchema,
  type MedicineQueryInput,
} from "@/lib/validators/catalogue";
import type {
  CatalogueSortOption,
  Category,
  CollectionTag,
  Medicine,
  PaginatedMedicinesResponse,
} from "@/types";

const ALLOWED_ICON_KEYS = new Set<Category["iconKey"]>([
  "heart-pulse",
  "activity",
  "wind",
  "sparkles",
  "shield-plus",
  "thermometer",
  "eye",
  "stethoscope",
]);

const ALLOWED_COLLECTION_TAGS = new Set<CollectionTag>([
  "featured",
  "popular",
  "wellness",
  "essentials",
]);

export const MEDICINE_PUBLIC_SELECT = {
  id: true,
  slug: true,
  name: true,
  genericName: true,
  manufacturer: true,
  form: true,
  strength: true,
  packSize: true,
  pricePaise: true,
  mrpPaise: true,
  requiresPrescription: true,
  description: true,
  storageInstructions: true,
  imageUrl: true,
  collectionTags: true,
  isActive: true,
  category: {
    select: {
      slug: true,
      name: true,
      isActive: true,
    },
  },
  images: {
    orderBy: { sortOrder: "asc" },
    select: {
      url: true,
      altText: true,
      isPrimary: true,
    },
  },
  batches: {
    where: {
      isActive: true,
      isQuarantined: false,
      isRecalled: false,
      quantityAvailable: { gt: 0 },
    },
    orderBy: { expiryDate: "asc" },
    select: {
      quantityAvailable: true,
      quantityReserved: true,
      expiryDate: true,
    },
  },
} satisfies Prisma.MedicineSelect;

export type PublicMedicineRow = Prisma.MedicineGetPayload<{
  select: typeof MEDICINE_PUBLIC_SELECT;
}>;

function resolveCategoryIconKey(iconName: string | null): Category["iconKey"] {
  if (iconName && ALLOWED_ICON_KEYS.has(iconName as Category["iconKey"])) {
    return iconName as Category["iconKey"];
  }
  return "activity";
}

export function mapMedicineRow(row: PublicMedicineRow, now: Date): Medicine {
  const isAvailableRecord = row.isActive && row.category.isActive;
  const inventory = isAvailableRecord
    ? computeAvailableInventory(row.batches, now)
    : { availableUnits: 0, inStock: false, nearestExpiryLabel: "Unavailable" };
  const collectionTags = row.collectionTags.filter((tag): tag is CollectionTag =>
    ALLOWED_COLLECTION_TAGS.has(tag as CollectionTag)
  );
  const images =
    row.images.length > 0
      ? row.images
      : [{ url: row.imageUrl, altText: row.name, isPrimary: true }];

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    genericName: row.genericName,
    manufacturer: row.manufacturer,
    categorySlug: row.category.slug,
    categoryName: row.category.name,
    form: row.form,
    strength: row.strength,
    packSize: row.packSize,
    pricePaise: row.pricePaise,
    mrpPaise: row.mrpPaise,
    requiresPrescription: row.requiresPrescription,
    inStock: inventory.inStock,
    availableUnits: inventory.availableUnits,
    nearestExpiryLabel: inventory.nearestExpiryLabel,
    shortDescription: row.description,
    storageInstructions: row.storageInstructions,
    imageUrl: images[0]?.url ?? row.imageUrl,
    images,
    collectionTags,
  };
}

function buildOrderBy(sort: CatalogueSortOption): Prisma.MedicineOrderByWithRelationInput[] {
  switch (sort) {
    case "price-asc":
      return [{ pricePaise: "asc" }, { name: "asc" }];
    case "price-desc":
      return [{ pricePaise: "desc" }, { name: "asc" }];
    case "name-asc":
      return [{ name: "asc" }];
    case "relevance":
    default:
      return [{ name: "asc" }];
  }
}

function buildWhereClause(
  parsed: ReturnType<typeof medicineQuerySchema.parse>,
  now: Date
): Prisma.MedicineWhereInput {
  const conditions: Prisma.MedicineWhereInput[] = [
    { isActive: true },
    { category: { isActive: true } },
  ];

  if (parsed.category && parsed.category !== "all") {
    conditions.push({ category: { slug: parsed.category, isActive: true } });
  }

  if (parsed.rx === "otc") {
    conditions.push({ requiresPrescription: false });
  } else if (parsed.rx === "rx") {
    conditions.push({ requiresPrescription: true });
  }

  if (parsed.collection && parsed.collection !== "all") {
    conditions.push({ collectionTags: { has: parsed.collection } });
  }

  if (parsed.minPricePaise !== undefined || parsed.maxPricePaise !== undefined) {
    conditions.push({
      pricePaise: {
        ...(parsed.minPricePaise !== undefined ? { gte: parsed.minPricePaise } : {}),
        ...(parsed.maxPricePaise !== undefined ? { lte: parsed.maxPricePaise } : {}),
      },
    });
  }

  if (parsed.search && parsed.search.length > 0) {
    conditions.push({
      OR: [
        { name: { contains: parsed.search, mode: "insensitive" } },
        { genericName: { contains: parsed.search, mode: "insensitive" } },
        { manufacturer: { contains: parsed.search, mode: "insensitive" } },
        { description: { contains: parsed.search, mode: "insensitive" } },
      ],
    });
  }

  if (parsed.inStockOnly) {
    conditions.push({
      batches: {
        some: {
          isActive: true,
          isQuarantined: false,
          isRecalled: false,
          expiryDate: { gt: now },
          quantityAvailable: { gt: 0 },
        },
      },
    });
  }

  return { AND: conditions };
}

export const catalogueServerService = {
  async listCategories(): Promise<Category[]> {
    return getOrSetCached(
      "catalogue:categories:active",
      30_000,
      ["catalogue:categories"],
      async () => {
        const rows = await prisma.category.findMany({
          where: { isActive: true },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          select: {
            id: true,
            slug: true,
            name: true,
            description: true,
            iconName: true,
            _count: {
              select: {
                medicines: {
                  where: { isActive: true },
                },
              },
            },
          },
        });

        return rows.map((row) => ({
          id: row.id,
          slug: row.slug,
          name: row.name,
          tagline: row.description ?? "",
          medicineCount: row._count.medicines,
          imageUrl: `/images/categories/${row.slug}.webp`,
          iconKey: resolveCategoryIconKey(row.iconName),
        }));
      }
    );
  },

  async queryMedicines(rawInput: MedicineQueryInput = {}): Promise<PaginatedMedicinesResponse> {
    const parsed = medicineQuerySchema.parse(rawInput);
    const now = new Date();
    const where = buildWhereClause(parsed, now);
    const orderBy = buildOrderBy(parsed.sort);

    if (parsed.inStockOnly) {
      // Narrow via SQL first, then evaluate exact available - reserved on valid batches
      const rows = await prisma.medicine.findMany({
        where,
        orderBy,
        select: MEDICINE_PUBLIC_SELECT,
      });

      const inStockItems = rows
        .map((row) => mapMedicineRow(row, now))
        .filter((item) => item.inStock);

      const total = inStockItems.length;
      const totalPages = Math.max(1, Math.ceil(total / parsed.pageSize));
      const safePage = Math.min(parsed.page, totalPages);
      const offset = (safePage - 1) * parsed.pageSize;

      return {
        items: inStockItems.slice(offset, offset + parsed.pageSize),
        total,
        page: safePage,
        pageSize: parsed.pageSize,
        totalPages,
      };
    }

    const total = await prisma.medicine.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / parsed.pageSize));
    const safePage = Math.min(parsed.page, totalPages);
    const offset = (safePage - 1) * parsed.pageSize;

    const rows = await prisma.medicine.findMany({
      where,
      orderBy,
      skip: offset,
      take: parsed.pageSize,
      select: MEDICINE_PUBLIC_SELECT,
    });

    return {
      items: rows.map((row) => mapMedicineRow(row, now)),
      total,
      page: safePage,
      pageSize: parsed.pageSize,
      totalPages,
    };
  },

  async searchSuggestions(query: string, categorySlug?: string, limit = 6): Promise<Medicine[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const result = await this.queryMedicines({
      search: trimmed,
      category: categorySlug && categorySlug !== "all" ? categorySlug : undefined,
      page: 1,
      pageSize: Math.min(Math.max(1, limit), 12),
    });

    return result.items;
  },

  async getMedicineBySlug(rawSlug: string): Promise<Medicine | null> {
    const parsedSlug = medicineSlugSchema.safeParse(rawSlug);
    if (!parsedSlug.success) {
      return null;
    }

    const row = await prisma.medicine.findFirst({
      where: {
        slug: parsedSlug.data,
        isActive: true,
        category: { isActive: true },
      },
      select: MEDICINE_PUBLIC_SELECT,
    });

    if (!row) {
      return null;
    }

    return mapMedicineRow(row, new Date());
  },

  async getRelatedMedicines(medicine: Medicine, limit = 4): Promise<Medicine[]> {
    const rows = await prisma.medicine.findMany({
      where: {
        isActive: true,
        id: { not: medicine.id },
        category: { slug: medicine.categorySlug, isActive: true },
      },
      orderBy: [{ name: "asc" }],
      take: limit,
      select: MEDICINE_PUBLIC_SELECT,
    });

    const now = new Date();
    return rows.map((row) => mapMedicineRow(row, now));
  },
};
