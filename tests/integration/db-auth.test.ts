// @vitest-environment node
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as registerPost } from "@/app/api/auth/register/route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue(null),
}));
import { GET as addressesGet } from "@/app/api/addresses/route";
import { GET as cartGet, POST as cartPost } from "@/app/api/cart/route";
import { GET as categoriesGet } from "@/app/api/categories/route";
import { GET as medicineBySlugGet } from "@/app/api/medicines/[slug]/route";
import { GET as medicinesGet } from "@/app/api/medicines/route";
import { GET as profileGet } from "@/app/api/profile/route";
import { GET as wishlistGet } from "@/app/api/wishlist/route";
import { prisma } from "@/lib/db";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { accountServerService } from "@/services/account.server";
import { cartServerService } from "@/services/cart.server";
import { catalogueServerService } from "@/services/catalogue.server";
import { wishlistServerService } from "@/services/wishlist.server";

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

  it("rate-limits repeated registration attempts and ignores untrusted forwarded-IP spoofing", async () => {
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

    // Changing X-Forwarded-For without TRUST_PROXY=true must NOT bypass rate limiting
    const spoofedBypassAttempt = await registerPost(
      new Request("http://127.0.0.1:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.10.9.100",
        },
        body: JSON.stringify({ invalid: true }),
      })
    );
    expect(spoofedBypassAttempt.status).toBe(429);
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

  it("persists cart, wishlist, profile, and single-default addresses with zero inventory deduction and strict cross-customer isolation", async () => {
    const stamp = Date.now();
    const emailA = `vitest.cust.a.${stamp}@mediserve.test`;
    const emailB = `vitest.cust.b.${stamp}@mediserve.test`;
    testEmails.push(emailA, emailB);

    const [resA, resB] = await Promise.all([
      registerPost(
        new Request("http://127.0.0.1:3000/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "10.10.1.1" },
          body: JSON.stringify({
            name: "Customer Alpha",
            email: emailA,
            password: "Password#2026",
          }),
        })
      ),
      registerPost(
        new Request("http://127.0.0.1:3000/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "10.10.1.2" },
          body: JSON.stringify({ name: "Customer Beta", email: emailB, password: "Password#2026" }),
        })
      ),
    ]);
    expect(resA.status).toBe(201);
    expect(resB.status).toBe(201);

    const userA = ((await resA.json()) as { user: { id: string } }).user;
    const userB = ((await resB.json()) as { user: { id: string } }).user;

    const calciwell = await catalogueServerService.getMedicineBySlug("calciwell-d3-60k-softgels");
    const aeroClear = await catalogueServerService.getMedicineBySlug(
      "aeroclear-budesonide-inhaler"
    );
    const septiSpray = await catalogueServerService.getMedicineBySlug(
      "septispray-povidone-iodine-mist"
    );
    expect(calciwell).not.toBeNull();
    expect(aeroClear).not.toBeNull();
    expect(septiSpray).not.toBeNull();

    // Capture inventory batches BEFORE cart mutations
    const batchesBefore = await prisma.inventoryBatch.findMany({
      where: { medicineId: calciwell!.id },
      orderBy: { id: "asc" },
      select: { id: true, quantityAvailable: true, quantityReserved: true },
    });

    // Concurrent cart adds serialize safely without overwriting counts
    await Promise.all([
      cartServerService.addItem(userA.id, calciwell!.id, 1),
      cartServerService.addItem(userA.id, calciwell!.id, 2),
    ]);
    let cartA = await cartServerService.addItem(userA.id, aeroClear!.id, 1);
    expect(cartA.itemCount).toBe(4);
    expect(cartA.hasRxItems).toBe(true);
    expect(cartA.subtotalPaise).toBe(calciwell!.pricePaise * 3 + aeroClear!.pricePaise);

    // Inventory MUST NOT be reserved or deducted during cart operations
    const batchesAfter = await prisma.inventoryBatch.findMany({
      where: { medicineId: calciwell!.id },
      orderBy: { id: "asc" },
      select: { id: true, quantityAvailable: true, quantityReserved: true },
    });
    expect(batchesAfter).toEqual(batchesBefore);

    // Price-change detection (simulate snapshot change in DB safely without touching Medicine price)
    const firstItem = cartA.items.find((i) => i.medicineId === calciwell!.id)!;
    await prisma.cartItem.update({
      where: { id: firstItem.id },
      data: { unitPricePaiseAtAdd: calciwell!.pricePaise - 1000 },
    });
    const cartAfterPriceChange = await cartServerService.getCart(userA.id);
    expect(cartAfterPriceChange.hasPriceChanges).toBe(true);
    expect(cartAfterPriceChange.subtotalPaise).toBe(
      calciwell!.pricePaise * 3 + aeroClear!.pricePaise
    );

    // Invalid quantities and expired medicine rejected
    await expect(cartServerService.setItemQuantity(userA.id, calciwell!.id, 21)).rejects.toThrow();
    await expect(cartServerService.addItem(userA.id, septiSpray!.id, 1)).rejects.toThrow(
      /out of stock|expired/i
    );

    // Customer B cart is isolated and cannot delete Customer A items
    const cartB = await cartServerService.getCart(userB.id);
    expect(cartB.itemCount).toBe(0);
    await expect(cartServerService.removeItem(userB.id, calciwell!.id)).rejects.toThrow(
      /not in your cart/i
    );

    // Update qty & remove item
    cartA = await cartServerService.setItemQuantity(userA.id, calciwell!.id, 2);
    expect(cartA.itemCount).toBe(3);
    cartA = await cartServerService.removeItem(userA.id, aeroClear!.id);
    expect(cartA.itemCount).toBe(2);

    // Wishlist duplicate prevention & atomic moveToCart
    await wishlistServerService.addItem(userA.id, aeroClear!.id);
    const wishAfterDup = await wishlistServerService.addItem(userA.id, aeroClear!.id);
    expect(wishAfterDup).toHaveLength(1);

    const moved = await wishlistServerService.moveToCart(userA.id, aeroClear!.id);
    expect(moved.wishlist).toHaveLength(0);
    expect(moved.cart.items.some((i) => i.medicineId === aeroClear!.id)).toBe(true);

    // Expired item cannot move from wishlist to cart
    await wishlistServerService.addItem(userA.id, septiSpray!.id);
    await expect(wishlistServerService.moveToCart(userA.id, septiSpray!.id)).rejects.toThrow(
      /out of stock|expired/i
    );

    // Profile update + AuditLog
    const updatedProfile = await accountServerService.updateProfile(userA.id, {
      name: "Customer Alpha Updated",
      phone: "+919876543210",
    });
    expect(updatedProfile.name).toBe("Customer Alpha Updated");
    expect(updatedProfile.phone).toBe("+919876543210");
    expect(updatedProfile.role).toBe(UserRole.CUSTOMER);

    // Delivery addresses: single-default enforcement + partial unique index + cross-customer 403 IDOR block
    const addrHome = await accountServerService.createAddress(userA.id, {
      label: "Home",
      recipientName: "Customer Alpha",
      phone: "+919876543210",
      line1: "12-45 Jubilee Ridge Road",
      line2: null,
      landmark: "Near Care Metro",
      city: "Hyderabad",
      state: "Telangana",
      postalCode: "500032",
      country: "India",
      isDefault: true,
    });
    const addrWork = await accountServerService.createAddress(userA.id, {
      label: "Work",
      recipientName: "Customer Alpha",
      phone: "+919876543210",
      line1: "Cyber Towers Floor 6",
      line2: "HITEC City",
      landmark: null,
      city: "Hyderabad",
      state: "Telangana",
      postalCode: "500081",
      country: "India",
      isDefault: false,
    });
    expect(addrHome.isDefault).toBe(true);
    expect(addrWork.isDefault).toBe(false);

    await accountServerService.setDefaultAddress(userA.id, addrWork.id);
    const listAfterDefault = await accountServerService.listAddresses(userA.id);
    expect(listAfterDefault.filter((a) => a.isDefault).map((a) => a.id)).toEqual([addrWork.id]);

    // PostgreSQL partial unique index strictly blocks creating two defaults for one user
    await expect(
      prisma.address.update({ where: { id: addrHome.id }, data: { isDefault: true } })
    ).rejects.toThrow();

    // Cross-customer IDOR attempts strictly rejected with 403 FORBIDDEN
    await expect(accountServerService.getAddressById(userB.id, addrWork.id)).rejects.toThrow(
      /Access denied/i
    );
    await expect(accountServerService.setDefaultAddress(userB.id, addrWork.id)).rejects.toThrow(
      /Access denied/i
    );
    await expect(accountServerService.deleteAddress(userB.id, addrWork.id)).rejects.toThrow(
      /Access denied/i
    );

    // Deleting default promotes remaining address automatically
    await accountServerService.deleteAddress(userA.id, addrWork.id);
    const remaining = await accountServerService.listAddresses(userA.id);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe(addrHome.id);
    expect(remaining[0]?.isDefault).toBe(true);
  });

  it("blocks unauthenticated customer API calls (401) and cross-origin CSRF POSTs (403)", async () => {
    expect((await cartGet()).status).toBe(401);
    expect((await wishlistGet()).status).toBe(401);
    expect((await profileGet()).status).toBe(401);
    expect((await addressesGet()).status).toBe(401);

    const csrfRes = await cartPost(
      new Request("http://127.0.0.1:3000/api/cart", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "127.0.0.1:3000",
          Origin: "https://evil-attacker.example",
        },
        body: JSON.stringify({ medicineId: "med_12345678", quantity: 1 }),
      })
    );
    expect(csrfRes.status).toBe(403);
  });
});
