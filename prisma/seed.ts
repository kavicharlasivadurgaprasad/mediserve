import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient, UserRole } from "@prisma/client";
import { buildPgPoolConfig } from "../src/lib/db";
import {
  assertDemoSeedAllowed,
  resolveDemoAdminPassword,
  resolveDemoSeedDatabaseUrl,
} from "../src/lib/seed-config.mjs";
import { SEED_CATEGORIES, SEED_MEDICINES } from "./seed-catalogue";

export { assertDemoSeedAllowed, resolveDemoAdminPassword, resolveDemoSeedDatabaseUrl };

export class SeedOwnershipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedOwnershipError";
  }
}

export interface SeedExecutionHooks {
  afterPreflight?: (tx: Prisma.TransactionClient) => Promise<void>;
  afterCatalogueWrites?: (tx: Prisma.TransactionClient) => Promise<void>;
  beforeUserWrites?: (tx: Prisma.TransactionClient) => Promise<void>;
}

const MAX_SEED_TRANSACTION_ATTEMPTS = 3;

function isSerializationConflictError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const errObj = error as {
    code?: unknown;
    message?: unknown;
    meta?: { driverAdapterError?: { cause?: { originalCode?: unknown; code?: unknown } } };
    cause?: { code?: unknown; originalCode?: unknown };
  };

  if (errObj.code === "P2034") return true;
  if (errObj.meta?.driverAdapterError?.cause?.originalCode === "40001") return true;
  if (errObj.meta?.driverAdapterError?.cause?.code === "40001") return true;
  if (errObj.cause?.originalCode === "40001" || errObj.cause?.code === "40001") return true;
  if (
    typeof errObj.message === "string" &&
    errObj.message.toLowerCase().includes("could not serialize access")
  ) {
    return true;
  }
  return false;
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const errObj = error as {
    code?: unknown;
    meta?: { driverAdapterError?: { cause?: { originalCode?: unknown; code?: unknown } } };
    cause?: { code?: unknown; originalCode?: unknown };
  };
  if (errObj.code === "P2002") return true;
  if (errObj.meta?.driverAdapterError?.cause?.originalCode === "23505") return true;
  if (errObj.cause?.originalCode === "23505" || errObj.cause?.code === "23505") return true;
  return false;
}

function loadLocalEnvForNonProd(): void {
  assertDemoSeedAllowed(process.env);
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
  assertDemoSeedAllowed(process.env);
}

export async function runSeed(options?: {
  env?: Record<string, string | undefined>;
  createClient?: (connectionString?: string) => PrismaClient;
  hooks?: SeedExecutionHooks;
}): Promise<void> {
  const envInput = options?.env ?? process.env;
  assertDemoSeedAllowed(envInput);

  const seedDatabaseUrl = resolveDemoSeedDatabaseUrl(envInput);
  const demoPassword = resolveDemoAdminPassword(envInput);
  const isolatedSeedEnv: Record<string, string | undefined> = {
    ...envInput,
    DATABASE_URL: undefined,
  };

  const prisma = options?.createClient
    ? options.createClient(seedDatabaseUrl)
    : new PrismaClient({
        adapter: new PrismaPg(buildPgPoolConfig(seedDatabaseUrl, isolatedSeedEnv)),
      });

  try {
    const passwordHash = await bcrypt.hash(demoPassword, 12);

    const syntheticUsers: Array<{
      name: string;
      email: string;
      phone: string;
      role: UserRole;
    }> = [
      {
        name: "Aarav Sharma",
        email: "patient.demo@mediserve.local",
        phone: "+91-90000-00001",
        role: UserRole.CUSTOMER,
      },
      {
        name: "Dr. Priya Nair",
        email: "pharmacist.demo@mediserve.local",
        phone: "+91-90000-00002",
        role: UserRole.PHARMACIST,
      },
      {
        name: "Rohan Kulkarni",
        email: "admin.demo@mediserve.local",
        phone: "+91-90000-00003",
        role: UserRole.ADMIN,
      },
      {
        name: "Vikram Rao",
        email: "delivery.demo@mediserve.local",
        phone: "+91-90000-00004",
        role: UserRole.DELIVERY_PARTNER,
      },
    ];

    let summary = { batchCount: 0, imageCount: 0, totalUsers: 0 };

    for (let attempt = 1; attempt <= MAX_SEED_TRANSACTION_ATTEMPTS; attempt += 1) {
      try {
        summary = await prisma.$transaction(
          async (tx) => {
            // 0. Ownership preflight INSIDE the Serializable transaction before any write
            const existingSeedUsers = new Map<
              string,
              { id: string; role: UserRole; isActive: boolean; isSeedManaged: boolean }
            >();
            for (const account of syntheticUsers) {
              const existing = await tx.user.findUnique({
                where: { email: account.email },
                select: { id: true, role: true, isActive: true, isSeedManaged: true },
              });
              if (existing) {
                if (existing.isSeedManaged !== true || existing.role !== account.role) {
                  throw new SeedOwnershipError(
                    `Refusing to modify existing account for "${account.email}": explicit seed ownership (isSeedManaged=true) and matching role (${account.role}) could not be verified.`
                  );
                }
                existingSeedUsers.set(account.email, existing);
              }
            }

            if (options?.hooks?.afterPreflight) {
              await options.hooks.afterPreflight(tx);
            }

            // 1. Seed 8 canonical healthcare categories
            const categoryIdBySlug = new Map<string, string>();
            for (const cat of SEED_CATEGORIES) {
              const saved = await tx.category.upsert({
                where: { slug: cat.slug },
                update: {
                  name: cat.name,
                  description: cat.description,
                  iconName: cat.iconName,
                  sortOrder: cat.sortOrder,
                  isActive: true,
                },
                create: {
                  name: cat.name,
                  slug: cat.slug,
                  description: cat.description,
                  iconName: cat.iconName,
                  sortOrder: cat.sortOrder,
                  isActive: true,
                },
              });
              categoryIdBySlug.set(cat.slug, saved.id);
            }

            // 2. Seed synthetic medicines, inventory batches, and MedicineImage records
            let batchCount = 0;
            let imageCount = 0;

            for (const med of SEED_MEDICINES) {
              const categoryId = categoryIdBySlug.get(med.categorySlug);
              if (!categoryId) {
                throw new Error(`Missing seeded category for slug: ${med.categorySlug}`);
              }

              const savedMed = await tx.medicine.upsert({
                where: { slug: med.slug },
                update: {
                  categoryId,
                  name: med.name,
                  genericName: med.genericName,
                  manufacturer: med.manufacturer,
                  form: med.form,
                  strength: med.strength,
                  packSize: med.packSize,
                  pricePaise: med.pricePaise,
                  mrpPaise: med.mrpPaise,
                  requiresPrescription: med.requiresPrescription,
                  description: med.description,
                  dosageSummary: med.description,
                  sideEffects: "Synthetic catalogue record — consult a licensed clinician.",
                  storageInstructions: med.storageInstructions,
                  imageUrl: med.imageUrl,
                  collectionTags: med.collectionTags,
                  isActive: true,
                },
                create: {
                  categoryId,
                  name: med.name,
                  slug: med.slug,
                  genericName: med.genericName,
                  manufacturer: med.manufacturer,
                  form: med.form,
                  strength: med.strength,
                  packSize: med.packSize,
                  pricePaise: med.pricePaise,
                  mrpPaise: med.mrpPaise,
                  requiresPrescription: med.requiresPrescription,
                  description: med.description,
                  dosageSummary: med.description,
                  sideEffects: "Synthetic catalogue record — consult a licensed clinician.",
                  storageInstructions: med.storageInstructions,
                  imageUrl: med.imageUrl,
                  collectionTags: med.collectionTags,
                  isActive: true,
                },
              });

              const activeBatchNumbers = med.batches.map((b) => b.batchNumber);
              for (const batch of med.batches) {
                await tx.inventoryBatch.upsert({
                  where: {
                    medicineId_batchNumber: {
                      medicineId: savedMed.id,
                      batchNumber: batch.batchNumber,
                    },
                  },
                  update: {
                    quantityAvailable: batch.quantityAvailable,
                    quantityReserved: batch.quantityReserved,
                    expiryDate: new Date(`${batch.expiryDate}T23:59:59.000Z`),
                  },
                  create: {
                    medicineId: savedMed.id,
                    batchNumber: batch.batchNumber,
                    quantityAvailable: batch.quantityAvailable,
                    quantityReserved: batch.quantityReserved,
                    expiryDate: new Date(`${batch.expiryDate}T23:59:59.000Z`),
                  },
                });
                batchCount += 1;
              }

              await tx.inventoryBatch.deleteMany({
                where: {
                  medicineId: savedMed.id,
                  batchNumber: { notIn: activeBatchNumbers },
                  reservations: { none: {} },
                  orderItems: { none: {} },
                },
              });

              await tx.medicineImage.deleteMany({
                where: { medicineId: savedMed.id },
              });
              await tx.medicineImage.createMany({
                data: [
                  {
                    medicineId: savedMed.id,
                    url: med.imageUrl,
                    altText: med.imageAlt,
                    isPrimary: true,
                    sortOrder: 0,
                  },
                  {
                    medicineId: savedMed.id,
                    url: `/images/categories/${med.categorySlug}.webp`,
                    altText: `${med.name} — ${med.categorySlug.replace(/-/g, " ")} studio range`,
                    isPrimary: false,
                    sortOrder: 1,
                  },
                ],
              });
              imageCount += 2;
            }

            await tx.category.deleteMany({
              where: {
                slug: { notIn: SEED_CATEGORIES.map((c) => c.slug) },
                medicines: { none: {} },
              },
            });

            if (options?.hooks?.afterCatalogueWrites) {
              await options.hooks.afterCatalogueWrites(tx);
            }

            if (options?.hooks?.beforeUserWrites) {
              await options.hooks.beforeUserWrites(tx);
            }

            // 3. Create new synthetic demo accounts (marked isSeedManaged: true) or safely update verified seed-owned ones
            for (const account of syntheticUsers) {
              const verifiedExisting = existingSeedUsers.get(account.email);
              const user = verifiedExisting
                ? await tx.user.update({
                    where: { id: verifiedExisting.id },
                    data: {
                      name: account.name,
                      phone: account.phone,
                      passwordHash,
                      isActive: true,
                    },
                  })
                : await tx.user.create({
                    data: {
                      name: account.name,
                      email: account.email,
                      phone: account.phone,
                      passwordHash,
                      role: account.role,
                      isActive: true,
                      isSeedManaged: true,
                    },
                  });

              if (account.role === UserRole.CUSTOMER) {
                await tx.cart.upsert({
                  where: { userId: user.id },
                  update: {},
                  create: { userId: user.id },
                });

                const existingAddr = await tx.address.findFirst({
                  where: { userId: user.id, label: "Home (Synthetic)" },
                });
                if (!existingAddr) {
                  await tx.address.create({
                    data: {
                      userId: user.id,
                      label: "Home (Synthetic)",
                      recipientName: account.name,
                      phone: account.phone,
                      line1: "402 Sapphire Residency, Jubilee Hills",
                      line2: "Road No. 36",
                      city: "Hyderabad",
                      state: "Telangana",
                      postalCode: "500033",
                      isDefault: true,
                    },
                  });
                }
              }
            }

            const totalUsers = await tx.user.count();
            return { batchCount, imageCount, totalUsers };
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            maxWait: 10_000,
            timeout: 60_000,
          }
        );
        break;
      } catch (error) {
        if (error instanceof SeedOwnershipError) {
          throw error;
        }
        if (isUniqueConstraintError(error)) {
          throw new SeedOwnershipError(
            "Seed aborted and rolled back: conflicting account creation detected for a synthetic demo email; existing account was preserved untouched."
          );
        }
        if (isSerializationConflictError(error) && attempt < MAX_SEED_TRANSACTION_ATTEMPTS) {
          await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
          continue;
        }
        throw error;
      }
    }

    console.log(
      `Seeded ${SEED_CATEGORIES.length} categories, ${SEED_MEDICINES.length} medicines (${summary.batchCount} batches, ${summary.imageCount} images). Total user accounts: ${summary.totalUsers}; non-seed user accounts untouched.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectExecution =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  loadLocalEnvForNonProd();
  runSeed().catch((err) => {
    console.error("Seed failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
