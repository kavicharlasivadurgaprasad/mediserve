import path from "node:path";
import fs from "node:fs";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { DeliveryPartnerAvailability, PrismaClient, UserRole } from "@prisma/client";
import { z } from "zod";

const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return undefined;
  return process.argv[idx + 1];
}

const argsSchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email required (--email)"),
  name: z.string().trim().min(2, "Full name required (--name)").max(80),
  phone: z.string().trim().max(24).optional(),
  password: z
    .string()
    .min(10, "Delivery partner password must be at least 10 characters")
    .regex(/[A-Z]/, "Password must contain an uppercase letter")
    .regex(/[a-z]/, "Password must contain a lowercase letter")
    .regex(/[0-9]/, "Password must contain a digit")
    .regex(/[^A-Za-z0-9]/, "Password must contain a symbol"),
});

async function main() {
  const email = getArgValue("--email");
  const name = getArgValue("--name");
  const phone = getArgValue("--phone");
  const passwordEnvName = getArgValue("--password-env") ?? "DELIVERY_PROVISION_PASSWORD";
  const rawPassword = process.env[passwordEnvName];

  const parsed = argsSchema.safeParse({
    email,
    name,
    phone,
    password: rawPassword ?? "",
  });

  if (!parsed.success) {
    console.error("Controlled Delivery Partner Provisioning Validation Failed:");
    for (const issue of parsed.error.issues) {
      console.error(`- ${issue.path.join(".") || "input"}: ${issue.message}`);
    }
    console.error(
      `\nUsage: ${passwordEnvName}="<StrongPartnerPass1!>" npm run staff:provision-delivery -- --email delivery.ops@mediserve.local --name "Courier Partner"`
    );
    process.exitCode = 1;
    return;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL environment variable is required.");
    process.exitCode = 1;
    return;
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const existing = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { id: true, role: true },
    });

    const user = await prisma.user.upsert({
      where: { email: parsed.data.email },
      update: {
        name: parsed.data.name,
        ...(parsed.data.phone ? { phone: parsed.data.phone } : {}),
        passwordHash,
        role: UserRole.DELIVERY_PARTNER,
        deliveryAvailability: DeliveryPartnerAvailability.AVAILABLE,
        isActive: true,
      },
      create: {
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone ?? null,
        passwordHash,
        role: UserRole.DELIVERY_PARTNER,
        deliveryAvailability: DeliveryPartnerAvailability.AVAILABLE,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        deliveryAvailability: true,
        isActive: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        actorRole: UserRole.ADMIN,
        action: existing ? "STAFF_DELIVERY_UPDATED_CLI" : "STAFF_DELIVERY_PROVISIONED_CLI",
        entityType: "User",
        entityId: user.id,
        metadata: {
          email: user.email,
          previousRole: existing?.role ?? null,
          assignedRole: UserRole.DELIVERY_PARTNER,
          source: "scripts/provision-delivery-partner.ts",
        },
      },
    });

    console.log(
      JSON.stringify({
        event: "delivery_partner_provisioned",
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        availability: user.deliveryAvailability,
        isActive: user.isActive,
      })
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main();
