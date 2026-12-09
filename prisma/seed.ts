import path from "node:path";
import fs from "node:fs";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, MedicineForm, UserRole } from "@prisma/client";
import { SYNTHETIC_CATEGORIES } from "../src/data/categories";
import { SYNTHETIC_MEDICINES } from "../src/data/medicines";

const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});
const prisma = new PrismaClient({ adapter });

function parseExpiryLabel(label: string): Date {
  const match = /Exp\s+(\d{2})\/(\d{4})/i.exec(label);
  if (match) {
    const month = Number(match[1]);
    const year = Number(match[2]);
    return new Date(Date.UTC(year, month, 0, 23, 59, 59));
  }
  return new Date(Date.UTC(2028, 11, 31, 23, 59, 59));
}

async function main() {
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? "MediServe@2026";
  const passwordHash = await bcrypt.hash(demoPassword, 12);

  // 1. Seed Categories (idempotent upsert)
  const categoryIdBySlug = new Map<string, string>();
  for (let i = 0; i < SYNTHETIC_CATEGORIES.length; i += 1) {
    const cat = SYNTHETIC_CATEGORIES[i]!;
    const saved = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        description: cat.tagline,
        iconName: cat.iconKey,
        sortOrder: i + 1,
      },
      create: {
        name: cat.name,
        slug: cat.slug,
        description: cat.tagline,
        iconName: cat.iconKey,
        sortOrder: i + 1,
      },
    });
    categoryIdBySlug.set(cat.slug, saved.id);
  }

  // 2. Seed Synthetic Medicines + Initial Inventory Batches
  for (const med of SYNTHETIC_MEDICINES) {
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
        form: med.form as MedicineForm,
        strength: med.strength,
        packSize: med.packSize,
        pricePaise: med.pricePaise,
        mrpPaise: med.mrpPaise,
        requiresPrescription: med.requiresPrescription,
        dosageSummary: med.shortDescription,
        sideEffects: "Synthetic reference entry — follow licensed clinician guidance.",
        storageInstructions: "Store below 25°C in a dry, cool pharmacy cabinet.",
        imageUrl: `/api/placeholder/${med.slug}`,
        isActive: true,
      },
      create: {
        categoryId,
        name: med.name,
        slug: med.slug,
        genericName: med.genericName,
        manufacturer: med.manufacturer,
        form: med.form as MedicineForm,
        strength: med.strength,
        packSize: med.packSize,
        pricePaise: med.pricePaise,
        mrpPaise: med.mrpPaise,
        requiresPrescription: med.requiresPrescription,
        dosageSummary: med.shortDescription,
        sideEffects: "Synthetic reference entry — follow licensed clinician guidance.",
        storageInstructions: "Store below 25°C in a dry, cool pharmacy cabinet.",
        imageUrl: `/api/placeholder/${med.slug}`,
        isActive: true,
      },
    });

    const batchNumber = `SYN-${med.id.toUpperCase()}-B1`;
    await prisma.inventoryBatch.upsert({
      where: {
        medicineId_batchNumber: {
          medicineId: savedMed.id,
          batchNumber,
        },
      },
      update: {
        quantityAvailable: med.availableUnits,
        expiryDate: parseExpiryLabel(med.nearestExpiryLabel),
      },
      create: {
        medicineId: savedMed.id,
        batchNumber,
        quantityAvailable: med.availableUnits,
        quantityReserved: 0,
        expiryDate: parseExpiryLabel(med.nearestExpiryLabel),
      },
    });
  }

  // 3. Seed Synthetic Role Accounts (idempotent upsert, no PHI/PII)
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

  console.log(
    `Seeded ${SYNTHETIC_CATEGORIES.length} categories, ${SYNTHETIC_MEDICINES.length} medicines, and ${syntheticUsers.length} synthetic role accounts.`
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
