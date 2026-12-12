// @vitest-environment node
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import {
  DeliveryStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PrescriptionStatus,
  ReservationStatus,
  UserRole,
} from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as ordersGet, POST as ordersPost } from "@/app/api/orders/route";
import { GET as orderDetailGet } from "@/app/api/orders/[id]/route";
import { PATCH as orderStatusPatch } from "@/app/api/orders/[id]/status/route";
import { POST as deliveryAssignPost } from "@/app/api/delivery/[orderId]/assign/route";
import { POST as codCollectPost } from "@/app/api/delivery/[orderId]/cod-collect/route";
import { prisma } from "@/lib/db";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { checkoutServerService } from "@/services/checkout.server";
import { deliveryPartnerService } from "@/services/delivery-partner.server";
import { deliveryServerService } from "@/services/delivery.server";
import { orderServerService } from "@/services/order.server";

const mockAuth = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

async function createCustomerWithAddress(label: string) {
  const suffix = `${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const passwordHash = await bcrypt.hash("TestOrder#2026", 10);
  const user = await prisma.user.create({
    data: {
      name: `COD Customer ${label}`,
      email: `cod.${label}.${suffix}@mediserve.test`,
      phone: "+919876543210",
      passwordHash,
      role: UserRole.CUSTOMER,
    },
  });
  const address = await prisma.address.create({
    data: {
      userId: user.id,
      label: "Home",
      recipientName: user.name,
      phone: "+919876543210",
      line1: "221B Indiranagar 100ft Rd",
      city: "Bengaluru",
      state: "Karnataka",
      postalCode: "560038",
      country: "India",
      isDefault: true,
    },
  });
  return { user, address };
}

function setActor(user: { id: string; email: string; name: string; role: UserRole }) {
  mockAuth.mockResolvedValue({
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });
}

describe("Cash on Delivery order placement, inventory consistency, Rx revalidation, and delivery lifecycle", () => {
  let categoryId: string;
  let adminUser: { id: string; email: string; name: string; role: UserRole };
  let pharmacistUser: { id: string; email: string; name: string; role: UserRole };
  let deliveryPartner: { id: string; email: string; name: string; role: UserRole };

  beforeAll(async () => {
    const category = await prisma.category.findFirstOrThrow();
    categoryId = category.id;
    adminUser = await prisma.user.findFirstOrThrow({
      where: { role: UserRole.ADMIN, isActive: true },
    });
    pharmacistUser = await prisma.user.findFirstOrThrow({
      where: { role: UserRole.PHARMACIST, isActive: true },
    });
    deliveryPartner = await prisma.user.findFirstOrThrow({
      where: { role: UserRole.DELIVERY_PARTNER, isActive: true },
    });
  });

  beforeEach(() => {
    resetRateLimitStore();
    mockAuth.mockReset();
    mockAuth.mockResolvedValue(null);
  });

  afterAll(async () => {
    // Clean up synthetic test products created strictly on mediserve_test
    const synMeds = await prisma.medicine.findMany({
      where: { slug: { startsWith: "syn-cod-" } },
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
        where: { referenceCode: { startsWith: "RX-ORD-" } },
      });
      await prisma.checkoutSession.deleteMany({
        where: { customer: { email: { endsWith: "@mediserve.test" } } },
      });
      await prisma.medicine.deleteMany({ where: { id: { in: medIds } } });
    }
    await prisma.$disconnect();
  });

  it("places OTC COD order, preserves unpurchased cart items, resists idempotent duplicate clicks, blocks expiration release, and rejects unsupported methods", async () => {
    const { user: customerA, address } = await createCustomerWithAddress("otc");
    const { user: customerB } = await createCustomerWithAddress("idor-b");

    const purchasedMed = await prisma.medicine.create({
      data: {
        categoryId,
        name: "Synthetic COD Vitamin D3",
        slug: `syn-cod-d3-${Date.now()}`,
        genericName: "Cholecalciferol",
        manufacturer: "MediServe Labs",
        form: "CAPSULE",
        strength: "60000 IU",
        packSize: "8 Capsules",
        pricePaise: 26000,
        mrpPaise: 30000,
        requiresPrescription: false,
        dosageSummary: "Synthetic COD test",
        sideEffects: "None",
        storageInstructions: "Dry place",
        imageUrl: "/images/medicines/calciwell-d3-60k-softgels.webp",
      },
    });
    const unpurchasedMed = await prisma.medicine.create({
      data: {
        categoryId,
        name: "Synthetic COD Extra Zinc",
        slug: `syn-cod-zinc-${Date.now()}`,
        genericName: "Zinc",
        manufacturer: "MediServe Labs",
        form: "TABLET",
        strength: "20mg",
        packSize: "15 Tablets",
        pricePaise: 12000,
        mrpPaise: 14000,
        requiresPrescription: false,
        dosageSummary: "Synthetic COD test",
        sideEffects: "None",
        storageInstructions: "Dry place",
        imageUrl: "/images/medicines/zincshield-vitamin-c-chewables.webp",
      },
    });

    const batch = await prisma.inventoryBatch.create({
      data: {
        medicineId: purchasedMed.id,
        batchNumber: "COD-B1",
        quantityAvailable: 10,
        quantityReserved: 0,
        expiryDate: new Date(Date.now() + 180 * 86_400_000),
      },
    });

    const cart = await prisma.cart.create({
      data: {
        userId: customerA.id,
        items: {
          create: {
            medicineId: purchasedMed.id,
            quantity: 2,
            unitPricePaiseAtAdd: purchasedMed.pricePaise,
          },
        },
      },
    });

    setActor(customerA);
    const checkout = await checkoutServerService.createCheckoutSession(
      {
        userId: customerA.id,
        email: customerA.email,
        name: customerA.name,
        role: UserRole.CUSTOMER,
      },
      { addressId: address.id, idempotencyKey: `chk_cod_${Date.now()}` }
    );

    // Add unrelated medicine AFTER checkout session created to verify Scenario 12
    await prisma.cartItem.create({
      data: {
        cartId: cart.id,
        medicineId: unpurchasedMed.id,
        quantity: 1,
        unitPricePaiseAtAdd: unpurchasedMed.pricePaise,
      },
    });

    // Reject unsupported RAZORPAY online payment method
    const razorpayReject = await ordersPost(
      new NextRequest("http://localhost:3000/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost:3000",
          "idempotency-key": `ord_rzp_blk_${Date.now()}`,
        },
        body: JSON.stringify({
          checkoutSessionId: checkout.session.id,
          paymentMethod: "RAZORPAY",
        }),
      })
    );
    expect(razorpayReject.status).toBe(400);

    // Parallel identical Place Order requests -> single CONFIRMED COD order with Payment status PENDING
    const ordKey = `ord_idemp_${Date.now()}`;
    const [res1, res2] = await Promise.all([
      ordersPost(
        new NextRequest("http://localhost:3000/api/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            origin: "http://localhost:3000",
            "idempotency-key": ordKey,
          },
          body: JSON.stringify({
            checkoutSessionId: checkout.session.id,
            paymentMethod: "CASH_ON_DELIVERY",
          }),
        })
      ),
      ordersPost(
        new NextRequest("http://localhost:3000/api/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            origin: "http://localhost:3000",
            "idempotency-key": ordKey,
          },
          body: JSON.stringify({
            checkoutSessionId: checkout.session.id,
            paymentMethod: "CASH_ON_DELIVERY",
          }),
        })
      ),
    ]);

    expect([res1.status, res2.status].sort()).toEqual([200, 201]);
    const body1 = (await res1.json()) as {
      order: {
        id: string;
        status: OrderStatus;
        payment: { status: PaymentStatus; method: PaymentMethod };
      };
    };
    const body2 = (await res2.json()) as { order: { id: string } };
    expect(body1.order.id).toBe(body2.order.id);
    expect(body1.order.status).toBe(OrderStatus.CONFIRMED);
    expect(body1.order.payment.method).toBe(PaymentMethod.CASH_ON_DELIVERY);
    expect(body1.order.payment.status).toBe(PaymentStatus.PENDING);

    // Verify physical inventory NOT deducted yet & committed reservation protected from expiration sweep
    await prisma.stockReservation.update({
      where: { checkoutSessionId: checkout.session.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const sweepResult = await checkoutServerService.expireStaleCheckouts(new Date());
    expect(sweepResult.expiredCount).toBe(0);

    const batchState = await prisma.inventoryBatch.findUniqueOrThrow({ where: { id: batch.id } });
    expect(batchState.quantityAvailable).toBe(10);
    expect(batchState.quantityReserved).toBe(2);

    // Verify purchased medicine cleared from cart while unrelated zinc item preserved
    const remainingCartItems = await prisma.cartItem.findMany({ where: { cartId: cart.id } });
    expect(remainingCartItems.map((c) => c.medicineId)).toEqual([unpurchasedMed.id]);

    // Customer A can list/view; Customer B receives 403 IDOR denial
    const listRes = await ordersGet(new NextRequest("http://localhost:3000/api/orders"));
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { orders: Array<{ id: string }> };
    expect(listJson.orders.some((o) => o.id === body1.order.id)).toBe(true);

    setActor(customerB);
    const idorGet = await orderDetailGet(new Request("http://localhost:3000"), {
      params: Promise.resolve({ id: body1.order.id }),
    });
    expect(idorGet.status).toBe(403);
  });

  it("enforces prescription validity across placement and fulfillment, rejects expired reservations, and prevents double physical deduction or auto-restock", async () => {
    const { user, address } = await createCustomerWithAddress("rx-full");

    const rxMed = await prisma.medicine.create({
      data: {
        categoryId,
        name: "Synthetic COD Atorva",
        slug: `syn-cod-atorva-${Date.now()}`,
        genericName: "Atorvastatin",
        manufacturer: "MediServe Rx",
        form: "TABLET",
        strength: "20mg",
        packSize: "10 Tablets",
        pricePaise: 31000,
        mrpPaise: 34000,
        requiresPrescription: true,
        dosageSummary: "Synthetic Rx order test",
        sideEffects: "None",
        storageInstructions: "Dry place",
        imageUrl: "/images/medicines/lipiclear-atorvastatin-20.webp",
      },
    });

    const batch = await prisma.inventoryBatch.create({
      data: {
        medicineId: rxMed.id,
        batchNumber: "COD-RX-B1",
        quantityAvailable: 10,
        quantityReserved: 0,
        expiryDate: new Date(Date.now() + 180 * 86_400_000),
      },
    });

    const rx = await prisma.prescription.create({
      data: {
        referenceCode: `RX-ORD-${Date.now()}`,
        customerId: user.id,
        patientName: user.name,
        doctorName: "Dr. Menon",
        issuedAt: new Date(),
        status: PrescriptionStatus.APPROVED,
        reviewedById: pharmacistUser.id,
        reviewedAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
        documents: {
          create: {
            uploadedById: user.id,
            storageBucket: "mediserve-prescriptions-dev",
            storageKey: `private/rx/cod_${Date.now()}.png`,
            originalFilename: "rx.png",
            mimeType: "image/png",
            fileSizeBytes: 120,
            fileSha256: crypto.createHash("sha256").update("rx").digest("hex"),
          },
        },
        approvedMedicines: {
          create: { medicineId: rxMed.id, approvedQuantity: 2 },
        },
      },
    });

    await prisma.cart.create({
      data: {
        userId: user.id,
        items: {
          create: { medicineId: rxMed.id, quantity: 2, unitPricePaiseAtAdd: rxMed.pricePaise },
        },
      },
    });

    // 1. Expired checkout reservation cannot place an order
    const expSession = await checkoutServerService.createCheckoutSession(
      { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
      { addressId: address.id, idempotencyKey: `chk_exp_${Date.now()}` }
    );
    await prisma.checkoutSession.update({
      where: { id: expSession.session.id },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });
    await prisma.stockReservation.update({
      where: { checkoutSessionId: expSession.session.id },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });

    await expect(
      orderServerService.placeCodOrder(
        { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
        {
          checkoutSessionId: expSession.session.id,
          paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
          idempotencyKey: `ord_exp_fail_${Date.now()}`,
        }
      )
    ).rejects.toMatchObject({ code: "RESERVATION_EXPIRED" });

    // 2. Valid reservation confirms Rx COD order cleanly
    const validCheckout = await checkoutServerService.createCheckoutSession(
      { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
      { addressId: address.id, idempotencyKey: `chk_rx_ok_${Date.now()}` }
    );
    const placed = await orderServerService.placeCodOrder(
      { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
      {
        checkoutSessionId: validCheckout.session.id,
        paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
        idempotencyKey: `ord_rx_ok_${Date.now()}`,
      }
    );

    // 3. Invalidating prescription blocks pharmacist fulfillment
    await prisma.prescription.update({
      where: { id: rx.id },
      data: { status: PrescriptionStatus.REJECTED },
    });

    setActor(pharmacistUser);
    const blockedPrep = await orderStatusPatch(
      new NextRequest(`http://localhost:3000/api/orders/${placed.order.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ toStatus: OrderStatus.PROCESSING }),
      }),
      { params: Promise.resolve({ id: placed.order.id }) }
    );
    expect(blockedPrep.status).toBe(409);

    // Restore valid Rx and progress cleanly: CONFIRMED -> PROCESSING -> PACKED -> READY_FOR_DISPATCH
    await prisma.prescription.update({
      where: { id: rx.id },
      data: { status: PrescriptionStatus.APPROVED },
    });

    // Customer strictly forbidden from modifying fulfillment status or collecting COD cash
    setActor(user);
    const custStatusRes = await orderStatusPatch(
      new NextRequest(`http://localhost:3000/api/orders/${placed.order.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ toStatus: OrderStatus.PROCESSING }),
      }),
      { params: Promise.resolve({ id: placed.order.id }) }
    );
    expect(custStatusRes.status).toBe(403);

    const custCollectRes = await codCollectPost(
      new NextRequest(`http://localhost:3000/api/delivery/${placed.order.id}/cod-collect`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ collectedAmountPaise: placed.order.pricing.totalPaise }),
      }),
      { params: Promise.resolve({ orderId: placed.order.id }) }
    );
    expect(custCollectRes.status).toBe(403);

    // Pharmacist progresses pharmacy stages
    await orderServerService.transitionOrderStatus(
      {
        userId: pharmacistUser.id,
        email: pharmacistUser.email,
        name: pharmacistUser.name,
        role: UserRole.PHARMACIST,
      },
      placed.order.id,
      { toStatus: OrderStatus.PROCESSING }
    );
    await orderServerService.transitionOrderStatus(
      {
        userId: pharmacistUser.id,
        email: pharmacistUser.email,
        name: pharmacistUser.name,
        role: UserRole.PHARMACIST,
      },
      placed.order.id,
      { toStatus: OrderStatus.PACKED }
    );
    await orderServerService.transitionOrderStatus(
      {
        userId: pharmacistUser.id,
        email: pharmacistUser.email,
        name: pharmacistUser.name,
        role: UserRole.PHARMACIST,
      },
      placed.order.id,
      { toStatus: OrderStatus.READY_FOR_DISPATCH }
    );

    // Admin assigns delivery partner
    setActor(adminUser);
    const assignRes = await deliveryAssignPost(
      new NextRequest(`http://localhost:3000/api/delivery/${placed.order.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ partnerId: deliveryPartner.id }),
      }),
      { params: Promise.resolve({ orderId: placed.order.id }) }
    );
    expect(assignRes.status).toBe(200);

    // Delivery partner dispatches -> physical inventory deducted ONCE (10->8 avail, 2->0 reserved)
    const dispatchRes = await orderServerService.transitionOrderStatus(
      {
        userId: deliveryPartner.id,
        email: deliveryPartner.email,
        name: deliveryPartner.name,
        role: UserRole.DELIVERY_PARTNER,
      },
      placed.order.id,
      { toStatus: OrderStatus.OUT_FOR_DELIVERY }
    );
    expect(dispatchRes.physicalInventoryDeducted).toBe(true);

    const bAfterDispatch = await prisma.inventoryBatch.findUniqueOrThrow({
      where: { id: batch.id },
    });
    expect(bAfterDispatch.quantityAvailable).toBe(8);
    expect(bAfterDispatch.quantityReserved).toBe(0);

    // Customer cannot cancel once dispatched
    await expect(
      orderServerService.cancelCustomerOrder(
        { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
        placed.order.id,
        "Too late cancel test"
      )
    ).rejects.toMatchObject({ code: "CANCELLATION_WINDOW_CLOSED" });

    // Delivery partner reports failure -> re-dispatches -> physical inventory NOT deducted twice!
    await deliveryServerService.updateDeliveryStatus(
      {
        userId: deliveryPartner.id,
        email: deliveryPartner.email,
        name: deliveryPartner.name,
        role: UserRole.DELIVERY_PARTNER,
      },
      placed.order.id,
      { toStatus: DeliveryStatus.FAILED, failureReason: "Customer unavailable on first attempt" }
    );

    // Confirm failed delivery did NOT restore sellable stock (stays at 8)
    const bAfterFailure = await prisma.inventoryBatch.findUniqueOrThrow({
      where: { id: batch.id },
    });
    expect(bAfterFailure.quantityAvailable).toBe(8);

    // Retry dispatch -> inventory stays at 8 (never deducted twice!)
    const retryDispatch = await orderServerService.transitionOrderStatus(
      {
        userId: deliveryPartner.id,
        email: deliveryPartner.email,
        name: deliveryPartner.name,
        role: UserRole.DELIVERY_PARTNER,
      },
      placed.order.id,
      { toStatus: OrderStatus.OUT_FOR_DELIVERY }
    );
    expect(retryDispatch.physicalInventoryDeducted).toBe(false);
    const bAfterRetry = await prisma.inventoryBatch.findUniqueOrThrow({ where: { id: batch.id } });
    expect(bAfterRetry.quantityAvailable).toBe(8);

    // Complete delivery & record COD cash collection via cryptographic OTP verification;
    // verify direct OTP-less legacy completion/collection bypasses are strictly rejected!
    const dpActor = {
      userId: deliveryPartner.id,
      email: deliveryPartner.email,
      name: deliveryPartner.name,
      role: UserRole.DELIVERY_PARTNER,
    };

    await expect(
      deliveryServerService.updateDeliveryStatus(dpActor, placed.order.id, {
        toStatus: DeliveryStatus.DELIVERED,
      })
    ).rejects.toMatchObject({ code: "OTP_VERIFICATION_REQUIRED", status: 403 });

    await expect(
      orderServerService.transitionOrderStatus(dpActor, placed.order.id, {
        toStatus: OrderStatus.DELIVERED,
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    setActor(deliveryPartner);
    const bypassCollect = await codCollectPost(
      new NextRequest(`http://localhost:3000/api/delivery/${placed.order.id}/cod-collect`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ collectedAmountPaise: placed.order.pricing.totalPaise }),
      }),
      { params: Promise.resolve({ orderId: placed.order.id }) }
    );
    expect(bypassCollect.status).toBe(403);

    // Issue fresh customer OTP cleanly and complete delivery with exact COD
    const custOtp = await deliveryPartnerService.regenerateCustomerDeliveryOtp(
      { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
      placed.order.id
    );
    const completed = await deliveryPartnerService.completeDeliveryWithOtpAndCod(
      dpActor,
      placed.order.id,
      {
        otp: custOtp.otp,
        collectedAmountPaise: placed.order.pricing.totalPaise,
      }
    );
    expect(completed.deliveryStatus).toBe("DELIVERED");
    expect(completed.paymentStatus).toBe(PaymentStatus.COLLECTED);

    await expect(
      deliveryPartnerService.completeDeliveryWithOtpAndCod(dpActor, placed.order.id, {
        otp: custOtp.otp,
        collectedAmountPaise: placed.order.pricing.totalPaise,
      })
    ).rejects.toMatchObject({ code: "DUPLICATE_DELIVERY_COMPLETION", status: 409 });
  });

  it("handles concurrent cancellation vs fulfillment dispatch race safely and releases cancelled stock atomically", async () => {
    const { user, address } = await createCustomerWithAddress("race-cancel");
    const med = await prisma.medicine.create({
      data: {
        categoryId,
        name: "Synthetic COD CancelRace",
        slug: `syn-cod-cancelrace-${Date.now()}`,
        genericName: "Paracetamol",
        manufacturer: "MediServe Labs",
        form: "TABLET",
        strength: "650mg",
        packSize: "15 Tablets",
        pricePaise: 9000,
        mrpPaise: 11000,
        requiresPrescription: false,
        dosageSummary: "Synthetic cancel race test",
        sideEffects: "None",
        storageInstructions: "Dry place",
        imageUrl: "/images/medicines/thermocare-paracetamol-650.webp",
      },
    });
    const batch = await prisma.inventoryBatch.create({
      data: {
        medicineId: med.id,
        batchNumber: "COD-RACE-B1",
        quantityAvailable: 5,
        quantityReserved: 0,
        expiryDate: new Date(Date.now() + 180 * 86_400_000),
      },
    });

    await prisma.cart.create({
      data: {
        userId: user.id,
        items: { create: { medicineId: med.id, quantity: 3, unitPricePaiseAtAdd: med.pricePaise } },
      },
    });

    const chk = await checkoutServerService.createCheckoutSession(
      { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
      { addressId: address.id, idempotencyKey: `chk_racec_${Date.now()}` }
    );
    const placed = await orderServerService.placeCodOrder(
      { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
      {
        checkoutSessionId: chk.session.id,
        paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
        idempotencyKey: `ord_racec_${Date.now()}`,
      }
    );

    // Move to PACKED first so both Customer Cancel and Admin READY_FOR_DISPATCH race atomically
    await orderServerService.transitionOrderStatus(
      { userId: adminUser.id, email: adminUser.email, name: adminUser.name, role: UserRole.ADMIN },
      placed.order.id,
      { toStatus: OrderStatus.PROCESSING }
    );
    await orderServerService.transitionOrderStatus(
      { userId: adminUser.id, email: adminUser.email, name: adminUser.name, role: UserRole.ADMIN },
      placed.order.id,
      { toStatus: OrderStatus.PACKED }
    );

    const outcomes = await Promise.allSettled([
      orderServerService.cancelCustomerOrder(
        { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
        placed.order.id,
        "Parallel cancel attempt"
      ),
      orderServerService.transitionOrderStatus(
        {
          userId: adminUser.id,
          email: adminUser.email,
          name: adminUser.name,
          role: UserRole.ADMIN,
        },
        placed.order.id,
        { toStatus: OrderStatus.READY_FOR_DISPATCH }
      ),
    ]);

    const ok = outcomes.filter((o) => o.status === "fulfilled");
    const err = outcomes.filter((o) => o.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(err).toHaveLength(1);

    const finalOrder = await prisma.order.findUniqueOrThrow({ where: { id: placed.order.id } });
    const finalBatch = await prisma.inventoryBatch.findUniqueOrThrow({ where: { id: batch.id } });
    if (finalOrder.status === OrderStatus.CANCELLED) {
      expect(finalBatch.quantityAvailable).toBe(5);
      expect(finalBatch.quantityReserved).toBe(0);
    } else {
      expect(finalOrder.status).toBe(OrderStatus.READY_FOR_DISPATCH);
      expect(finalBatch.quantityAvailable).toBe(5);
      expect(finalBatch.quantityReserved).toBe(3);
    }

    // Silence unused import warning cleanly by asserting ReservationStatus enum exists
    expect(ReservationStatus.COMMITTED).toBe("COMMITTED");
  });
});
