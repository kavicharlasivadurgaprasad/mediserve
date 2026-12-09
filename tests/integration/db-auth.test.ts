// @vitest-environment node
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as categoriesGet } from "@/app/api/categories/route";
import { GET as medicineBySlugGet } from "@/app/api/medicines/[slug]/route";
import { GET as medicinesGet } from "@/app/api/medicines/route";
import { prisma } from "@/lib/db";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { catalogueServerService } from "@/services/catalogue.server";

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

    expect(categoriesCount).toBe(8);
    expect(medicinesCount).toBe(35);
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

  it("queries database-backed categories, multi-batch FEFO availability, filters, sorting, and pagination", async () => {
    const categories = await catalogueServerService.listCategories();
    expect(categories).toHaveLength(8);
    expect(categories.reduce((sum, c) => sum + c.medicineCount, 0)).toBe(35);

    const page1 = await catalogueServerService.queryMedicines({ page: 1, pageSize: 12 });
    const page2 = await catalogueServerService.queryMedicines({ page: 2, pageSize: 12 });
    expect(page1.total).toBe(35);
    expect(page1.totalPages).toBe(3);
    expect(page1.items).toHaveLength(12);
    expect(page2.items).toHaveLength(12);
    expect(page1.items[0]?.id).not.toBe(page2.items[0]?.id);

    // Multi-batch with expired batch excluded (30 expired + 18 + 30 = 48 sellable units)
    const calciwell = await catalogueServerService.getMedicineBySlug("calciwell-d3-60k-softgels");
    expect(calciwell).not.toBeNull();
    expect(calciwell!.inStock).toBe(true);
    expect(calciwell!.availableUnits).toBe(48);

    // Expired-only batch excluded from sellable stock
    const septispray = await catalogueServerService.getMedicineBySlug(
      "septispray-povidone-iodine-mist"
    );
    expect(septispray).not.toBeNull();
    expect(septispray!.inStock).toBe(false);
    expect(septispray!.availableUnits).toBe(0);

    // Fully reserved stock excluded when inStockOnly=true
    const reservedItem = await catalogueServerService.getMedicineBySlug("cardioease-amlodipine-5");
    expect(reservedItem).not.toBeNull();
    expect(reservedItem!.inStock).toBe(false);
    expect(reservedItem!.availableUnits).toBe(0);

    const inStockResults = await catalogueServerService.queryMedicines({
      inStockOnly: true,
      pageSize: 50,
    });
    expect(inStockResults.items.every((m) => m.inStock && m.availableUnits > 0)).toBe(true);
    expect(inStockResults.items.some((m) => m.slug === "septispray-povidone-iodine-mist")).toBe(
      false
    );
    expect(inStockResults.items.some((m) => m.slug === "cardioease-amlodipine-5")).toBe(false);

    // Search + category + Rx + price filter + sort
    const searchRes = await catalogueServerService.queryMedicines({
      search: "Paracetamol",
      rx: "otc",
    });
    expect(searchRes.items.some((m) => m.slug === "thermocare-paracetamol-650")).toBe(true);

    const priceSorted = await catalogueServerService.queryMedicines({
      category: "health-devices",
      sort: "price-desc",
      minPricePaise: 10000,
      maxPricePaise: 300000,
    });
    expect(priceSorted.items.length).toBeGreaterThan(1);
    for (let i = 1; i < priceSorted.items.length; i += 1) {
      expect(priceSorted.items[i - 1]!.pricePaise).toBeGreaterThanOrEqual(
        priceSorted.items[i]!.pricePaise
      );
    }

    const unknown = await catalogueServerService.getMedicineBySlug("nonexistent-medicine-slug");
    expect(unknown).toBeNull();
  });

  it("serves safe catalogue API payloads and validates bad inputs cleanly", async () => {
    const catRes = await categoriesGet();
    expect(catRes.status).toBe(200);
    expect(catRes.headers.get("cache-control")).toBe("no-store");
    const catBody = (await catRes.json()) as { categories: Array<{ slug: string }> };
    expect(catBody.categories).toHaveLength(8);

    const medRes = await medicinesGet(
      new NextRequest("http://127.0.0.1:3000/api/medicines?rx=rx&sort=price-asc&pageSize=5")
    );
    expect(medRes.status).toBe(200);
    const medText = await medRes.text();
    expect(medText).not.toContain("SYN-D3-EXP0");
    expect(medText).not.toContain("mediserve_dev");
    const medBody = JSON.parse(medText) as {
      items: Array<{ requiresPrescription: boolean }>;
      total: number;
    };
    expect(medBody.items.length).toBe(5);
    expect(medBody.items.every((m) => m.requiresPrescription)).toBe(true);

    const badFilterRes = await medicinesGet(
      new NextRequest("http://127.0.0.1:3000/api/medicines?minPricePaise=50000&maxPricePaise=1000")
    );
    expect(badFilterRes.status).toBe(400);

    const detailRes = await medicineBySlugGet(
      new Request("http://127.0.0.1:3000/api/medicines/calciwell-d3-60k-softgels"),
      { params: Promise.resolve({ slug: "calciwell-d3-60k-softgels" }) }
    );
    expect(detailRes.status).toBe(200);

    const missingRes = await medicineBySlugGet(
      new Request("http://127.0.0.1:3000/api/medicines/missing-product"),
      { params: Promise.resolve({ slug: "missing-product" }) }
    );
    expect(missingRes.status).toBe(404);
  });
});
