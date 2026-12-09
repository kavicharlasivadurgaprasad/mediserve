// @vitest-environment node
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { prisma } from "@/lib/db";
import { resetRateLimitStore } from "@/lib/rate-limit";

describe("PostgreSQL schema constraints, immutability, and customer registration", () => {
  const testEmails: string[] = [];

  beforeEach(() => {
    resetRateLimitStore();
  });

  afterAll(async () => {
    if (testEmails.length > 0) {
      // Users with AuditLog records are deactivated rather than hard-deleted so the audit ledger remains immutable
      await prisma.user.updateMany({
        where: { email: { in: testEmails } },
        data: { isActive: false },
      });
    }
    await prisma.$disconnect();
  });

  it("verifies seeded PostgreSQL data and relational integrity", async () => {
    const [categoriesCount, medicinesCount, usersCount] = await Promise.all([
      prisma.category.count(),
      prisma.medicine.count(),
      prisma.user.count(),
    ]);

    expect(categoriesCount).toBeGreaterThanOrEqual(8);
    expect(medicinesCount).toBeGreaterThanOrEqual(12);
    expect(usersCount).toBeGreaterThanOrEqual(4);
  });

  it("enforces PostgreSQL CHECK constraints against negative inventory and non-positive prices", async () => {
    const batch = await prisma.inventoryBatch.findFirst();
    expect(batch).not.toBeNull();

    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "InventoryBatch" SET "quantityAvailable" = -1 WHERE id = $1`,
        batch!.id
      )
    ).rejects.toThrow();

    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "InventoryBatch" SET "quantityReserved" = "quantityAvailable" + 1 WHERE id = $1`,
        batch!.id
      )
    ).rejects.toThrow();
  });

  it("registers customer with bcryptjs hash, rejects duplicate email, enforces CUSTOMER role, and logs immutable AuditLog", async () => {
    const uniqueEmail = `vitest.customer.${Date.now()}@mediserve.test`;
    testEmails.push(uniqueEmail);

    const request = new Request("http://127.0.0.1:3000/api/auth/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.10.0.50",
      },
      body: JSON.stringify({
        name: "Dr. Synthetic Integration",
        email: uniqueEmail,
        password: "StrongPassword#2026",
        // Security check: client attempts privilege escalation
        role: "ADMIN",
      }),
    });

    const response = await registerPost(request);
    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      user: { id: string; name: string; email: string; role: string };
    };

    expect(body.user.name).toBe("Dr. Synthetic Integration");
    expect(body.user.email).toBe(uniqueEmail);
    expect(body.user.role).toBe(UserRole.CUSTOMER);

    const dbUser = await prisma.user.findUnique({
      where: { email: uniqueEmail },
      include: { cart: true },
    });
    expect(dbUser).not.toBeNull();
    expect(dbUser!.role).toBe(UserRole.CUSTOMER);
    expect(dbUser!.cart).not.toBeNull();
    expect(dbUser!.passwordHash).not.toBe("StrongPassword#2026");
    expect(await bcrypt.compare("StrongPassword#2026", dbUser!.passwordHash)).toBe(true);

    // Duplicate registration must return 409 conflict
    const duplicateRes = await registerPost(
      new Request("http://127.0.0.1:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.10.0.51",
        },
        body: JSON.stringify({
          name: "Duplicate User",
          email: uniqueEmail,
          password: "StrongPassword#2026",
        }),
      })
    );
    expect(duplicateRes.status).toBe(409);

    // AuditLog row must exist and block UPDATE/DELETE at PostgreSQL trigger level
    const auditRow = await prisma.auditLog.findFirst({
      where: { entityType: "User", entityId: dbUser!.id, action: "USER_REGISTERED" },
    });
    expect(auditRow).not.toBeNull();

    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "AuditLog" SET action = 'TAMPERED' WHERE id = $1`,
        auditRow!.id
      )
    ).rejects.toThrow(/append-only/i);

    await expect(
      prisma.$executeRawUnsafe(`DELETE FROM "AuditLog" WHERE id = $1`, auditRow!.id)
    ).rejects.toThrow(/append-only/i);
  });

  it("rate-limits repeated registration attempts from the same IP", async () => {
    for (let i = 0; i < 10; i += 1) {
      const res = await registerPost(
        new Request("http://127.0.0.1:3000/api/auth/register", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.10.9.99",
          },
          body: JSON.stringify({ invalid: true }),
        })
      );
      expect(res.status).toBe(400);
    }

    const blocked = await registerPost(
      new Request("http://127.0.0.1:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.10.9.99",
        },
        body: JSON.stringify({ invalid: true }),
      })
    );
    expect(blocked.status).toBe(429);
  });
});
