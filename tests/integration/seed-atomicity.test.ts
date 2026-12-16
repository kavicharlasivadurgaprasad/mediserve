// @vitest-environment node
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, UserRole } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { buildPgPoolConfig } from "@/lib/db";
import { resolveIntegrationDatabaseTarget } from "@/lib/seed-config.mjs";
import { runSeed, SeedOwnershipError } from "../../prisma/seed";

const DEMO_EMAILS = [
  "patient.demo@mediserve.local",
  "pharmacist.demo@mediserve.local",
  "admin.demo@mediserve.local",
  "delivery.demo@mediserve.local",
];

function createIsolatedDbClient(dbUrl: string): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg(buildPgPoolConfig(dbUrl, { NODE_ENV: "test" })),
  });
}

describe("Real PostgreSQL Atomic & Concurrency-Safe Seed Transactions", () => {
  const { targetUrl } = resolveIntegrationDatabaseTarget(process.env);
  const verifyClient = createIsolatedDbClient(targetUrl);
  const seedPasswordInitial = "AtomicSeedPass#1234";
  const seedPasswordUpdated = "AtomicSeedPass#5678";

  const seedEnv = (password: string) => ({
    NODE_ENV: "test",
    DEMO_SEED_DATABASE_URL: targetUrl,
    DEMO_ADMIN_PASSWORD: password,
  });

  /**
   * Plants deterministic pre-seed sentinel state across Category, Medicine, InventoryBatch
   * (modified quantity on existing batch + temporary obsolete batch), and MedicineImage
   * so any leakage of writes outside the rolled-back transaction fails immediately.
   */
  async function plantCatalogueSentinels(tag: string) {
    await verifyClient.category.update({
      where: { slug: "vitamins-supplements" },
      data: { description: `SENTINEL_CAT_${tag}` },
    });

    const allerfree = await verifyClient.medicine.update({
      where: { slug: "allerfree-cetirizine-10" },
      data: { name: `SENTINEL_MED_${tag}` },
      select: { id: true },
    });

    await verifyClient.inventoryBatch.update({
      where: {
        medicineId_batchNumber: {
          medicineId: allerfree.id,
          batchNumber: "SYN-ALLER-B1",
        },
      },
      data: { quantityAvailable: 777 },
    });

    await verifyClient.inventoryBatch.upsert({
      where: {
        medicineId_batchNumber: {
          medicineId: allerfree.id,
          batchNumber: "SYN-SENTINEL-OBSOLETE",
        },
      },
      update: { quantityAvailable: 13, quantityReserved: 0 },
      create: {
        medicineId: allerfree.id,
        batchNumber: "SYN-SENTINEL-OBSOLETE",
        quantityAvailable: 13,
        quantityReserved: 0,
        expiryDate: new Date("2028-01-01T23:59:59.000Z"),
      },
    });

    await verifyClient.medicineImage.deleteMany({
      where: { medicineId: allerfree.id },
    });
    await verifyClient.medicineImage.create({
      data: {
        medicineId: allerfree.id,
        url: "/images/sentinel-rollback.webp",
        altText: `SENTINEL_IMG_${tag}`,
        isPrimary: true,
        sortOrder: 9,
      },
    });

    const [totalBatchesBefore, totalImagesBefore] = await Promise.all([
      verifyClient.inventoryBatch.count(),
      verifyClient.medicineImage.count(),
    ]);

    return { allerfreeId: allerfree.id, totalBatchesBefore, totalImagesBefore };
  }

  async function assertCatalogueSentinelsIntact(
    tag: string,
    baseline: { allerfreeId: string; totalBatchesBefore: number; totalImagesBefore: number }
  ) {
    const [catAfter, medAfter, b1After, obsAfter, imgsAfter, totalBatchesAfter, totalImagesAfter] =
      await Promise.all([
        verifyClient.category.findUnique({
          where: { slug: "vitamins-supplements" },
          select: { description: true },
        }),
        verifyClient.medicine.findUnique({
          where: { slug: "allerfree-cetirizine-10" },
          select: { name: true },
        }),
        verifyClient.inventoryBatch.findUnique({
          where: {
            medicineId_batchNumber: {
              medicineId: baseline.allerfreeId,
              batchNumber: "SYN-ALLER-B1",
            },
          },
          select: { quantityAvailable: true },
        }),
        verifyClient.inventoryBatch.findUnique({
          where: {
            medicineId_batchNumber: {
              medicineId: baseline.allerfreeId,
              batchNumber: "SYN-SENTINEL-OBSOLETE",
            },
          },
          select: { quantityAvailable: true },
        }),
        verifyClient.medicineImage.findMany({
          where: { medicineId: baseline.allerfreeId },
          select: { url: true, altText: true, sortOrder: true },
        }),
        verifyClient.inventoryBatch.count(),
        verifyClient.medicineImage.count(),
      ]);

    expect(catAfter?.description).toBe(`SENTINEL_CAT_${tag}`);
    expect(medAfter?.name).toBe(`SENTINEL_MED_${tag}`);
    expect(b1After?.quantityAvailable).toBe(777);
    expect(obsAfter?.quantityAvailable).toBe(13);
    expect(imgsAfter).toEqual([
      {
        url: "/images/sentinel-rollback.webp",
        altText: `SENTINEL_IMG_${tag}`,
        sortOrder: 9,
      },
    ]);
    expect(totalBatchesAfter).toBe(baseline.totalBatchesBefore);
    expect(totalImagesAfter).toBe(baseline.totalImagesBefore);
  }

  /**
   * Temporarily parks pre-existing demo email rows by renaming only `email` (never touching
   * `User.id` or immutable `AuditLog` rows), executes `fn` against clean email slots, deletes any
   * newly created temporary demo user rows (which have zero audit/order references), and restores
   * the original rows cleanly.
   */
  async function withParkedDemoUsers(fn: () => Promise<void>): Promise<void> {
    const parked: Array<{ id: string; originalEmail: string }> = [];
    const nonce = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    for (const email of DEMO_EMAILS) {
      const existing = await verifyClient.user.findUnique({
        where: { email },
        select: { id: true },
      });
      if (existing) {
        await verifyClient.user.update({
          where: { id: existing.id },
          data: { email: `parked.${nonce}.${email}` },
        });
        parked.push({ id: existing.id, originalEmail: email });
      }
    }

    try {
      await fn();
    } finally {
      await verifyClient.user.deleteMany({
        where: {
          email: { in: DEMO_EMAILS },
          auditLogs: { none: {} },
          orders: { none: {} },
        },
      });
      for (const row of parked) {
        await verifyClient.user.update({
          where: { id: row.id },
          data: { email: row.originalEmail },
        });
      }
    }
  }

  afterAll(async () => {
    await runSeed({ env: seedEnv(seedPasswordInitial) });
    await verifyClient.$disconnect();
  }, 30_000);

  it("Test A: rolls back all catalogue, inventory batch, image, and user writes when a synthetic email is concurrently registered mid-seed", async () => {
    await withParkedDemoUsers(async () => {
      const baseline = await plantCatalogueSentinels("TEST_A");
      const concurrentClient = createIsolatedDbClient(targetUrl);
      const concurrentPasswordHash = await bcrypt.hash("ConcurrentUserSecret#99", 10);

      try {
        await expect(
          runSeed({
            env: seedEnv(seedPasswordInitial),
            hooks: {
              beforeUserWrites: async (tx) => {
                // Inside Tx1 before abort, category, inventory batch, obsolete deletion, and image writes are visible on `tx`
                const [txCat, txB1, txObs, txImgs] = await Promise.all([
                  tx.category.findUnique({
                    where: { slug: "vitamins-supplements" },
                    select: { description: true },
                  }),
                  tx.inventoryBatch.findUnique({
                    where: {
                      medicineId_batchNumber: {
                        medicineId: baseline.allerfreeId,
                        batchNumber: "SYN-ALLER-B1",
                      },
                    },
                    select: { quantityAvailable: true },
                  }),
                  tx.inventoryBatch.findUnique({
                    where: {
                      medicineId_batchNumber: {
                        medicineId: baseline.allerfreeId,
                        batchNumber: "SYN-SENTINEL-OBSOLETE",
                      },
                    },
                  }),
                  tx.medicineImage.findMany({
                    where: { medicineId: baseline.allerfreeId },
                  }),
                ]);
                expect(txCat?.description).not.toBe("SENTINEL_CAT_TEST_A");
                expect(txB1?.quantityAvailable).not.toBe(777);
                expect(txObs).toBeNull();
                expect(txImgs).toHaveLength(2);

                // Concurrent session registers delivery.demo@mediserve.local after Tx1 preflight & catalogue writes
                await concurrentClient.user.create({
                  data: {
                    name: "Concurrent Registered User",
                    email: "delivery.demo@mediserve.local",
                    passwordHash: concurrentPasswordHash,
                    role: UserRole.DELIVERY_PARTNER,
                    isActive: false,
                    isSeedManaged: false,
                  },
                });
              },
            },
          })
        ).rejects.toThrow(SeedOwnershipError);

        // Verify ALL category, medicine, inventory batch, and medicine image writes rolled back
        await assertCatalogueSentinelsIntact("TEST_A", baseline);

        // Verify NO partial synthetic demo users were committed by the aborted seed
        const otherDemoUsers = await verifyClient.user.findMany({
          where: {
            email: {
              in: [
                "patient.demo@mediserve.local",
                "pharmacist.demo@mediserve.local",
                "admin.demo@mediserve.local",
              ],
            },
          },
        });
        expect(otherDemoUsers).toHaveLength(0);

        // Verify concurrently registered account retains exact passwordHash, role, activation state, and isSeedManaged=false
        const concurrentUser = await verifyClient.user.findUnique({
          where: { email: "delivery.demo@mediserve.local" },
        });
        expect(concurrentUser).not.toBeNull();
        expect(concurrentUser?.passwordHash).toBe(concurrentPasswordHash);
        expect(concurrentUser?.role).toBe(UserRole.DELIVERY_PARTNER);
        expect(concurrentUser?.isActive).toBe(false);
        expect(concurrentUser?.isSeedManaged).toBe(false);
      } finally {
        await concurrentClient.$disconnect();
      }
    });
  }, 30_000);

  it("Test B: rolls back all catalogue, inventory batch, and image mutations when a later operation fails inside the transaction", async () => {
    const baseline = await plantCatalogueSentinels("TEST_B");

    await expect(
      runSeed({
        env: seedEnv(seedPasswordInitial),
        hooks: {
          afterCatalogueWrites: async (tx) => {
            const [txMed, txB1, txObs, txImgs] = await Promise.all([
              tx.medicine.findUnique({
                where: { slug: "allerfree-cetirizine-10" },
                select: { name: true },
              }),
              tx.inventoryBatch.findUnique({
                where: {
                  medicineId_batchNumber: {
                    medicineId: baseline.allerfreeId,
                    batchNumber: "SYN-ALLER-B1",
                  },
                },
                select: { quantityAvailable: true },
              }),
              tx.inventoryBatch.findUnique({
                where: {
                  medicineId_batchNumber: {
                    medicineId: baseline.allerfreeId,
                    batchNumber: "SYN-SENTINEL-OBSOLETE",
                  },
                },
              }),
              tx.medicineImage.findMany({
                where: { medicineId: baseline.allerfreeId },
              }),
            ]);
            expect(txMed?.name).toBe("AllerFree 10");
            expect(txB1?.quantityAvailable).not.toBe(777);
            expect(txObs).toBeNull();
            expect(txImgs).toHaveLength(2);
            throw new Error("FORCED_MID_SEED_FAILURE");
          },
        },
      })
    ).rejects.toThrow("FORCED_MID_SEED_FAILURE");

    await assertCatalogueSentinelsIntact("TEST_B", baseline);
  }, 30_000);

  it("Test D: fails closed with zero persistent changes to catalogue, inventory, images, or existing user when unowned email exists", async () => {
    await withParkedDemoUsers(async () => {
      const baseline = await plantCatalogueSentinels("TEST_D");

      const preservedHash = await bcrypt.hash("RealCustomerHash#2026", 10);
      await verifyClient.user.create({
        data: {
          name: "Preexisting Unowned Customer",
          email: "patient.demo@mediserve.local",
          passwordHash: preservedHash,
          role: UserRole.CUSTOMER,
          isActive: false,
          isSeedManaged: false,
        },
      });

      await expect(runSeed({ env: seedEnv(seedPasswordInitial) })).rejects.toThrow(
        SeedOwnershipError
      );

      await assertCatalogueSentinelsIntact("TEST_D", baseline);

      const existingAfter = await verifyClient.user.findUnique({
        where: { email: "patient.demo@mediserve.local" },
      });
      expect(existingAfter?.passwordHash).toBe(preservedHash);
      expect(existingAfter?.isActive).toBe(false);
      expect(existingAfter?.isSeedManaged).toBe(false);
    });
  }, 30_000);

  it("Test C: commits canonical catalogue, batches, images + isSeedManaged=true accounts and executes idempotently on re-seed", async () => {
    await withParkedDemoUsers(async () => {
      await plantCatalogueSentinels("TEST_C");

      // Run 1: creates clean synthetic demo accounts and commits canonical catalogue, batches, and images
      await runSeed({ env: seedEnv(seedPasswordInitial) });

      const [catCount, medCount, users1, restoredCat, restoredMed] = await Promise.all([
        verifyClient.category.count(),
        verifyClient.medicine.count(),
        verifyClient.user.findMany({ where: { email: { in: DEMO_EMAILS } } }),
        verifyClient.category.findUnique({ where: { slug: "vitamins-supplements" } }),
        verifyClient.medicine.findUnique({
          where: { slug: "allerfree-cetirizine-10" },
          include: { batches: true, images: { orderBy: { sortOrder: "asc" } } },
        }),
      ]);

      expect(catCount).toBe(8);
      expect(medCount).toBe(35);
      expect(restoredCat?.description).not.toContain("SENTINEL_");
      expect(restoredMed?.name).toBe("AllerFree 10");
      expect(
        restoredMed?.batches.find((b) => b.batchNumber === "SYN-SENTINEL-OBSOLETE")
      ).toBeUndefined();
      expect(
        restoredMed?.batches.find((b) => b.batchNumber === "SYN-ALLER-B1")?.quantityAvailable
      ).not.toBe(777);
      expect(restoredMed?.images).toHaveLength(2);
      expect(restoredMed?.images[0]?.url).toBe("/images/medicines/allerfree-cetirizine-10.webp");
      expect(users1).toHaveLength(4);

      for (const u of users1) {
        expect(u.isSeedManaged).toBe(true);
        expect(u.isActive).toBe(true);
        expect(await bcrypt.compare(seedPasswordInitial, u.passwordHash)).toBe(true);
      }

      // Run 2: idempotent re-seed on verified isSeedManaged=true accounts with updated password
      await runSeed({ env: seedEnv(seedPasswordUpdated) });

      const users2 = await verifyClient.user.findMany({ where: { email: { in: DEMO_EMAILS } } });
      expect(users2).toHaveLength(4);
      for (const u of users2) {
        expect(u.isSeedManaged).toBe(true);
        expect(await bcrypt.compare(seedPasswordUpdated, u.passwordHash)).toBe(true);
      }
    });
  }, 30_000);
});
