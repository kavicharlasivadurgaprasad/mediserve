// @vitest-environment node
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { OrderStatus, PaymentMethod, PrescriptionStatus, UserRole } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as overviewGet } from "@/app/api/pharmacist/overview/route";
import { GET as pharmacistPrescriptionsGet } from "@/app/api/pharmacist/prescriptions/route";
import { POST as rxDecisionPost } from "@/app/api/pharmacist/prescriptions/[id]/decision/route";
import { GET as pharmacistOrdersGet } from "@/app/api/pharmacist/orders/route";
import { GET as pharmacistOrderDetailGet } from "@/app/api/pharmacist/orders/[id]/route";
import { PATCH as checklistPatch } from "@/app/api/pharmacist/orders/[id]/checklist/route";
import { POST as orderActionPost } from "@/app/api/pharmacist/orders/[id]/action/route";
import { GET as inventoryGet } from "@/app/api/pharmacist/inventory/route";
import { GET as inventoryDetailGet } from "@/app/api/pharmacist/inventory/[slug]/route";
import { GET as alertsGet } from "@/app/api/pharmacist/alerts/route";
import {
  GET as notificationsGet,
  PATCH as notificationsPatch,
} from "@/app/api/pharmacist/notifications/route";
import { GET as customerOrderGet } from "@/app/api/orders/[id]/route";
import { prisma } from "@/lib/db";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { checkoutServerService } from "@/services/checkout.server";
import { orderServerService } from "@/services/order.server";

const mockAuth = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

describe("Pharmacist portal operations, RBAC, fulfillment checklist, alerts, and notifications", () => {
  let customerAId = "";
  let pharmacistAId = "";
  let pharmacistBId = "";
  let deliveryPartnerId = "";
  let categoryId = "";
  let otcSlug = "";
  let rxMedId = "";
  let rxMedSlug = "";

  const actorFor = (id: string, email: string, name: string, role: UserRole) => ({
    userId: id,
    email,
    name,
    role,
  });

  function setSession(userId: string, role: UserRole) {
    mockAuth.mockResolvedValue({ user: { id: userId, role } });
  }

  beforeAll(async () => {
    resetRateLimitStore();
    const hash = await bcrypt.hash("TestPass#2026", 10);

    const cust = await prisma.user.upsert({
      where: { email: "pharm.test.cust@mediserve.test" },
      update: { name: "Nisha Verma", role: UserRole.CUSTOMER, isActive: true },
      create: {
        email: "pharm.test.cust@mediserve.test",
        name: "Nisha Verma",
        passwordHash: hash,
        role: UserRole.CUSTOMER,
      },
    });
    const phA = await prisma.user.upsert({
      where: { email: "pharm.test.a@mediserve.test" },
      update: { name: "Dr. Kavita Rao", role: UserRole.PHARMACIST, isActive: true },
      create: {
        email: "pharm.test.a@mediserve.test",
        name: "Dr. Kavita Rao",
        passwordHash: hash,
        role: UserRole.PHARMACIST,
      },
    });
    const phB = await prisma.user.upsert({
      where: { email: "pharm.test.b@mediserve.test" },
      update: { name: "Dr. Vikram Sen", role: UserRole.PHARMACIST, isActive: true },
      create: {
        email: "pharm.test.b@mediserve.test",
        name: "Dr. Vikram Sen",
        passwordHash: hash,
        role: UserRole.PHARMACIST,
      },
    });
    const dp = await prisma.user.upsert({
      where: { email: "pharm.test.dp@mediserve.test" },
      update: { name: "Courier Rakesh", role: UserRole.DELIVERY_PARTNER, isActive: true },
      create: {
        email: "pharm.test.dp@mediserve.test",
        name: "Courier Rakesh",
        passwordHash: hash,
        role: UserRole.DELIVERY_PARTNER,
      },
    });

    customerAId = cust.id;
    pharmacistAId = phA.id;
    pharmacistBId = phB.id;
    deliveryPartnerId = dp.id;

    const cat = await prisma.category.findFirstOrThrow();
    categoryId = cat.id;

    const now = Date.now();
    const suffix = crypto.randomBytes(3).toString("hex");
    otcSlug = `syn-phops-otc-${suffix}`;
    rxMedSlug = `syn-phops-rx-${suffix}`;

    const otcMed = await prisma.medicine.create({
      data: {
        categoryId,
        name: `Syn PhOps OTC ${suffix}`,
        slug: otcSlug,
        genericName: "Test Vitamin",
        manufacturer: "MediServe Labs",
        form: "TABLET",
        strength: "500 mg",
        packSize: "10 Tabs",
        pricePaise: 24000,
        mrpPaise: 26000,
        requiresPrescription: false,
        dosageSummary: "Synthetic test",
        sideEffects: "None",
        storageInstructions: "Cool dry place",
        imageUrl: "/images/medicines/calciwell-d3-60k-softgels.webp",
      },
    });

    await prisma.inventoryBatch.create({
      data: {
        medicineId: otcMed.id,
        batchNumber: `PH-OTC-${suffix}`,
        quantityAvailable: 10,
        quantityReserved: 0,
        expiryDate: new Date(now + 25 * 24 * 60 * 60 * 1000),
      },
    });

    const rxMed = await prisma.medicine.create({
      data: {
        categoryId,
        name: `Syn PhOps Rx ${suffix}`,
        slug: rxMedSlug,
        genericName: "Test Telmisartan",
        manufacturer: "MediServe Rx",
        form: "TABLET",
        strength: "40 mg",
        packSize: "10 Tabs",
        pricePaise: 42000,
        mrpPaise: 46000,
        requiresPrescription: true,
        dosageSummary: "Synthetic Rx",
        sideEffects: "Consult physician",
        storageInstructions: "Room temp",
        imageUrl: "/images/medicines/telmaflow-40-tablets.webp",
      },
    });
    rxMedId = rxMed.id;

    await prisma.inventoryBatch.create({
      data: {
        medicineId: rxMed.id,
        batchNumber: `PH-RX-${suffix}`,
        quantityAvailable: 25,
        quantityReserved: 0,
        expiryDate: new Date(now + 120 * 24 * 60 * 60 * 1000),
      },
    });

    const expMed = await prisma.medicine.create({
      data: {
        categoryId,
        name: `Syn PhOps OutExp ${suffix}`,
        slug: `syn-phops-exp-${suffix}`,
        genericName: "Expired Batch SKU",
        manufacturer: "MediServe Labs",
        form: "SYRUP",
        strength: "100 ml",
        packSize: "1 Bottle",
        pricePaise: 15000,
        mrpPaise: 18000,
        requiresPrescription: false,
        dosageSummary: "Synthetic expired test",
        sideEffects: "None",
        storageInstructions: "Store cool",
        imageUrl: "/images/medicines/calmbronch-expectorant-syrup.webp",
      },
    });

    await prisma.inventoryBatch.create({
      data: {
        medicineId: expMed.id,
        batchNumber: `PH-EXP-${suffix}`,
        quantityAvailable: 14,
        quantityReserved: 0,
        expiryDate: new Date(now - 3 * 24 * 60 * 60 * 1000),
      },
    });
  });

  beforeEach(() => {
    resetRateLimitStore();
    vi.clearAllMocks();
  });

  afterAll(async () => {
    const synMeds = await prisma.medicine.findMany({
      where: { slug: { startsWith: "syn-phops-" } },
      select: { id: true },
    });
    const medIds = synMeds.map((m) => m.id);
    if (medIds.length > 0) {
      const orderItems = await prisma.orderItem.findMany({
        where: { medicineId: { in: medIds } },
        select: { orderId: true },
      });
      const orderIds = Array.from(new Set(orderItems.map((o) => o.orderId)));
      if (orderIds.length > 0) {
        await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
        await prisma.delivery.deleteMany({ where: { orderId: { in: orderIds } } });
        await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
        await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
      }
      await prisma.prescriptionAllocation.deleteMany({
        where: { medicineId: { in: medIds } },
      });
      await prisma.prescriptionMedicineApproval.deleteMany({
        where: { medicineId: { in: medIds } },
      });
      await prisma.stockReservationItem.deleteMany({
        where: { medicineId: { in: medIds } },
      });
      await prisma.cartItem.deleteMany({
        where: { medicineId: { in: medIds } },
      });
      await prisma.orderItem.deleteMany({
        where: { medicineId: { in: medIds } },
      });
      await prisma.prescription.deleteMany({
        where: { referenceCode: { startsWith: "RX-PHOPS-" } },
      });
      await prisma.checkoutSession.deleteMany({
        where: { customerId: customerAId },
      });
      await prisma.medicine.deleteMany({ where: { id: { in: medIds } } });
    }
    await prisma.staffNotification.deleteMany({
      where: { entityId: { in: medIds } },
    });
    await prisma.$disconnect();
  });

  it("enforces strict server RBAC blocking CUSTOMER and DELIVERY_PARTNER from all pharmacist routes", async () => {
    for (const [uid, role] of [
      [customerAId, UserRole.CUSTOMER],
      [deliveryPartnerId, UserRole.DELIVERY_PARTNER],
    ] as const) {
      setSession(uid, role);
      const ovRes = await overviewGet();
      expect(ovRes.status).toBe(403);

      const rxRes = await pharmacistPrescriptionsGet(
        new Request("http://127.0.0.1:3000/api/pharmacist/prescriptions?paginated=1")
      );
      expect(rxRes.status).toBe(403);

      const ordRes = await pharmacistOrdersGet(
        new Request("http://127.0.0.1:3000/api/pharmacist/orders")
      );
      expect(ordRes.status).toBe(403);

      const invRes = await inventoryGet(
        new Request("http://127.0.0.1:3000/api/pharmacist/inventory")
      );
      expect(invRes.status).toBe(403);

      const alertRes = await alertsGet(new Request("http://127.0.0.1:3000/api/pharmacist/alerts"));
      expect(alertRes.status).toBe(403);

      const notifRes = await notificationsGet(
        new Request("http://127.0.0.1:3000/api/pharmacist/notifications")
      );
      expect(notifRes.status).toBe(403);
    }
  });

  it("enforces prescription review concurrency lock, checklist gating, Rx fulfillment block, and non-double physical deduction", async () => {
    // 1. Seed a synthetic Rx awaiting review
    const rxCode = `RX-PHOPS-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const rx = await prisma.prescription.create({
      data: {
        referenceCode: rxCode,
        customerId: customerAId,
        patientName: "Nisha Verma",
        doctorName: "Dr. Sharma",
        issuedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        status: PrescriptionStatus.PENDING_REVIEW,
      },
    });

    // Pharmacist A starts review
    setSession(pharmacistAId, UserRole.PHARMACIST);
    const startRes = await rxDecisionPost(
      new Request(`http://127.0.0.1:3000/api/pharmacist/prescriptions/${rx.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "START_REVIEW", expectedVersion: 1 }),
      }),
      { params: Promise.resolve({ id: rx.id }) }
    );
    expect(startRes.status).toBe(200);

    // Pharmacist B attempts conflicting approval -> blocked (409 locked)
    setSession(pharmacistBId, UserRole.PHARMACIST);
    const conflictRes = await rxDecisionPost(
      new Request(`http://127.0.0.1:3000/api/pharmacist/prescriptions/${rx.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE",
          expectedVersion: 2,
          approvedItems: [{ medicineId: rxMedId, approvedQuantity: 2 }],
        }),
      }),
      { params: Promise.resolve({ id: rx.id }) }
    );
    expect(conflictRes.status).toBe(409);

    // Pharmacist A approves Rx Med qty=2
    setSession(pharmacistAId, UserRole.PHARMACIST);
    const approveRes = await rxDecisionPost(
      new Request(`http://127.0.0.1:3000/api/pharmacist/prescriptions/${rx.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE",
          expectedVersion: 2,
          approvedItems: [{ medicineId: rxMedId, approvedQuantity: 2 }],
          expiresInDays: 30,
          feedback: "Approved 2 strips",
        }),
      }),
      { params: Promise.resolve({ id: rx.id }) }
    );
    expect(approveRes.status).toBe(200);

    // 2. Customer creates cart + checkout + places COD order
    const addr = await prisma.address.create({
      data: {
        userId: customerAId,
        label: "Clinic Pickup",
        recipientName: "Nisha Verma",
        phone: "9876543210",
        line1: "42 Park View",
        city: "Bengaluru",
        state: "Karnataka",
        postalCode: "560001",
      },
    });
    const cart = await prisma.cart.upsert({
      where: { userId: customerAId },
      update: {},
      create: { userId: customerAId },
    });
    await prisma.cartItem.create({
      data: { cartId: cart.id, medicineId: rxMedId, quantity: 1, unitPricePaiseAtAdd: 42000 },
    });

    const custActor = actorFor(
      customerAId,
      "pharm.test.cust@mediserve.test",
      "Nisha Verma",
      UserRole.CUSTOMER
    );
    const sessionResult = await checkoutServerService.createCheckoutSession(custActor, {
      addressId: addr.id,
      idempotencyKey: `phops-chk-${crypto.randomUUID()}`,
    });
    const placed = await orderServerService.placeCodOrder(custActor, {
      checkoutSessionId: sessionResult.session.id,
      paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
      idempotencyKey: `phops-ord-${crypto.randomUUID()}`,
    });
    const orderId = placed.order.id;

    // 3. Pharmacist views order queue (no customer email leaked)
    const queueRes = await pharmacistOrdersGet(
      new Request(`http://127.0.0.1:3000/api/pharmacist/orders?search=${placed.order.orderNumber}`)
    );
    expect(queueRes.status).toBe(200);
    const queueJson = (await queueRes.json()) as {
      items: Array<{ id: string; customerFirstName: string }>;
    };
    expect(queueJson.items.some((o) => o.id === orderId)).toBe(true);
    expect(JSON.stringify(queueJson)).not.toContain("pharm.test.cust@mediserve.test");

    // Start Processing -> attempt MARK_PACKED before checklist -> rejected (409 CHECKLIST_INCOMPLETE)
    const startProc = await orderActionPost(
      new Request(`http://127.0.0.1:3000/api/pharmacist/orders/${orderId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "START_PROCESSING" }),
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(startProc.status).toBe(200);

    const premPack = await orderActionPost(
      new Request(`http://127.0.0.1:3000/api/pharmacist/orders/${orderId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MARK_PACKED" }),
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(premPack.status).toBe(409);

    // Check preparation checklist -> MARK_PACKED -> MARK_READY_FOR_DISPATCH
    const detailRes = await pharmacistOrderDetailGet(
      new Request(`http://127.0.0.1:3000/api/pharmacist/orders/${orderId}`),
      { params: Promise.resolve({ id: orderId }) }
    );
    const detailJson = (await detailRes.json()) as {
      order: { items: Array<{ id: string }> };
    };
    const itemIds = detailJson.order.items.map((i) => i.id);

    const chkRes = await checklistPatch(
      new Request(`http://127.0.0.1:3000/api/pharmacist/orders/${orderId}/checklist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkedItemIds: itemIds }),
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(chkRes.status).toBe(200);

    const packedRes = await orderActionPost(
      new Request(`http://127.0.0.1:3000/api/pharmacist/orders/${orderId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MARK_PACKED" }),
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(packedRes.status).toBe(200);

    // Simulate Rx expiration mid-fulfillment -> READY_FOR_DISPATCH must BLOCK!
    await prisma.prescription.update({
      where: { id: rx.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const blockedDispatch = await orderActionPost(
      new Request(`http://127.0.0.1:3000/api/pharmacist/orders/${orderId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MARK_READY_FOR_DISPATCH" }),
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(blockedDispatch.status).toBe(409);

    // Restore Rx validity & stage READY_FOR_DISPATCH
    await prisma.prescription.update({
      where: { id: rx.id },
      data: { expiresAt: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000) },
    });
    const readyRes = await orderActionPost(
      new Request(`http://127.0.0.1:3000/api/pharmacist/orders/${orderId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MARK_READY_FOR_DISPATCH" }),
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(readyRes.status).toBe(200);

    // Customer sees real READY_FOR_DISPATCH tracking state while physical quantityAvailable remains 25 (only deducted at dispatch)
    setSession(customerAId, UserRole.CUSTOMER);
    const custOrderRes = await customerOrderGet(
      new NextRequest(`http://127.0.0.1:3000/api/orders/${orderId}`),
      { params: Promise.resolve({ id: orderId }) }
    );
    const custOrderJson = (await custOrderRes.json()) as {
      order: { status: OrderStatus; inventoryDeductedAt: string | null };
    };
    expect(custOrderJson.order.status).toBe(OrderStatus.READY_FOR_DISPATCH);
    expect(custOrderJson.order.inventoryDeductedAt).toBeNull();

    const batchAfter = await prisma.inventoryBatch.findFirstOrThrow({
      where: { medicineId: rxMedId },
    });
    expect(batchAfter.quantityAvailable).toBe(25);
    expect(batchAfter.quantityReserved).toBe(1);
  });

  it("computes real overview KPIs, expired batch alerts, inventory FEFO details, and deduplicated notifications", async () => {
    setSession(pharmacistAId, UserRole.PHARMACIST);

    const [ovRes, invDetailRes, alertsRes, notif1Res, notif2Res] = await Promise.all([
      overviewGet(),
      inventoryDetailGet(new Request(`http://127.0.0.1:3000/api/pharmacist/inventory/${otcSlug}`), {
        params: Promise.resolve({ slug: otcSlug }),
      }),
      alertsGet(new Request("http://127.0.0.1:3000/api/pharmacist/alerts")),
      notificationsGet(new Request("http://127.0.0.1:3000/api/pharmacist/notifications")),
      notificationsGet(new Request("http://127.0.0.1:3000/api/pharmacist/notifications")),
    ]);

    expect(ovRes.status).toBe(200);
    const ovJson = (await ovRes.json()) as {
      overview: { inventory: { totalMedicines: number; lowStock: number } };
    };
    expect(ovJson.overview.inventory.totalMedicines).toBeGreaterThanOrEqual(3);

    expect(invDetailRes.status).toBe(200);
    const invDetail = (await invDetailRes.json()) as {
      detail: {
        stockSummary: { availableUnits: number; isLowStock: boolean };
        batches: Array<{ batchNumber: string; fefoPriority: number | null }>;
      };
    };
    expect(invDetail.detail.stockSummary.availableUnits).toBe(10);
    expect(invDetail.detail.stockSummary.isLowStock).toBe(true);
    expect(invDetail.detail.batches[0]?.fefoPriority).toBe(1);

    expect(alertsRes.status).toBe(200);
    const alertsJson = (await alertsRes.json()) as {
      alerts: Array<{ type: string; entityLabel: string }>;
    };
    expect(alertsJson.alerts.some((a) => a.type === "EXPIRED_BATCH")).toBe(true);
    expect(alertsJson.alerts.some((a) => a.type === "EXPIRY_30D")).toBe(true);

    // Deduplicated notifications verify no duplicate eventKey creation across calls
    const n1 = (await notif1Res.json()) as {
      notifications: Array<{ id: string; eventKey: string }>;
    };
    const n2 = (await notif2Res.json()) as {
      notifications: Array<{ id: string; eventKey: string }>;
    };
    expect(n1.notifications.length).toBeGreaterThan(0);
    expect(n1.notifications.length).toBe(n2.notifications.length);

    const firstId = n1.notifications[0]!.id;
    const markRes = await notificationsPatch(
      new Request("http://127.0.0.1:3000/api/pharmacist/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: firstId }),
      })
    );
    expect(markRes.status).toBe(200);
    const afterMark = await notificationsGet(
      new Request("http://127.0.0.1:3000/api/pharmacist/notifications")
    );
    const afterJson = (await afterMark.json()) as {
      notifications: Array<{ id: string; isRead: boolean }>;
    };
    expect(afterJson.notifications.find((n) => n.id === firstId)?.isRead).toBe(true);
  });
});
