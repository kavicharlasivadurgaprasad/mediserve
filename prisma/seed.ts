import path from "node:path";
import fs from "node:fs";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, UserRole } from "@prisma/client";
import { SEED_CATEGORIES, SEED_MEDICINES } from "./seed-catalogue";

const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

const adapter = new PrismaPg({
  connectionString:
    process.env.DATABASE_URL ??
    "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve?schema=public",
});
const prisma = new PrismaClient({ adapter });

async function main() {
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? "MediServe@2026";
  const passwordHash = await bcrypt.hash(demoPassword, 12);

  // 1. Seed 8 canonical healthcare categories (idempotent upsert, preserves existing accounts)
  const categoryIdBySlug = new Map<string, string>();
  for (const cat of SEED_CATEGORIES) {
    const saved = await prisma.category.upsert({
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

  // 2. Seed synthetic medicines, multiple/expired/reserved inventory batches, and MedicineImage records
  let batchCount = 0;
  let imageCount = 0;

  for (const med of SEED_MEDICINES) {
    const categoryId = categoryIdBySlug.get(med.categorySlug);
    if (!categoryId) {
      throw new Error(`Missing seeded category for slug: ${med.categorySlug}`);
    }

    const savedMed = await prisma.medicine.upsert({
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

    // Upsert inventory batches
    const activeBatchNumbers = med.batches.map((b) => b.batchNumber);
    for (const batch of med.batches) {
      await prisma.inventoryBatch.upsert({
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

    // Remove obsolete batch numbers for this seeded medicine only if no reservations/orders reference them
    await prisma.inventoryBatch.deleteMany({
      where: {
        medicineId: savedMed.id,
        batchNumber: { notIn: activeBatchNumbers },
        reservations: { none: {} },
        orderItems: { none: {} },
      },
    });

    // Refresh MedicineImage records safely for this product
    await prisma.medicineImage.deleteMany({
      where: { medicineId: savedMed.id },
    });
    await prisma.medicineImage.createMany({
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

  // Safely clean up any leftover empty legacy categories not in the 8 canonical categories
  await prisma.category.deleteMany({
    where: {
      slug: { notIn: SEED_CATEGORIES.map((c) => c.slug) },
      medicines: { none: {} },
    },
  });

  // 3. Upsert synthetic baseline role accounts (never deletes or overwrites registered customers!)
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

  for (const account of syntheticUsers) {
    const user = await prisma.user.upsert({
      where: { email: account.email },
      update: {
        name: account.name,
        phone: account.phone,
        role: account.role,
        isActive: true,
      },
      create: {
        name: account.name,
        email: account.email,
        phone: account.phone,
        passwordHash,
        role: account.role,
        isActive: true,
      },
    });

    if (account.role === UserRole.CUSTOMER) {
      await prisma.cart.upsert({
        where: { userId: user.id },
        update: {},
        create: { userId: user.id },
      });

      const existingAddr = await prisma.address.findFirst({
        where: { userId: user.id, label: "Home (Synthetic)" },
      });
      if (!existingAddr) {
        await prisma.address.create({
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

  const totalCustomers = await prisma.user.count();
  console.log(
    `Seeded ${SEED_CATEGORIES.length} categories, ${SEED_MEDICINES.length} medicines (${batchCount} batches, ${imageCount} images). Preserved ${totalCustomers} total user accounts.`
  );
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
