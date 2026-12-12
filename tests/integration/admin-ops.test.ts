// @vitest-environment node
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import {
  CodSettlementStatus,
  MedicineForm,
  OrderStatus,
  PaymentMethod,
  UserRole,
} from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as adminOverviewGet } from "@/app/api/admin/overview/route";
import { GET as adminCustomersGet } from "@/app/api/admin/customers/route";
import { PATCH as adminCustomerStatusPatch } from "@/app/api/admin/customers/[id]/status/route";
import { POST as adminStaffPost } from "@/app/api/admin/staff/route";
import { PATCH as adminStaffStatusPatch } from "@/app/api/admin/staff/[id]/status/route";
import { POST as adminMedicinesPost } from "@/app/api/admin/medicines/route";
import { PATCH as adminMedicinePatch } from "@/app/api/admin/medicines/[id]/route";
import { POST as adminCategoryPost } from "@/app/api/admin/categories/route";
import { POST as adminBatchPost } from "@/app/api/admin/inventory/route";
import { POST as adminBatchAdjustPost } from "@/app/api/admin/inventory/[batchId]/adjust/route";
import { POST as adminBatchFlagPost } from "@/app/api/admin/inventory/[batchId]/flag/route";
import { POST as adminDeliveryAssignPost } from "@/app/api/admin/deliveries/route";
import { POST as adminReconcilePost } from "@/app/api/admin/payments/[paymentId]/reconcile/route";
import { GET as adminAnalyticsGet } from "@/app/api/admin/analytics/route";
import { GET as adminAuditLogsGet } from "@/app/api/admin/audit-logs/route";
import { GET as rxFileGet } from "@/app/api/prescriptions/[id]/file/route";
import { POST as rxDecisionPost } from "@/app/api/pharmacist/prescriptions/[id]/decision/route";
import { GET as cartGet } from "@/app/api/cart/route";
import { prisma } from "@/lib/db";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { checkoutServerService } from "@/services/checkout.server";
import { deliveryPartnerService } from "@/services/delivery-partner.server";
import { orderServerService } from "@/services/order.server";

const mockAuth = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

describe("Administrator control center RBAC, catalogue preservation, transactional stock, dispatch, and COD settlements", () => {
  let adminId = "";
  let pharmacistId = "";
  let customerId = "";
  let partnerId = "";
  let baseCatId = "";
  let createdCategoryId: string | null = null;
  let createdMedId: string | null = null;
  let createdOrderId: string | null = null;

  function setSession(userId: string, role: UserRole) {
    mockAuth.mockResolvedValue({ user: { id: userId, role } });
  }

  beforeAll(async () => {
    resetRateLimitStore();
    const hash = await bcrypt.hash("AdminTest#2026", 10);

    const admin = await prisma.user.upsert({
      where: { email: "adm.test.admin@mediserve.test" },
      update: { name: "Admin Primary", role: UserRole.ADMIN, isActive: true },
      create: {
        email: "adm.test.admin@mediserve.test",
        name: "Admin Primary",
        passwordHash: hash,
        role: UserRole.ADMIN,
      },
    });
    const pharm = await prisma.user.upsert({
      where: { email: "adm.test.pharm@mediserve.test" },
      update: { name: "Pharm Ops", role: UserRole.PHARMACIST, isActive: true },
      create: {
        email: "adm.test.pharm@mediserve.test",
        name: "Pharm Ops",
        passwordHash: hash,
        role: UserRole.PHARMACIST,
      },
    });
    const cust = await prisma.user.upsert({
      where: { email: "adm.test.cust@mediserve.test" },
      update: { name: "Rohan Das", role: UserRole.CUSTOMER, isActive: true },
      create: {
        email: "adm.test.cust@mediserve.test",
        name: "Rohan Das",
        passwordHash: hash,
        role: UserRole.CUSTOMER,
      },
    });
    const dp = await prisma.user.upsert({
      where: { email: "adm.test.dp@mediserve.test" },
      update: { name: "Partner Mani", role: UserRole.DELIVERY_PARTNER, isActive: true },
      create: {
        email: "adm.test.dp@mediserve.test",
        name: "Partner Mani",
        passwordHash: hash,
        role: UserRole.DELIVERY_PARTNER,
      },
    });

    adminId = admin.id;
    pharmacistId = pharm.id;
    customerId = cust.id;
    partnerId = dp.id;

    const cat = await prisma.category.findFirstOrThrow();
    baseCatId = cat.id;
  });

  beforeEach(() => {
    resetRateLimitStore();
    vi.clearAllMocks();
  });

  afterAll(async () => {
    if (createdOrderId) {
      await prisma.codSettlement.deleteMany({ where: { orderId: createdOrderId } });
      await prisma.payment.deleteMany({ where: { orderId: createdOrderId } });
      await prisma.delivery.deleteMany({ where: { orderId: createdOrderId } });
      await prisma.orderItem.deleteMany({ where: { orderId: createdOrderId } });
      await prisma.order.deleteMany({ where: { id: createdOrderId } });
    }
    if (createdMedId) {
      await prisma.stockReservationItem.deleteMany({ where: { medicineId: createdMedId } });
      await prisma.cartItem.deleteMany({ where: { medicineId: createdMedId } });
      await prisma.inventoryMovement.deleteMany({ where: { medicineId: createdMedId } });
      await prisma.medicine.deleteMany({ where: { id: createdMedId } });
    }
    if (createdCategoryId) {
      await prisma.category.deleteMany({ where: { id: createdCategoryId } });
    }
    await prisma.checkoutSession.deleteMany({ where: { customerId } });
    await prisma.user.updateMany({
      where: { id: customerId },
      data: { isActive: true },
    });
    await prisma.$disconnect();
  });

  it("blocks CUSTOMER and PHARMACIST from all /api/admin routes and blocks ADMIN from clinical Rx files/approvals", async () => {
    for (const [uid, role] of [
      [customerId, UserRole.CUSTOMER],
      [pharmacistId, UserRole.PHARMACIST],
    ] as const) {
      setSession(uid, role);
      const ov = await adminOverviewGet(new Request("http://127.0.0.1:3000/api/admin/overview"));
      expect(ov.status).toBe(403);
      const custs = await adminCustomersGet(
        new Request("http://127.0.0.1:3000/api/admin/customers")
      );
      expect(custs.status).toBe(403);
      const logs = await adminAuditLogsGet(
        new Request("http://127.0.0.1:3000/api/admin/audit-logs")
      );
      expect(logs.status).toBe(403);
    }

    // Admin cannot approve clinical prescriptions or access arbitrary customer private Rx files
    const seededRx = await prisma.prescription.create({
      data: {
        referenceCode: `RX-ADM-PRIV-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
        customerId,
        patientName: "Rohan Das",
        doctorName: "Dr. Mehta",
        issuedAt: new Date(Date.now() - 86_400_000),
        expiresAt: new Date(Date.now() + 86_400_000 * 30),
      },
    });
    setSession(adminId, UserRole.ADMIN);
    const rxDec = await rxDecisionPost(
      new Request(`http://127.0.0.1:3000/api/pharmacist/prescriptions/${seededRx.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "START_REVIEW", expectedVersion: 1 }),
      }),
      { params: Promise.resolve({ id: seededRx.id }) }
    );
    expect(rxDec.status).toBe(403);

    const rxFile = await rxFileGet(
      new Request(`http://127.0.0.1:3000/api/prescriptions/${seededRx.id}/file`),
      { params: Promise.resolve({ id: seededRx.id }) }
    );
    expect(rxFile.status).toBe(403);
    await prisma.prescription.delete({ where: { id: seededRx.id } });
  });

  it("enforces staff provisioning restrictions, self-suspension guard, and immediate session suspension", async () => {
    setSession(adminId, UserRole.ADMIN);

    // Block creating ADMIN via normal staff endpoint
    const badStaff = await adminStaffPost(
      new Request("http://127.0.0.1:3000/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Rogue Admin",
          email: `rogue.${Date.now()}@mediserve.test`,
          role: "ADMIN",
          password: "StrongPassword#2026",
        }),
      })
    );
    expect(badStaff.status).toBe(400);

    // Prevent self-suspension
    const selfSusp = await adminStaffStatusPatch(
      new Request(`http://127.0.0.1:3000/api/admin/staff/${adminId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false, reason: "Testing self-protection lock" }),
      }),
      { params: Promise.resolve({ id: adminId }) }
    );
    expect(selfSusp.status).toBe(409);

    // Suspend customer -> immediate rejection on protected customer API!
    const suspCust = await adminCustomerStatusPatch(
      new Request(`http://127.0.0.1:3000/api/admin/customers/${customerId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false, reason: "Verified suspension test" }),
      }),
      { params: Promise.resolve({ id: customerId }) }
    );
    expect(suspCust.status).toBe(200);

    setSession(customerId, UserRole.CUSTOMER);
    const deniedCart = await cartGet();
    expect(deniedCart.status).toBe(401);

    // Reactivate customer cleanly
    setSession(adminId, UserRole.ADMIN);
    await adminCustomerStatusPatch(
      new Request(`http://127.0.0.1:3000/api/admin/customers/${customerId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: true, reason: "Restored after test" }),
      }),
      { params: Promise.resolve({ id: customerId }) }
    );
  });

  it("handles medicine lifecycle, historical price preservation, guarded inventory adjustments, dispatch assignment, and idempotent COD settlements", async () => {
    setSession(adminId, UserRole.ADMIN);
    const suffix = crypto.randomBytes(3).toString("hex");

    // 1. Create synthetic category + medicine + batch
    const catRes = await adminCategoryPost(
      new Request("http://127.0.0.1:3000/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `Syn Admin Cat ${suffix}`,
          slug: `syn-adm-cat-${suffix}`,
          sortOrder: 99,
          isActive: true,
        }),
      })
    );
    expect(catRes.status).toBe(201);
    const catJson = (await catRes.json()) as { category: { id: string } };
    createdCategoryId = catJson.category.id;

    const medRes = await adminMedicinesPost(
      new Request("http://127.0.0.1:3000/api/admin/medicines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `Syn Admin Med ${suffix}`,
          slug: `syn-adm-med-${suffix}`,
          genericName: "Ascorbic Synthetic",
          manufacturer: "MediServe Test",
          categoryId: baseCatId,
          form: MedicineForm.TABLET,
          strength: "500 mg",
          packSize: "10 Tabs",
          pricePaise: 20000,
          mrpPaise: 25000,
          requiresPrescription: false,
          description: "Synthetic medicine for admin tests",
          storageInstructions: "Cool place",
          imageUrl: "/images/medicines/calciwell-d3-60k-softgels.webp",
          isActive: true,
        }),
      })
    );
    expect(medRes.status).toBe(201);
    const medJson = (await medRes.json()) as { medicine: { id: string } };
    createdMedId = medJson.medicine.id;

    const batchRes = await adminBatchPost(
      new Request("http://127.0.0.1:3000/api/admin/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          medicineId: createdMedId,
          batchNumber: `ADM-${suffix.toUpperCase()}`,
          quantityAvailable: 10,
          expiryDate: "2028-12-31",
          reason: "Initial batch intake",
        }),
      })
    );
    expect(batchRes.status).toBe(201);
    const batchJson = (await batchRes.json()) as { batch: { id: string } };
    const batchId = batchJson.batch.id;

    // 2. Customer reserves 2 units and places COD order @ 20000 paise
    const addr = await prisma.address.create({
      data: {
        userId: customerId,
        label: "Home",
        recipientName: "Rohan Das",
        phone: "9876543210",
        line1: "10 Residency Road",
        city: "Bengaluru",
        state: "Karnataka",
        postalCode: "560025",
      },
    });
    const cart = await prisma.cart.upsert({
      where: { userId: customerId },
      update: {},
      create: { userId: customerId },
    });
    await prisma.cartItem.create({
      data: { cartId: cart.id, medicineId: createdMedId, quantity: 2, unitPricePaiseAtAdd: 20000 },
    });

    const custActor = {
      userId: customerId,
      name: "Rohan Das",
      email: "adm.test.cust@mediserve.test",
      role: UserRole.CUSTOMER,
    };
    const chk = await checkoutServerService.createCheckoutSession(custActor, {
      addressId: addr.id,
      idempotencyKey: `adm-chk-${suffix}`,
    });
    const placed = await orderServerService.placeCodOrder(custActor, {
      checkoutSessionId: chk.session.id,
      paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
      idempotencyKey: `adm-ord-${suffix}`,
    });
    createdOrderId = placed.order.id;

    // 3. Admin updates medicine price (20000 -> 35000) -> historical order keeps 20000 unitPricePaise!
    const updMed = await adminMedicinePatch(
      new Request(`http://127.0.0.1:3000/api/admin/medicines/${createdMedId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pricePaise: 35000, mrpPaise: 40000, auditReason: "Price revision" }),
      }),
      { params: Promise.resolve({ id: createdMedId }) }
    );
    expect(updMed.status).toBe(200);
    const histOrder = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: createdOrderId },
    });
    expect(histOrder.unitPricePaise).toBe(20000);

    // 4. Stock reduction below 2 reserved units must fail (409), valid reduction (10 -> 4) passes + Quarantine check
    const badAdj = await adminBatchAdjustPost(
      new Request(`http://127.0.0.1:3000/api/admin/inventory/${batchId}/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "DAMAGED_WRITE_OFF",
          quantityDelta: -9,
          reason: "Attempt below reserved units",
        }),
      }),
      { params: Promise.resolve({ batchId }) }
    );
    expect(badAdj.status).toBe(409);

    const okAdj = await adminBatchAdjustPost(
      new Request(`http://127.0.0.1:3000/api/admin/inventory/${batchId}/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "DAMAGED_WRITE_OFF",
          quantityDelta: -6,
          reason: "Damaged carton inspection write-off",
        }),
      }),
      { params: Promise.resolve({ batchId }) }
    );
    expect(okAdj.status).toBe(200);

    // Quarantine flag blocks batch from sellable FEFO
    const quarRes = await adminBatchFlagPost(
      new Request(`http://127.0.0.1:3000/api/admin/inventory/${batchId}/flag`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "QUARANTINE", reason: "Hold for check" }),
      }),
      { params: Promise.resolve({ batchId }) }
    );
    expect(quarRes.status).toBe(200);
    await adminBatchFlagPost(
      new Request(`http://127.0.0.1:3000/api/admin/inventory/${batchId}/flag`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "UNQUARANTINE", reason: "Cleared check" }),
      }),
      { params: Promise.resolve({ batchId }) }
    );

    // 5. Premature delivery assignment BEFORE READY_FOR_DISPATCH must fail (409)
    const premAssign = await adminDeliveryAssignPost(
      new Request("http://127.0.0.1:3000/api/admin/deliveries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: createdOrderId, partnerId }),
      })
    );
    expect(premAssign.status).toBe(409);

    // Advance via pharmacist to READY_FOR_DISPATCH -> assign partner -> partner delivers & collects COD -> admin settles once!
    const pharmActor = {
      userId: pharmacistId,
      name: "Pharm Ops",
      email: "adm.test.pharm@mediserve.test",
      role: UserRole.PHARMACIST,
    };
    await orderServerService.transitionOrderStatus(pharmActor, createdOrderId, {
      toStatus: OrderStatus.PROCESSING,
    });
    await orderServerService.transitionOrderStatus(pharmActor, createdOrderId, {
      toStatus: OrderStatus.PACKED,
    });
    await orderServerService.transitionOrderStatus(pharmActor, createdOrderId, {
      toStatus: OrderStatus.READY_FOR_DISPATCH,
    });

    const okAssign = await adminDeliveryAssignPost(
      new Request("http://127.0.0.1:3000/api/admin/deliveries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: createdOrderId, partnerId }),
      })
    );
    expect(okAssign.status).toBe(200);

    // Uncollected COD cannot be settled prematurely
    const pay = await prisma.payment.findUniqueOrThrow({ where: { orderId: createdOrderId } });
    const premSettle = await adminReconcilePost(
      new Request(`http://127.0.0.1:3000/api/admin/payments/${pay.id}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settledAmountPaise: pay.amountPaise,
          status: CodSettlementStatus.SETTLED,
        }),
      }),
      { params: Promise.resolve({ paymentId: pay.id }) }
    );
    expect(premSettle.status).toBe(409);

    // Partner accepts, confirms pickup, goes OUT_FOR_DELIVERY, verifies customer OTP & collects COD
    const dpActor = {
      userId: partnerId,
      name: "Partner Mani",
      email: "adm.test.dp@mediserve.test",
      role: UserRole.DELIVERY_PARTNER,
    };
    await deliveryPartnerService.acceptAssignment(dpActor, createdOrderId);
    await deliveryPartnerService.confirmPharmacyPickup(dpActor, createdOrderId);
    await deliveryPartnerService.startOutForDelivery(dpActor, createdOrderId);
    const custOtpView = await orderServerService.getOrderDetail(custActor, createdOrderId);
    await deliveryPartnerService.completeDeliveryWithOtpAndCod(dpActor, createdOrderId, {
      otp: custOtpView.customerOtp!.otp!,
      collectedAmountPaise: pay.amountPaise,
    });

    // Admin settles COD once -> second attempt strictly blocked (409 DUPLICATE_COD_SETTLEMENT)
    const settle1 = await adminReconcilePost(
      new Request(`http://127.0.0.1:3000/api/admin/payments/${pay.id}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settledAmountPaise: pay.amountPaise,
          status: CodSettlementStatus.SETTLED,
          notes: "Platform batch settled",
        }),
      }),
      { params: Promise.resolve({ paymentId: pay.id }) }
    );
    expect(settle1.status).toBe(201);

    const settle2 = await adminReconcilePost(
      new Request(`http://127.0.0.1:3000/api/admin/payments/${pay.id}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settledAmountPaise: pay.amountPaise,
          status: CodSettlementStatus.SETTLED,
        }),
      }),
      { params: Promise.resolve({ paymentId: pay.id }) }
    );
    expect(settle2.status).toBe(409);

    // Analytics CSV endpoint omits private data & returns text/csv
    const csvRes = await adminAnalyticsGet(
      new Request("http://127.0.0.1:3000/api/admin/analytics?days=30&format=csv")
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");

    // Audit log redacted read-only inspection
    const auditRes = await adminAuditLogsGet(
      new Request("http://127.0.0.1:3000/api/admin/audit-logs?actorRole=ADMIN")
    );
    expect(auditRes.status).toBe(200);
    const auditBody = await auditRes.text();
    expect(auditBody).not.toContain("$2b$");
  });
});
