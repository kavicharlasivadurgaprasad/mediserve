import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { DeliveryPartnerAvailability, Prisma, PrismaClient, UserRole } from "@prisma/client";
import { z } from "zod";
import { buildPgPoolConfig } from "../../src/lib/db";

export interface ProvisionCliConfig {
  role: UserRole;
  minPasswordLength: number;
  passwordLabel: string;
  defaultPasswordEnv: string;
  usageExample: string;
  source: string;
  eventName: string;
  auditAction: string;
  title: string;
}

export class DuplicateProvisionEmailError extends Error {
  readonly email: string;
  readonly existingRole: UserRole;

  constructor(email: string, existingRole: UserRole) {
    super(
      `Account already exists for "${email}" (current role: ${existingRole}). Existing accounts cannot be overwritten or promoted via provisioning scripts.`
    );
    this.name = "DuplicateProvisionEmailError";
    this.email = email;
    this.existingRole = existingRole;
  }
}

export class ProvisionValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Validation failed:\n${issues.map((item) => `- ${item}`).join("\n")}`);
    this.name = "ProvisionValidationError";
    this.issues = issues;
  }
}

export function loadLocalEnvFile() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

export function getCliArgValue(argv: string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= argv.length) return undefined;
  return argv[idx + 1];
}

export function hasCliFlag(argv: string[], flag: string): boolean {
  return argv.includes(flag);
}

export async function provisionStaffMemberCreateOnly(
  prisma: PrismaClient,
  config: ProvisionCliConfig,
  input: {
    email?: string;
    name?: string;
    phone?: string;
    password?: string;
    mustChangePassword?: boolean;
  }
) {
  const schema = z.object({
    email: z.string().trim().toLowerCase().email("Valid email required (--email)"),
    name: z.string().trim().min(2, "Full name required (--name)").max(80),
    phone: z.string().trim().max(24).optional(),
    password: z
      .string()
      .min(
        config.minPasswordLength,
        `${config.passwordLabel} must be at least ${config.minPasswordLength} characters`
      )
      .regex(/[A-Z]/, "Password must contain an uppercase letter")
      .regex(/[a-z]/, "Password must contain a lowercase letter")
      .regex(/[0-9]/, "Password must contain a digit")
      .regex(/[^A-Za-z0-9]/, "Password must contain a symbol"),
  });

  const parsed = schema.safeParse({
    email: input.email,
    name: input.name,
    phone: input.phone,
    password: input.password ?? "",
  });

  if (!parsed.success) {
    throw new ProvisionValidationError(
      parsed.error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
    );
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const mustChangePassword = Boolean(input.mustChangePassword);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { email: parsed.data.email },
        select: { id: true, role: true },
      });

      if (existing) {
        await tx.auditLog.create({
          data: {
            actorId: null,
            actorRole: UserRole.ADMIN,
            action: "STAFF_PROVISION_REJECTED_EXISTING_EMAIL_CLI",
            entityType: "User",
            entityId: existing.id,
            metadata: {
              email: parsed.data.email,
              existingRole: existing.role,
              attemptedRole: config.role,
              source: config.source,
            },
          },
        });

        return {
          created: false as const,
          existingRole: existing.role,
          email: parsed.data.email,
        };
      }

      const createdUser = await tx.user.create({
        data: {
          name: parsed.data.name,
          email: parsed.data.email,
          phone: parsed.data.phone ?? null,
          passwordHash,
          role: config.role,
          ...(config.role === UserRole.DELIVERY_PARTNER
            ? { deliveryAvailability: DeliveryPartnerAvailability.AVAILABLE }
            : {}),
          isActive: true,
          mustChangePassword,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          deliveryAvailability: true,
          isActive: true,
          mustChangePassword: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: createdUser.id,
          actorRole: UserRole.ADMIN,
          action: config.auditAction,
          entityType: "User",
          entityId: createdUser.id,
          metadata: {
            email: createdUser.email,
            assignedRole: config.role,
            mustChangePassword,
            source: config.source,
          },
        },
      });

      return {
        created: true as const,
        user: createdUser,
      };
    });

    if (!result.created) {
      throw new DuplicateProvisionEmailError(result.email, result.existingRole);
    }

    return result.user;
  } catch (error) {
    if (error instanceof DuplicateProvisionEmailError) {
      throw error;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new DuplicateProvisionEmailError(parsed.data.email, config.role);
    }
    throw error;
  }
}

export async function runProvisionCli(config: ProvisionCliConfig): Promise<void> {
  loadLocalEnvFile();

  const argv = process.argv.slice(2);
  const email = getCliArgValue(argv, "--email");
  const name = getCliArgValue(argv, "--name");
  const phone = getCliArgValue(argv, "--phone");
  const mustChangePassword = hasCliFlag(argv, "--must-change-password");
  const passwordEnvName = getCliArgValue(argv, "--password-env") ?? config.defaultPasswordEnv;
  const rawPassword = process.env[passwordEnvName];

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL environment variable is required.");
    process.exitCode = 1;
    return;
  }

  const adapter = new PrismaPg(buildPgPoolConfig(connectionString));
  const prisma = new PrismaClient({ adapter });

  try {
    const user = await provisionStaffMemberCreateOnly(prisma, config, {
      email,
      name,
      phone,
      password: rawPassword,
      mustChangePassword,
    });

    console.log(
      JSON.stringify({
        event: config.eventName,
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        ...(config.role === UserRole.DELIVERY_PARTNER
          ? { availability: user.deliveryAvailability }
          : {}),
        isActive: user.isActive,
        mustChangePassword: user.mustChangePassword,
      })
    );
  } catch (error) {
    if (error instanceof ProvisionValidationError) {
      console.error(`Controlled ${config.title} Provisioning Validation Failed:`);
      for (const issue of error.issues) {
        console.error(`- ${issue}`);
      }
      console.error(`\nUsage: ${passwordEnvName}="<StrongPassword>" ${config.usageExample}`);
      process.exitCode = 1;
      return;
    }
    if (error instanceof DuplicateProvisionEmailError) {
      console.error(`Provisioning Rejected: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}
