// @vitest-environment node
import bcrypt from "bcryptjs";
import {
  CodSettlementStatus,
  DeliveryPartnerAvailability,
  DeliveryStatus,
  InventoryMovementType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  UserRole,
} from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as adminDeliveryAssignPost } from "@/app/api/admin/deliveries/route";
import { POST as adminReconcilePost } from "@/app/api/admin/payments/[paymentId]/reconcile/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as acceptPost } from "@/app/api/delivery/assignments/[orderId]/accept/route";
import { POST as completePost } from "@/app/api/delivery/assignments/[orderId]/complete/route";
import { POST as declinePost } from "@/app/api/delivery/assignments/[orderId]/decline/route";
import { POST as failPost } from "@/app/api/delivery/assignments/[orderId]/fail/route";
import { POST as outForDeliveryPost } from "@/app/api/delivery/assignments/[orderId]/out-for-delivery/route";
import { POST as pickupPost } from "@/app/api/delivery/assignments/[orderId]/pickup/route";
import { GET as assignmentDetailGet } from "@/app/api/delivery/assignments/[orderId]/route";
import { PATCH as availabilityPatch } from "@/app/api/delivery/availability/route";
import { GET as historyGet } from "@/app/api/delivery/history/route";
import {
  GET as notificationsGet,
  PATCH as notificationsPatch,
} from "@/app/api/delivery/notifications/route";
import { GET as overviewGet } from "@/app/api/delivery/overview/route";
import { POST as handoverPost } from "@/app/api/delivery/wallet/handover/route";
import { GET as walletGet } from "@/app/api/delivery/wallet/route";
import { POST as regenerateOtpPost } from "@/app/api/orders/[id]/delivery-otp/route";
import { GET as customerOrderDetailGet } from "@/app/api/orders/[id]/route";
import { GET as rxFileGet } from "@/app/api/prescriptions/[id]/file/route";
import { invalidateCacheTags } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { checkoutServerService } from "@/services/checkout.server";
import { orderServerService } from "@/services/order.server";

const mockAuth = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

describe("Delivery Partner portal RBAC, IDOR, OTP crypto & lockout, COD matching, cash handover & settlement", () => {
  let adminId = "";
  let pharmacistId = "";
  let customerId = "";
  let partnerAId = "";
  let partnerBId = "";
  let suspendedPartnerId = "";
  let otcMedId = "";
  const cleanupOrderIds: string[] = [];

  function setSession(userId: string, role: UserRole) {
    mockAuth.mockResolvedValue({ user: { id: userId, role } });
  }

  async function createCodOrderReadyForDispatch(options?: { skipReadyStage?: boolean }) {
    const custActor = {
      userId: customerId,
      role: UserRole.CUSTOMER,
      email: "dp.test.cust@mediserve.test",
      name: "Kavya Reddy",
    };

    const addr = await prisma.address.create({
      data: {
        userId: customerId,
        label: "Home",
        recipientName: "Kavya Reddy",
        phone: "+919876501122",
        line1: "Plot 19, Jubilee Enclave",
        city: "Hyderabad",
        state: "Telangana",
        postalCode: "500081",
        country: "India",
      },
    });

    await prisma.cart.deleteMany({ where: { userId: customerId } });
    await prisma.cart.create({
      data: {
        userId: customerId,
        items: { create: [{ medicineId: otcMedId, quantity: 1 }] },
      },
    });

    const summary = await checkoutServerService.createCheckoutSession(custActor, {
      addressId: addr.id,
      idempotencyKey: `dp-chk-${Date.now()}-${Math.random()}`,
    });

    const { order } = await orderServerService.placeCodOrder(
      custActor,
      {
        checkoutSessionId: summary.session.id,
        idempotencyKey: `dp-ord-${Date.now()}-${Math.random()}`,
        paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
      },
      {}
    );
    cleanupOrderIds.push(order.id);

    if (!options?.skipReadyStage) {
      const pharmActor = {
        userId: pharmacistId,
        role: UserRole.PHARMACIST,
        email: "dp.test.pharm@mediserve.test",
        name: "Dr. Rao",
      };
      await orderServerService.transitionOrderStatus(pharmActor, order.id, {
        toStatus: OrderStatus.PROCESSING,
      });
      await orderServerService.transitionOrderStatus(pharmActor, order.id, {
        toStatus: OrderStatus.PACKED,
      });
      await orderServerService.transitionOrderStatus(pharmActor, order.id, {
        toStatus: OrderStatus.READY_FOR_DISPATCH,
      });
    }

    return order;
  }

  beforeAll(async () => {
    resetRateLimitStore();
    const hash = await bcrypt.hash("PartnerTest#2026", 10);

    const [admin, pharm, cust, pA, pB, pSusp] = await Promise.all([
      prisma.user.upsert({
        where: { email: "dp.test.admin@mediserve.test" },
        update: { name: "Admin DP Test", role: UserRole.ADMIN, isActive: true },
        create: {
          email: "dp.test.admin@mediserve.test",
          name: "Admin DP Test",
          passwordHash: hash,
          role: UserRole.ADMIN,
        },
      }),
      prisma.user.upsert({
        where: { email: "dp.test.pharm@mediserve.test" },
        update: { name: "Dr. Rao", role: UserRole.PHARMACIST, isActive: true },
        create: {
          email: "dp.test.pharm@mediserve.test",
          name: "Dr. Rao",
          passwordHash: hash,
          role: UserRole.PHARMACIST,
        },
      }),
      prisma.user.upsert({
        where: { email: "dp.test.cust@mediserve.test" },
        update: { name: "Kavya Reddy", role: UserRole.CUSTOMER, isActive: true },
        create: {
          email: "dp.test.cust@mediserve.test",
          name: "Kavya Reddy",
          passwordHash: hash,
          role: UserRole.CUSTOMER,
        },
      }),
      prisma.user.upsert({
        where: { email: "dp.test.partnera@mediserve.test" },
        update: {
          name: "Courier A",
          role: UserRole.DELIVERY_PARTNER,
          isActive: true,
          deliveryAvailability: DeliveryPartnerAvailability.AVAILABLE,
        },
        create: {
          email: "dp.test.partnera@mediserve.test",
          name: "Courier A",
          passwordHash: hash,
          role: UserRole.DELIVERY_PARTNER,
        },
      }),
      prisma.user.upsert({
        where: { email: "dp.test.partnerb@mediserve.test" },
        update: {
          name: "Courier B",
          role: UserRole.DELIVERY_PARTNER,
          isActive: true,
          deliveryAvailability: DeliveryPartnerAvailability.AVAILABLE,
        },
        create: {
          email: "dp.test.partnerb@mediserve.test",
          name: "Courier B",
          passwordHash: hash,
          role: UserRole.DELIVERY_PARTNER,
        },
      }),
      prisma.user.upsert({
        where: { email: "dp.test.suspended@mediserve.test" },
        update: {
          name: "Suspended Courier",
          role: UserRole.DELIVERY_PARTNER,
          isActive: false,
        },
        create: {
          email: "dp.test.suspended@mediserve.test",
          name: "Suspended Courier",
          passwordHash: hash,
          role: UserRole.DELIVERY_PARTNER,
          isActive: false,
        },
      }),
    ]);

    adminId = admin.id;
    pharmacistId = pharm.id;
    customerId = cust.id;
    partnerAId = pA.id;
    partnerBId = pB.id;
    suspendedPartnerId = pSusp.id;

    const category = await prisma.category.findFirstOrThrow();
    const uniqueSlug = `dp-isolated-otc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const isolatedMed = await prisma.medicine.create({
      data: {
        categoryId: category.id,
        name: "Delivery Isolated OTC Pack",
        slug: uniqueSlug,
        genericName: "Ascorbic Acid",
        manufacturer: "MediServe Test Labs",
        form: "TABLET",
        strength: "500mg",
        packSize: "10 Tablets",
        pricePaise: 15000,
        mrpPaise: 18000,
        requiresPrescription: false,
        dosageSummary: "Isolated delivery-partner test fixture",
        sideEffects: "None",
        storageInstructions: "Room temperature",
        imageUrl: "/images/medicines/calciwell-d3-60k-softgels.webp",
        batches: {
          create: {
            batchNumber: `DP-ISO-${Date.now()}`,
            quantityAvailable: 40,
            quantityReserved: 0,
            expiryDate: new Date(Date.now() + 180 * 86_400_000),
          },
        },
      },
      select: { id: true },
    });
    otcMedId = isolatedMed.id;
    invalidateCacheTags(["catalogue:categories"]);
  });

  beforeEach(() => {
    resetRateLimitStore();
    vi.clearAllMocks();
  });

  afterAll(async () => {
    if (otcMedId) {
      await prisma.inventoryMovement.deleteMany({
        where: { batch: { medicineId: otcMedId } },
      });
      await prisma.orderItem.deleteMany({ where: { medicineId: otcMedId } });
      await prisma.stockReservationItem.deleteMany({ where: { medicineId: otcMedId } });
    }
    for (const orderId of cleanupOrderIds) {
      await prisma.codSettlement.deleteMany({ where: { orderId } });
      await prisma.payment.deleteMany({ where: { orderId } });
      await prisma.delivery.deleteMany({ where: { orderId } });
      await prisma.order.deleteMany({ where: { id: orderId } });
    }
    await prisma.cart.deleteMany({ where: { userId: customerId } });
    await prisma.checkoutSession.deleteMany({ where: { customerId } });
    if (otcMedId) {
      await prisma.inventoryBatch.deleteMany({ where: { medicineId: otcMedId } });
      await prisma.medicine.deleteMany({ where: { id: otcMedId } });
      invalidateCacheTags(["catalogue:categories"]);
    }
  });

  it("blocks non-partner roles & unauthenticated calls, enforces customer-only self registration, and blocks suspended partners", async () => {
    // Public registration never assigns DELIVERY_PARTNER
    const selfRegEmail = `dp.selfreg.${Date.now()}@mediserve.test`;
    const regReq = new Request("http://127.0.0.1/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Attempted Courier",
        email: selfRegEmail,
        password: "StrongPassword#2026",
        role: "DELIVERY_PARTNER",
      }),
    });
    const regRes = await registerPost(regReq);
    expect(regRes.status).toBe(201);
    const createdUser = await prisma.user.findUniqueOrThrow({
      where: { email: selfRegEmail },
    });
    expect(createdUser.role).toBe(UserRole.CUSTOMER);

    // Unauthenticated & Customer/Pharmacist/Admin blocked from /api/delivery/overview
    mockAuth.mockResolvedValue(null);
    expect((await overviewGet()).status).toBe(401);

    setSession(customerId, UserRole.CUSTOMER);
    expect((await overviewGet()).status).toBe(403);
    expect((await walletGet()).status).toBe(403);

    setSession(pharmacistId, UserRole.PHARMACIST);
    expect((await overviewGet()).status).toBe(403);

    setSession(adminId, UserRole.ADMIN);
    expect((await overviewGet()).status).toBe(403);

    // Suspended partner blocked immediately even with role session claim
    setSession(suspendedPartnerId, UserRole.DELIVERY_PARTNER);
    expect([401, 403]).toContain((await overviewGet()).status);

    // Partner blocked from viewing actual private customer prescription files
    const rxRow = await prisma.prescription.create({
      data: {
        referenceCode: `RX-DP-PRIV-${Date.now()}`,
        customerId,
        patientName: "Kavya Reddy",
        doctorName: "Dr. Rao",
        issuedAt: new Date(Date.now() - 3_600_000),
        expiresAt: new Date(Date.now() + 86_400_000 * 30),
      },
    });
    setSession(partnerAId, UserRole.DELIVERY_PARTNER);
    const rxRes = await rxFileGet(
      new Request(`http://127.0.0.1/api/prescriptions/${rxRow.id}/file`),
      { params: Promise.resolve({ id: rxRow.id }) }
    );
    expect(rxRes.status).toBe(403);
  });

  it("toggles availability cleanly and enforces IDOR isolation, unprepared pickup block, decline & reassignment access revocation", async () => {
    const order = await createCodOrderReadyForDispatch();
    const unreadyOrder = await createCodOrderReadyForDispatch({ skipReadyStage: true });

    // Admin assigns order to Partner A
    setSession(adminId, UserRole.ADMIN);
    const assignRes = await adminDeliveryAssignPost(
      new Request("http://127.0.0.1/api/admin/deliveries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, partnerId: partnerAId }),
      })
    );
    expect(assignRes.status).toBe(200);

    // Partner B cannot inspect or accept Partner A's order
    setSession(partnerBId, UserRole.DELIVERY_PARTNER);
    expect(
      (
        await assignmentDetailGet(
          new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}`),
          { params: Promise.resolve({ orderId: order.id }) }
        )
      ).status
    ).toBe(403);
    expect(
      (
        await acceptPost(
          new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/accept`, {
            method: "POST",
          }),
          { params: Promise.resolve({ orderId: order.id }) }
        )
      ).status
    ).toBe(403);

    // Availability switch by Partner A
    setSession(partnerAId, UserRole.DELIVERY_PARTNER);
    const availRes = await availabilityPatch(
      new Request("http://127.0.0.1/api/delivery/availability", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ availability: DeliveryPartnerAvailability.BUSY }),
      })
    );
    expect(availRes.status).toBe(200);

    // Partner A declines -> access immediately revoked and returned to PENDING_ASSIGNMENT
    const declRes = await declinePost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Route shift ended early" }),
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    expect(declRes.status).toBe(200);

    expect(
      (
        await assignmentDetailGet(
          new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}`),
          { params: Promise.resolve({ orderId: order.id }) }
        )
      ).status
    ).toBe(403);

    // Cannot assign or confirm pickup on unprepared order (CONFIRMED)
    setSession(adminId, UserRole.ADMIN);
    const unreadyAssign = await adminDeliveryAssignPost(
      new Request("http://127.0.0.1/api/admin/deliveries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: unreadyOrder.id, partnerId: partnerAId }),
      })
    );
    expect(unreadyAssign.status).toBe(409);
  });

  it("enforces OTP confidentiality, wrong-attempt 5x lockout, expiry & regeneration invalidation, single inventory deduction, COD mismatch guard, handover & admin settlement", async () => {
    const order = await createCodOrderReadyForDispatch();

    // Admin assigns Partner A
    setSession(adminId, UserRole.ADMIN);
    await adminDeliveryAssignPost(
      new Request("http://127.0.0.1/api/admin/deliveries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, partnerId: partnerAId }),
      })
    );

    // Partner A accepts & confirms pharmacy pickup -> OTP issued cleanly; single inventory deduction happens at OUT_FOR_DELIVERY
    setSession(partnerAId, UserRole.DELIVERY_PARTNER);
    expect(
      (
        await acceptPost(
          new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/accept`, {
            method: "POST",
          }),
          { params: Promise.resolve({ orderId: order.id }) }
        )
      ).status
    ).toBe(200);

    const pickupRes = await pickupPost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/pickup`, {
        method: "POST",
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    expect(pickupRes.status).toBe(200);
    const pickupBody = await pickupRes.json();
    expect(JSON.stringify(pickupBody)).not.toContain("deliveryPinHash");
    expect(JSON.stringify(pickupBody)).not.toContain("deliveryPinEncrypted");

    // Start Out for Delivery -> deducts physical stock once
    const batchBefore = await prisma.inventoryMovement.count({
      where: { referenceId: order.id, movementType: InventoryMovementType.STOCK_FULFILLED },
    });
    expect(batchBefore).toBe(0);

    const dispatchRes = await outForDeliveryPost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/out-for-delivery`, {
        method: "POST",
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    expect(dispatchRes.status).toBe(200);

    const batchAfter = await prisma.inventoryMovement.count({
      where: { referenceId: order.id, movementType: InventoryMovementType.STOCK_FULFILLED },
    });
    expect(batchAfter).toBe(1);

    // Partner & Admin CANNOT view customerOtp from API; only Customer can
    setSession(partnerAId, UserRole.DELIVERY_PARTNER);
    const partnerOrderApi = await customerOrderDetailGet(
      new Request(`http://127.0.0.1/api/orders/${order.id}`),
      { params: Promise.resolve({ id: order.id }) }
    );
    const partnerOrderPayload = await partnerOrderApi.json();
    expect(partnerOrderPayload.order.customerOtp).toBeNull();

    setSession(adminId, UserRole.ADMIN);
    const adminOrderApi = await customerOrderDetailGet(
      new Request(`http://127.0.0.1/api/orders/${order.id}`),
      { params: Promise.resolve({ id: order.id }) }
    );
    const adminOrderPayload = await adminOrderApi.json();
    expect(adminOrderPayload.order.customerOtp).toBeNull();

    setSession(customerId, UserRole.CUSTOMER);
    const custOrderApi = await customerOrderDetailGet(
      new Request(`http://127.0.0.1/api/orders/${order.id}`),
      { params: Promise.resolve({ id: order.id }) }
    );
    const custPayload = await custOrderApi.json();
    const initialOtp: string = custPayload.order.customerOtp.otp;
    expect(initialOtp).toMatch(/^\d{6}$/);

    // Regenerate OTP invalidates initialOtp
    const regenRes = await regenerateOtpPost(
      new Request(`http://127.0.0.1/api/orders/${order.id}/delivery-otp`, { method: "POST" }),
      { params: Promise.resolve({ id: order.id }) }
    );
    expect(regenRes.status).toBe(200);
    const regenPayload = await regenRes.json();
    const freshOtp: string = regenPayload.otp;
    expect(freshOtp).toMatch(/^\d{6}$/);

    // Partner cannot regenerate Customer OTP
    setSession(partnerAId, UserRole.DELIVERY_PARTNER);
    expect(
      (
        await regenerateOtpPost(
          new Request(`http://127.0.0.1/api/orders/${order.id}/delivery-otp`, { method: "POST" }),
          { params: Promise.resolve({ id: order.id }) }
        )
      ).status
    ).toBe(403);

    // 5 wrong OTP attempts lock out verification (attempt count committed, not rolled back)
    const wrongOtp = initialOtp === freshOtp ? "000001" : initialOtp;
    for (let i = 1; i <= 4; i++) {
      const badRes = await completePost(
        new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            otp: wrongOtp,
            collectedAmountPaise: order.pricing.totalPaise,
          }),
        }),
        { params: Promise.resolve({ orderId: order.id }) }
      );
      expect(badRes.status).toBe(400);
    }
    const fifthRes = await completePost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otp: wrongOtp,
          collectedAmountPaise: order.pricing.totalPaise,
        }),
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    expect(fifthRes.status).toBe(423);

    // Clear test lockout timestamp cleanly for subsequent tests, simulate expiry check
    await prisma.order.update({
      where: { id: order.id },
      data: {
        deliveryPinLockedUntil: null,
        deliveryPinAttempts: 0,
        deliveryPinExpiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expiredRes = await completePost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otp: freshOtp,
          collectedAmountPaise: order.pricing.totalPaise,
        }),
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    expect(expiredRes.status).toBe(409);

    // Reset expiry to valid window -> test COD amount mismatch flags RECONCILIATION_REQUIRED cleanly
    await prisma.order.update({
      where: { id: order.id },
      data: { deliveryPinExpiresAt: new Date(Date.now() + 3_600_000) },
    });
    const mismatchRes = await completePost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otp: freshOtp,
          collectedAmountPaise: order.pricing.totalPaise - 100,
        }),
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    expect(mismatchRes.status).toBe(409);
    const flaggedPayment = await prisma.payment.findUniqueOrThrow({ where: { orderId: order.id } });
    expect(flaggedPayment.status).toBe(PaymentStatus.RECONCILIATION_REQUIRED);

    // Restore PENDING payment for exact completion verification
    await prisma.payment.update({
      where: { id: flaggedPayment.id },
      data: {
        status: PaymentStatus.PENDING,
        collectedAmountPaise: null,
        reconciliationStatus: "AWAITING_COLLECTION",
      },
    });

    // Valid OTP + exact COD succeeds atomically and prevents duplicate completion
    const okRes = await completePost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otp: freshOtp,
          collectedAmountPaise: order.pricing.totalPaise,
          notes: "Handed cleanly at door",
        }),
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    expect(okRes.status).toBe(200);
    const completedDetail = (await okRes.json()).delivery;
    expect(completedDetail.deliveryStatus).toBe(DeliveryStatus.DELIVERED);
    expect(completedDetail.codCollected).toBe(true);
    expect(completedDetail.contactPhone).toContain("••••••");

    const replayRes = await completePost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otp: freshOtp,
          collectedAmountPaise: order.pricing.totalPaise,
        }),
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    expect(replayRes.status).toBe(409);

    // Partner wallet & handover submission (Partner CANNOT self-settle)
    const walletBefore = (await (await walletGet()).json()).wallet;
    expect(walletBefore.summary.awaitingHandoverPaise).toBeGreaterThanOrEqual(
      order.pricing.totalPaise
    );

    const handoverRes = await handoverPost(
      new Request("http://127.0.0.1/api/delivery/wallet/handover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderIds: [order.id], handoverReference: "BATCH-DP-INT-01" }),
      })
    );
    expect(handoverRes.status).toBe(200);

    // Partner cannot hit Admin settle endpoint
    expect(
      (
        await adminReconcilePost(
          new Request(`http://127.0.0.1/api/admin/payments/${flaggedPayment.id}/reconcile`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              settledAmountPaise: order.pricing.totalPaise,
              status: CodSettlementStatus.SETTLED,
            }),
          }),
          { params: Promise.resolve({ paymentId: flaggedPayment.id }) }
        )
      ).status
    ).toBe(403);

    // Admin verifies settlement -> Partner wallet reflects settledCashPaise & notifications fire
    setSession(adminId, UserRole.ADMIN);
    const adminSettleRes = await adminReconcilePost(
      new Request(`http://127.0.0.1/api/admin/payments/${flaggedPayment.id}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settledAmountPaise: order.pricing.totalPaise,
          status: CodSettlementStatus.SETTLED,
          settlementReference: `STL-INT-${Date.now()}`,
        }),
      }),
      { params: Promise.resolve({ paymentId: flaggedPayment.id }) }
    );
    expect(adminSettleRes.status).toBe(201);

    setSession(partnerAId, UserRole.DELIVERY_PARTNER);
    const historyBody = (
      await (
        await historyGet(
          new Request(`http://127.0.0.1/api/delivery/history?search=${order.orderNumber}`)
        )
      ).json()
    ).history;
    expect(historyBody.items.some((i: { orderId: string }) => i.orderId === order.id)).toBe(true);

    const notifsBody = await (
      await notificationsGet(new Request("http://127.0.0.1/api/delivery/notifications"))
    ).json();
    expect(notifsBody.notifications.length).toBeGreaterThan(0);

    const markAllRes = await notificationsPatch(
      new Request("http://127.0.0.1/api/delivery/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: "ALL" }),
      })
    );
    expect(markAllRes.status).toBe(200);
    expect((await markAllRes.json()).unreadCount).toBe(0);
  });

  it("records failed delivery and RETURN_PENDING without marking COD paid or auto-restocking inventory", async () => {
    const order = await createCodOrderReadyForDispatch();

    setSession(adminId, UserRole.ADMIN);
    await adminDeliveryAssignPost(
      new Request("http://127.0.0.1/api/admin/deliveries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, partnerId: partnerAId }),
      })
    );

    setSession(partnerAId, UserRole.DELIVERY_PARTNER);
    await acceptPost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/accept`, {
        method: "POST",
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    await pickupPost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/pickup`, {
        method: "POST",
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    await outForDeliveryPost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/out-for-delivery`, {
        method: "POST",
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );

    const restockBefore = await prisma.inventoryMovement.count({
      where: {
        referenceId: order.id,
        movementType: InventoryMovementType.AUTHORIZED_RETURN_RESTOCK,
      },
    });

    const failRes = await failPost(
      new Request(`http://127.0.0.1/api/delivery/assignments/${order.id}/fail`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reasonCode: "CUSTOMER_REFUSED",
          failureReason: "Recipient declined package at gate",
          markReturnPending: true,
        }),
      }),
      { params: Promise.resolve({ orderId: order.id }) }
    );
    expect(failRes.status).toBe(200);
    const failedDetail = (await failRes.json()).delivery;
    expect(failedDetail.deliveryStatus).toBe(DeliveryStatus.RETURN_PENDING);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { orderId: order.id } });
    expect(payment.status).toBe(PaymentStatus.PENDING);

    const restockAfter = await prisma.inventoryMovement.count({
      where: {
        referenceId: order.id,
        movementType: InventoryMovementType.AUTHORIZED_RETURN_RESTOCK,
      },
    });
    expect(restockAfter).toBe(restockBefore);
  });
});
