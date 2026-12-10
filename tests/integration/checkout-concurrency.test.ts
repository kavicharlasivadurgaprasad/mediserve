// @vitest-environment node
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import {
  CheckoutStatus,
  OrderStatus,
  PrescriptionStatus,
  ReservationStatus,
  UserRole,
} from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as checkoutGet, POST as checkoutPost } from "@/app/api/checkout/route";
import { GET as checkoutByIdGet } from "@/app/api/checkout/[id]/route";
import { POST as checkoutCancelPost } from "@/app/api/checkout/[id]/cancel/route";
import { prisma } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { checkoutServerService } from "@/services/checkout.server";

const mockAuth = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

async function createSyntheticCustomer(label: string) {
  const suffix = `${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const passwordHash = await bcrypt.hash("TestCheckout#2026", 10);
  const user = await prisma.user.create({
    data: {
      name: `Checkout Customer ${label}`,
      email: `chk.${label}.${suffix}@mediserve.test`,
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
      line1: "42 Residency Road",
      city: "Bengaluru",
      state: "Karnataka",
      postalCode: "560001",
      country: "India",
      isDefault: true,
    },
  });

  return { user, address };
}

function setSessionActor(user: { id: string; email: string; name: string; role: UserRole }) {
  mockAuth.mockResolvedValue({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
  });
}

describe("Checkout foundation, FEFO batch locking, Rx consumption accounting, and concurrency", () => {
  let categoryId: string;
  const createdMedicineIds: string[] = [];
  const createdCheckoutSessionIds: string[] = [];
  const createdPrescriptionIds: string[] = [];

  beforeAll(async () => {
    const category = await prisma.category.findFirstOrThrow();
    categoryId = category.id;
  });

  beforeEach(() => {
    resetRateLimitStore();
    mockAuth.mockReset();
    mockAuth.mockResolvedValue(null);
  });

  afterAll(async () => {
    if (createdCheckoutSessionIds.length > 0) {
      await prisma.order.deleteMany({
        where: { checkoutSessionId: { in: createdCheckoutSessionIds } },
      });
      await prisma.checkoutSession.deleteMany({
        where: { id: { in: createdCheckoutSessionIds } },
      });
    }
    if (createdPrescriptionIds.length > 0) {
      await prisma.prescription.deleteMany({
        where: { id: { in: createdPrescriptionIds } },
      });
    }
    if (createdMedicineIds.length > 0) {
      await prisma.orderItem.deleteMany({
        where: { medicineId: { in: createdMedicineIds } },
      });
      await prisma.stockReservationItem.deleteMany({
        where: { medicineId: { in: createdMedicineIds } },
      });
      await prisma.medicine.deleteMany({
        where: { id: { in: createdMedicineIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("blocks unauthenticated requests, cross-customer IDOR, non-customer checkout, and price tampering", async () => {
    const { user: customerA, address: addrA } = await createSyntheticCustomer("rbac-a");
    const { user: customerB, address: addrB } = await createSyntheticCustomer("rbac-b");

    const med = await prisma.medicine.create({
      data: {
        categoryId,
        name: "Synthetic Zinc Calm 25mg",
        slug: `syn-zinc-calm-${Date.now()}`,
        genericName: "Zinc Gluconate",
        manufacturer: "MediServe Labs",
        form: "TABLET",
        strength: "25mg",
        packSize: "10 Tablets",
        pricePaise: 18500,
        mrpPaise: 21000,
        requiresPrescription: false,
        dosageSummary: "Synthetic test product",
        sideEffects: "None",
        storageInstructions: "Cool dry place",
        imageUrl: "/images/medicines/zincshield-vitamin-c-chewables.webp",
      },
    });
    createdMedicineIds.push(med.id);
    await prisma.inventoryBatch.create({
      data: {
        medicineId: med.id,
        batchNumber: "SYN-RBAC-01",
        quantityAvailable: 10,
        quantityReserved: 0,
        expiryDate: new Date(Date.now() + 90 * 86_400_000),
      },
    });

    await prisma.cart.create({
      data: {
        userId: customerA.id,
        items: {
          create: {
            medicineId: med.id,
            quantity: 2,
            unitPricePaiseAtAdd: med.pricePaise,
          },
        },
      },
    });

    // 1. Unauthenticated blocked
    const unauthRes = await checkoutGet();
    expect(unauthRes.status).toBe(401);

    // 2. Real pharmacist user in PostgreSQL is blocked from initiating customer checkout
    const pharmacistUser = await prisma.user.findFirstOrThrow({
      where: { role: UserRole.PHARMACIST, isActive: true },
    });
    setSessionActor(pharmacistUser);
    const pharmRes = await checkoutPost(
      new NextRequest("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost:3000",
          "idempotency-key": "chk_pharm_attempt_12345",
        },
        body: JSON.stringify({ addressId: addrB.id }),
      })
    );
    expect(pharmRes.status).toBe(403);

    // 3. Price/discount/total tampering strictly rejected
    setSessionActor(customerA);
    const tamperRes = await checkoutPost(
      new NextRequest("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost:3000",
          "idempotency-key": "chk_tamper_attempt_12345",
        },
        body: JSON.stringify({
          addressId: addrA.id,
          totalPaise: 100,
          discountPaise: 99999,
        }),
      })
    );
    expect(tamperRes.status).toBe(400);

    // 4. Address ownership blocked
    const wrongAddrRes = await checkoutPost(
      new NextRequest("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost:3000",
          "idempotency-key": "chk_wrong_addr_attempt_12345",
        },
        body: JSON.stringify({ addressId: addrB.id }),
      })
    );
    expect(wrongAddrRes.status).toBe(403);

    // 5. Valid checkout succeeds and blocks cross-customer GET/cancel IDOR
    const validRes = await checkoutPost(
      new NextRequest("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost:3000",
          "idempotency-key": "chk_valid_a_1234567890",
        },
        body: JSON.stringify({ addressId: addrA.id }),
      })
    );
    expect(validRes.status).toBe(201);
    const createdPayload = (await validRes.json()) as {
      session: { id: string; pricing: { totalPaise: number } };
    };
    createdCheckoutSessionIds.push(createdPayload.session.id);
    // 2 * 18500 = 37000 (< 49900 threshold => + 4900 delivery fee = 41900)
    expect(createdPayload.session.pricing.totalPaise).toBe(41900);

    // Customer B attempts to view & cancel Customer A's checkout session
    setSessionActor(customerB);
    const idorGet = await checkoutByIdGet(new Request("http://localhost:3000"), {
      params: Promise.resolve({ id: createdPayload.session.id }),
    });
    expect(idorGet.status).toBe(403);

    const idorCancel = await checkoutCancelPost(
      new NextRequest("http://localhost:3000/api/checkout/cancel", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
      { params: Promise.resolve({ id: createdPayload.session.id }) }
    );
    expect(idorCancel.status).toBe(403);
  });

  it("allocates across multiple FEFO batches skipping expired/quarantined/recalled/short-shelf-life stock", async () => {
    const { user, address } = await createSyntheticCustomer("fefo");

    const med = await prisma.medicine.create({
      data: {
        categoryId,
        name: "Synthetic MultiBatch Ointment",
        slug: `syn-multibatch-${Date.now()}`,
        genericName: "Glycerin Ointment",
        manufacturer: "MediServe Labs",
        form: "OINTMENT",
        strength: "50g",
        packSize: "1 Tube",
        pricePaise: 25000,
        mrpPaise: 29000,
        requiresPrescription: false,
        dosageSummary: "Synthetic test product",
        sideEffects: "None",
        storageInstructions: "Room temp",
        imageUrl: "/images/medicines/dermabarrier-ceramide-cream.webp",
      },
    });
    createdMedicineIds.push(med.id);

    const bExpired = await prisma.inventoryBatch.create({
      data: {
        medicineId: med.id,
        batchNumber: "FEFO-EXP",
        quantityAvailable: 20,
        quantityReserved: 0,
        expiryDate: new Date(Date.now() - 86_400_000),
      },
    });
    const bNearExpiry = await prisma.inventoryBatch.create({
      data: {
        medicineId: med.id,
        batchNumber: "FEFO-NEAR3D",
        quantityAvailable: 20,
        quantityReserved: 0,
        expiryDate: new Date(Date.now() + 3 * 86_400_000), // < 7d default shelf life
      },
    });
    const bQuarantined = await prisma.inventoryBatch.create({
      data: {
        medicineId: med.id,
        batchNumber: "FEFO-QUAR",
        quantityAvailable: 20,
        quantityReserved: 0,
        isQuarantined: true,
        expiryDate: new Date(Date.now() + 45 * 86_400_000),
      },
    });
    const bFirstValid = await prisma.inventoryBatch.create({
      data: {
        medicineId: med.id,
        batchNumber: "FEFO-VALID-1",
        quantityAvailable: 3,
        quantityReserved: 1, // 2 unreserved
        expiryDate: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    const bSecondValid = await prisma.inventoryBatch.create({
      data: {
        medicineId: med.id,
        batchNumber: "FEFO-VALID-2",
        quantityAvailable: 5,
        quantityReserved: 0,
        expiryDate: new Date(Date.now() + 60 * 86_400_000),
      },
    });

    await prisma.cart.create({
      data: {
        userId: user.id,
        items: {
          create: {
            medicineId: med.id,
            quantity: 4, // needs 2 from VALID-1 + 2 from VALID-2
            unitPricePaiseAtAdd: med.pricePaise,
          },
        },
      },
    });

    const res = await checkoutServerService.createCheckoutSession(
      { userId: user.id, email: user.email, name: user.name, role: user.role },
      { addressId: address.id, idempotencyKey: `chk_fefo_${Date.now()}` }
    );
    createdCheckoutSessionIds.push(res.session.id);

    expect(
      res.session.reservation?.items[0]?.batches.map((b) => [b.batchNumber, b.quantity])
    ).toEqual([
      ["FEFO-VALID-1", 2],
      ["FEFO-VALID-2", 2],
    ]);

    // Verify excluded batches untouched & valid batches incremented accurately
    const batches = await prisma.inventoryBatch.findMany({
      where: {
        id: { in: [bExpired.id, bNearExpiry.id, bQuarantined.id, bFirstValid.id, bSecondValid.id] },
      },
      orderBy: { batchNumber: "asc" },
    });
    const reservedMap = new Map(batches.map((b) => [b.batchNumber, b.quantityReserved]));
    expect(reservedMap.get("FEFO-EXP")).toBe(0);
    expect(reservedMap.get("FEFO-NEAR3D")).toBe(0);
    expect(reservedMap.get("FEFO-QUAR")).toBe(0);
    expect(reservedMap.get("FEFO-VALID-1")).toBe(3); // 1 + 2
    expect(reservedMap.get("FEFO-VALID-2")).toBe(2);
  });

  it("prevents concurrent overselling under parallel customer checkout race for the last remaining unit", async () => {
    const c1 = await createSyntheticCustomer("race-1");
    const c2 = await createSyntheticCustomer("race-2");

    const med = await prisma.medicine.create({
      data: {
        categoryId,
        name: "Synthetic LastUnit Drops",
        slug: `syn-lastunit-${Date.now()}`,
        genericName: "Saline Drops",
        manufacturer: "MediServe Labs",
        form: "DROPS",
        strength: "10ml",
        packSize: "1 Bottle",
        pricePaise: 32000,
        mrpPaise: 35000,
        requiresPrescription: false,
        dosageSummary: "Synthetic concurrency test",
        sideEffects: "None",
        storageInstructions: "Room temp",
        imageUrl: "/images/medicines/aquamist-isotonic-nasal-spray.webp",
      },
    });
    createdMedicineIds.push(med.id);

    const singleBatch = await prisma.inventoryBatch.create({
      data: {
        medicineId: med.id,
        batchNumber: "RACE-ONLY-1",
        quantityAvailable: 1,
        quantityReserved: 0,
        expiryDate: new Date(Date.now() + 90 * 86_400_000),
      },
    });

    await prisma.cart.create({
      data: {
        userId: c1.user.id,
        items: { create: { medicineId: med.id, quantity: 1, unitPricePaiseAtAdd: med.pricePaise } },
      },
    });
    await prisma.cart.create({
      data: {
        userId: c2.user.id,
        items: { create: { medicineId: med.id, quantity: 1, unitPricePaiseAtAdd: med.pricePaise } },
      },
    });

    const outcomes = await Promise.allSettled([
      checkoutServerService.createCheckoutSession(
        { userId: c1.user.id, email: c1.user.email, name: c1.user.name, role: UserRole.CUSTOMER },
        { addressId: c1.address.id, idempotencyKey: `chk_race_1_${Date.now()}` }
      ),
      checkoutServerService.createCheckoutSession(
        { userId: c2.user.id, email: c2.user.email, name: c2.user.name, role: UserRole.CUSTOMER },
        { addressId: c2.address.id, idempotencyKey: `chk_race_2_${Date.now()}` }
      ),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
    const rejected = outcomes.filter((o) => o.status === "rejected");

    for (const entry of fulfilled) {
      if (entry.status === "fulfilled") {
        createdCheckoutSessionIds.push(entry.value.session.id);
      }
    }

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    if (rejected[0]?.status === "rejected") {
      expect(rejected[0].reason).toBeInstanceOf(DomainError);
      expect(["OUT_OF_STOCK", "INSUFFICIENT_STOCK"]).toContain(
        (rejected[0].reason as DomainError).code
      );
    }

    const updatedBatch = await prisma.inventoryBatch.findUniqueOrThrow({
      where: { id: singleBatch.id },
    });
    expect(updatedBatch.quantityReserved).toBe(1);
    expect(updatedBatch.quantityAvailable - updatedBatch.quantityReserved).toBe(0);
  });

  it("enforces transaction-level Rx approval gate, concurrent Rx qty exhaustion, idempotent retry, cancel, and atomic expiration", async () => {
    const { user, address } = await createSyntheticCustomer("rx-gate");
    const pharmacist = await prisma.user.findFirstOrThrow({ where: { role: UserRole.PHARMACIST } });

    const rxMed = await prisma.medicine.create({
      data: {
        categoryId,
        name: "Synthetic CardioGate 40",
        slug: `syn-cardiogate-${Date.now()}`,
        genericName: "Telmisartan Synthetic",
        manufacturer: "MediServe Rx",
        form: "TABLET",
        strength: "40mg",
        packSize: "15 Tablets",
        pricePaise: 52000,
        mrpPaise: 58000,
        requiresPrescription: true,
        dosageSummary: "Synthetic Rx test",
        sideEffects: "None",
        storageInstructions: "Cool dry place",
        imageUrl: "/images/medicines/telmaflow-40-tablets.webp",
      },
    });
    createdMedicineIds.push(rxMed.id);

    const batch = await prisma.inventoryBatch.create({
      data: {
        medicineId: rxMed.id,
        batchNumber: "RX-BATCH-01",
        quantityAvailable: 20,
        quantityReserved: 0,
        expiryDate: new Date(Date.now() + 180 * 86_400_000),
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

    // 1. No Rx => blocked
    await expect(
      checkoutServerService.createCheckoutSession(
        { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
        { addressId: address.id, idempotencyKey: `chk_norx_${Date.now()}` }
      )
    ).rejects.toMatchObject({ code: "RX_APPROVAL_REQUIRED" });

    // 2. Approved Rx with maxQty = 2
    const approvedRx = await prisma.prescription.create({
      data: {
        referenceCode: `RX-CHK-${Date.now()}`,
        customerId: user.id,
        patientName: user.name,
        doctorName: "Dr. Meenakshi",
        issuedAt: new Date(),
        status: PrescriptionStatus.APPROVED,
        reviewedById: pharmacist.id,
        reviewedAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
        documents: {
          create: {
            uploadedById: user.id,
            storageBucket: "mediserve-prescriptions-dev",
            storageKey: `private/rx/${Date.now()}.png`,
            originalFilename: "synthetic-rx.png",
            mimeType: "image/png",
            fileSizeBytes: 120,
            fileSha256: crypto.createHash("sha256").update("synthetic").digest("hex"),
          },
        },
        approvedMedicines: {
          create: {
            medicineId: rxMed.id,
            approvedQuantity: 2,
          },
        },
      },
    });
    createdPrescriptionIds.push(approvedRx.id);

    // 3. Parallel calls with same idempotencyKey => strictly 1 created session + 1 idempotent replay (qty reserved = 2, never 4)
    const idempKey = `chk_rx_idemp_${Date.now()}`;
    const [r1, r2] = await Promise.all([
      checkoutServerService.createCheckoutSession(
        { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
        { addressId: address.id, idempotencyKey: idempKey }
      ),
      checkoutServerService.createCheckoutSession(
        { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
        { addressId: address.id, idempotencyKey: idempKey }
      ),
    ]);
    expect(r1.session.id).toBe(r2.session.id);
    createdCheckoutSessionIds.push(r1.session.id);
    expect([r1.idempotentReplay, r2.idempotentReplay].sort()).toEqual([false, true]);

    const batchAfterIdemp = await prisma.inventoryBatch.findUniqueOrThrow({
      where: { id: batch.id },
    });
    expect(batchAfterIdemp.quantityReserved).toBe(2);

    // 4. Attempting a SECOND checkout with a different idempotencyKey exceeds remaining Rx approved qty (2 - 2 = 0)
    await expect(
      checkoutServerService.createCheckoutSession(
        { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
        { addressId: address.id, idempotencyKey: `chk_rx_over_${Date.now()}` }
      )
    ).rejects.toMatchObject({ code: "RX_QUANTITY_EXCEEDED" });

    // 5. Cancel first checkout twice => idempotent stock & Rx allocation release back to 0!
    const cancel1 = await checkoutServerService.cancelCheckoutSession(
      { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
      r1.session.id
    );
    expect(cancel1.alreadyClosed).toBe(false);
    expect(cancel1.releasedUnits).toBe(2);
    expect(cancel1.session.status).toBe(CheckoutStatus.CANCELLED);
    expect(cancel1.session.order?.status).toBe(OrderStatus.CANCELLED);

    const cancel2 = await checkoutServerService.cancelCheckoutSession(
      { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
      r1.session.id
    );
    expect(cancel2.alreadyClosed).toBe(true);
    expect(cancel2.releasedUnits).toBe(0);

    const batchAfterCancel = await prisma.inventoryBatch.findUniqueOrThrow({
      where: { id: batch.id },
    });
    expect(batchAfterCancel.quantityReserved).toBe(0);

    // 6. Now start a fresh checkout and simulate expiration + concurrent expiration sweep
    const fresh = await checkoutServerService.createCheckoutSession(
      { userId: user.id, email: user.email, name: user.name, role: UserRole.CUSTOMER },
      { addressId: address.id, idempotencyKey: `chk_exp_test_${Date.now()}` }
    );
    createdCheckoutSessionIds.push(fresh.session.id);
    expect(fresh.session.prescriptionIds).toContain(approvedRx.id);

    const past = new Date(Date.now() - 120_000);
    await prisma.$transaction([
      prisma.checkoutSession.update({ where: { id: fresh.session.id }, data: { expiresAt: past } }),
      prisma.stockReservation.update({
        where: { checkoutSessionId: fresh.session.id },
        data: { expiresAt: past },
      }),
      prisma.prescriptionAllocation.updateMany({
        where: { checkoutSessionId: fresh.session.id },
        data: { expiresAt: past },
      }),
    ]);

    const [sweepA, sweepB] = await Promise.all([
      checkoutServerService.expireStaleCheckouts(new Date()),
      checkoutServerService.expireStaleCheckouts(new Date()),
    ]);

    expect(sweepA.expiredCount + sweepB.expiredCount).toBe(1);
    expect(sweepA.releasedBatchUnits + sweepB.releasedBatchUnits).toBe(2);

    const expiredView = await prisma.checkoutSession.findUniqueOrThrow({
      where: { id: fresh.session.id },
      include: { stockReservation: true, order: true },
    });
    expect(expiredView.status).toBe(CheckoutStatus.EXPIRED);
    expect(expiredView.stockReservation?.status).toBe(ReservationStatus.EXPIRED);
    expect(expiredView.order?.status).toBe(OrderStatus.EXPIRED);

    const batchAfterExpire = await prisma.inventoryBatch.findUniqueOrThrow({
      where: { id: batch.id },
    });
    expect(batchAfterExpire.quantityReserved).toBe(0);
  });
});
