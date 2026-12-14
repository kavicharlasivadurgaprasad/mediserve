import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { PrescriptionStatus, UserRole } from "@prisma/client";

const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

import { GET as readyGet } from "@/app/api/health/ready/route";
import { prisma } from "@/lib/db";
import { getPrescriptionStorage } from "@/lib/storage/s3-storage";
import { cartServerService } from "@/services/cart.server";
import { prescriptionServerService } from "@/services/prescription.server";

const SAMPLE_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Synthetic (MediServeRxTest) >>\nendobj\n%%EOF\n",
  "latin1"
);

const SAMPLE_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

describe("MinIO S3 storage, prescription workflow, RBAC, and cart eligibility", () => {
  const createdUserIds: string[] = [];
  const createdStorageKeys: string[] = [];

  let customerA!: { id: string; email: string; name: string };
  let customerB!: { id: string; email: string; name: string };
  let customerC!: { id: string; email: string; name: string };
  let pharmacist1!: { id: string; email: string; name: string };
  let pharmacist2!: { id: string; email: string; name: string };
  let deliveryPartner!: { id: string; email: string; name: string };
  let otcMedicineId!: string;
  let rxMedicineAId!: string;
  let rxMedicineBId!: string;

  beforeAll(async () => {
    const hash = await bcrypt.hash("RxTestPass#2026", 10);
    const suffix = `${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;

    const [uA, uB, uC, p1, p2, d1, otcMed, rxMedA, rxMedB] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Rx Customer Alpha",
          email: `rx.alpha.${suffix}@mediserve.test`,
          passwordHash: hash,
          role: UserRole.CUSTOMER,
        },
      }),
      prisma.user.create({
        data: {
          name: "Rx Customer Beta",
          email: `rx.beta.${suffix}@mediserve.test`,
          passwordHash: hash,
          role: UserRole.CUSTOMER,
        },
      }),
      prisma.user.create({
        data: {
          name: "Rx Customer Gamma",
          email: `rx.gamma.${suffix}@mediserve.test`,
          passwordHash: hash,
          role: UserRole.CUSTOMER,
        },
      }),
      prisma.user.create({
        data: {
          name: "Pharmacist One",
          email: `rx.pharm1.${suffix}@mediserve.test`,
          passwordHash: hash,
          role: UserRole.PHARMACIST,
        },
      }),
      prisma.user.create({
        data: {
          name: "Pharmacist Two",
          email: `rx.pharm2.${suffix}@mediserve.test`,
          passwordHash: hash,
          role: UserRole.PHARMACIST,
        },
      }),
      prisma.user.create({
        data: {
          name: "Delivery Staff",
          email: `rx.delivery.${suffix}@mediserve.test`,
          passwordHash: hash,
          role: UserRole.DELIVERY_PARTNER,
        },
      }),
      prisma.medicine.findUniqueOrThrow({ where: { slug: "calciwell-d3-60k-softgels" } }),
      prisma.medicine.findUniqueOrThrow({ where: { slug: "telmaflow-40-tablets" } }),
      prisma.medicine.findUniqueOrThrow({ where: { slug: "lipiclear-atorvastatin-20" } }),
    ]);

    customerA = uA;
    customerB = uB;
    customerC = uC;
    pharmacist1 = p1;
    pharmacist2 = p2;
    deliveryPartner = d1;
    createdUserIds.push(uA.id, uB.id, uC.id, p1.id, p2.id, d1.id);

    otcMedicineId = otcMed.id;
    rxMedicineAId = rxMedA.id;
    rxMedicineBId = rxMedB.id;
  });

  afterAll(async () => {
    const storage = getPrescriptionStorage();
    for (const key of createdStorageKeys) {
      try {
        await storage.deletePrivateObject(key);
      } catch {
        // Ignore missing test objects
      }
    }

    if (createdUserIds.length > 0) {
      await prisma.cart.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.prescription.deleteMany({
        where: { customerId: { in: createdUserIds } },
      });
      // Deactivate test accounts instead of deleting because AuditLog FK triggers append-only protection on UPDATE SET NULL
      await prisma.user.updateMany({
        where: { id: { in: createdUserIds } },
        data: { isActive: false },
      });
    }
    await prisma.$disconnect();
  });

  it("stores valid private prescriptions in MinIO, blocks anonymous access, and enforces ownership & staff RBAC", async () => {
    const actorA = {
      userId: customerA.id,
      name: customerA.name,
      email: customerA.email,
      role: UserRole.CUSTOMER,
    };
    const actorB = {
      userId: customerB.id,
      name: customerB.name,
      email: customerB.email,
      role: UserRole.CUSTOMER,
    };
    const actorPharm1 = {
      userId: pharmacist1.id,
      name: pharmacist1.name,
      email: pharmacist1.email,
      role: UserRole.PHARMACIST,
    };
    const actorDelivery = {
      userId: deliveryPartner.id,
      name: deliveryPartner.name,
      email: deliveryPartner.email,
      role: UserRole.DELIVERY_PARTNER,
    };

    const rx = await prescriptionServerService.createPrescriptionUpload({
      actor: actorA,
      meta: {
        patientName: customerA.name,
        doctorName: "Dr. Kavita Menon",
        issuedAt: new Date().toISOString().slice(0, 10),
        customerNotes: "Monthly refill synthetic check",
      },
      fileBuffer: SAMPLE_PDF,
      claimedMimeType: "application/pdf",
      originalFilename: "../../evil/path/my_real_name.pdf",
      requestContext: { ipAddress: "127.0.0.1", userAgent: "vitest" },
    });

    const dbDoc = await prisma.prescriptionDocument.findFirstOrThrow({
      where: { prescriptionId: rx.id },
    });
    createdStorageKeys.push(dbDoc.storageKey);

    // Randomized server object key (never original filename)
    expect(dbDoc.storageKey).toMatch(
      new RegExp(`^prescriptions/${customerA.id}/${rx.id}/[0-9a-f-]{36}\\.pdf$`)
    );
    expect(dbDoc.storageKey).not.toContain("my_real_name");
    expect(dbDoc.originalFilename).toBe("my_real_name.pdf");

    // Verify actual bytes exist in MinIO private storage
    const storage = getPrescriptionStorage();
    const head = await storage.headPrivateObject(dbDoc.storageKey);
    expect(head).not.toBeNull();
    expect(head?.contentLength).toBe(SAMPLE_PDF.length);

    // Anonymous direct HTTP access to MinIO bucket URL must be strictly rejected (403)
    const directRes = await fetch(
      `${process.env.S3_ENDPOINT ?? "http://127.0.0.1:9000"}/${storage.bucket}/${dbDoc.storageKey}`
    );
    expect([401, 403]).toContain(directRes.status);

    // Spoofed MIME upload rejected
    await expect(
      prescriptionServerService.createPrescriptionUpload({
        actor: actorA,
        meta: {
          patientName: customerA.name,
          doctorName: "Dr. Kavita Menon",
          issuedAt: new Date().toISOString().slice(0, 10),
        },
        fileBuffer: SAMPLE_PNG,
        claimedMimeType: "application/pdf",
        originalFilename: "spoof.pdf",
      })
    ).rejects.toThrow(/does not match/);

    // Customer A (owner) can stream document
    const ownerStream = await prescriptionServerService.streamAuthorizedPrescriptionDocument({
      actor: actorA,
      prescriptionId: rx.id,
      requestContext: { ipAddress: "127.0.0.1" },
    });
    expect(Buffer.from(ownerStream.bytes).equals(SAMPLE_PDF)).toBe(true);

    // Customer B (unrelated customer) cannot view or stream Customer A's prescription
    await expect(
      prescriptionServerService.streamAuthorizedPrescriptionDocument({
        actor: actorB,
        prescriptionId: rx.id,
        requestContext: { ipAddress: "127.0.0.1" },
      })
    ).rejects.toThrow(/not authorized/i);

    // Unauthorized staff role (DELIVERY_PARTNER) cannot view document or approve
    await expect(
      prescriptionServerService.streamAuthorizedPrescriptionDocument({
        actor: actorDelivery,
        prescriptionId: rx.id,
        requestContext: { ipAddress: "127.0.0.1" },
      })
    ).rejects.toThrow(/not authorized/i);
    await expect(
      prescriptionServerService.applyPharmacistDecision({
        actor: actorDelivery,
        prescriptionId: rx.id,
        input: { action: "START_REVIEW", expiresInDays: 30 },
      })
    ).rejects.toThrow(/Only licensed pharmacist/i);

    // Authorized pharmacist can stream document
    const pharmStream = await prescriptionServerService.streamAuthorizedPrescriptionDocument({
      actor: actorPharm1,
      prescriptionId: rx.id,
      requestContext: { ipAddress: "127.0.0.1" },
    });
    expect(pharmStream.mimeType).toBe("application/pdf");

    // Verify audit logs recorded upload, viewed, and denied access events without exposing file bytes
    const logs = await prisma.auditLog.findMany({
      where: {
        entityId: { in: [rx.id, dbDoc.id] },
      },
      orderBy: { createdAt: "asc" },
    });
    const actions = logs.map((l) => l.action);
    expect(actions).toContain("PRESCRIPTION_UPLOADED");
    expect(actions).toContain("PRESCRIPTION_DOCUMENT_VIEWED");
    expect(actions).toContain("PRESCRIPTION_ACCESS_DENIED");
    expect(actions).toContain("PRESCRIPTION_REVIEW_FORBIDDEN");
  });

  it("enforces manual pharmacist workflow, resubmission, invalid transitions, and cart Rx eligibility gates", async () => {
    const actorC = {
      userId: customerC.id,
      name: customerC.name,
      email: customerC.email,
      role: UserRole.CUSTOMER,
    };
    const actorPharm1 = {
      userId: pharmacist1.id,
      name: pharmacist1.name,
      email: pharmacist1.email,
      role: UserRole.PHARMACIST,
    };
    const actorPharm2 = {
      userId: pharmacist2.id,
      name: pharmacist2.name,
      email: pharmacist2.email,
      role: UserRole.PHARMACIST,
    };

    // 1. OTC-only cart is immediately eligible without prescription
    let cart = await cartServerService.addItem(customerC.id, otcMedicineId, 1);
    let eligibility = await prescriptionServerService.evaluateCartPrescriptionEligibility(
      customerC.id,
      cart
    );
    expect(eligibility.eligibleForCheckout).toBe(true);
    expect(eligibility.blockingReasonCode).toBe("OTC_ONLY_ELIGIBLE");

    // 2. Customer uploads Rx #1; pending prescription does NOT authorize Rx cart
    const rx1 = await prescriptionServerService.createPrescriptionUpload({
      actor: actorC,
      meta: {
        patientName: customerC.name,
        doctorName: "Dr. Arvind Kulkarni",
        issuedAt: new Date().toISOString().slice(0, 10),
      },
      fileBuffer: SAMPLE_PNG,
      claimedMimeType: "image/png",
      originalFilename: "rx-v1.png",
    });
    const doc1 = await prisma.prescriptionDocument.findFirstOrThrow({
      where: { prescriptionId: rx1.id },
    });
    createdStorageKeys.push(doc1.storageKey);

    cart = await cartServerService.addItem(customerC.id, rxMedicineAId, 2);
    eligibility = await prescriptionServerService.evaluateCartPrescriptionEligibility(
      customerC.id,
      cart
    );
    expect(eligibility.eligibleForCheckout).toBe(false);
    expect(eligibility.blockingReasonCode).toBe("PENDING_REVIEW");

    // 3. Invalid direct PENDING_REVIEW -> APPROVED rejected
    await expect(
      prescriptionServerService.applyPharmacistDecision({
        actor: actorPharm1,
        prescriptionId: rx1.id,
        input: {
          action: "APPROVE",
          expiresInDays: 30,
          approvedItems: [{ medicineId: rxMedicineAId, approvedQuantity: 2 }],
        },
      })
    ).rejects.toThrow(/not permitted/i);

    // 4. Pharmacist 1 starts review; Pharmacist 2 blocked by concurrency lock
    const started = await prescriptionServerService.applyPharmacistDecision({
      actor: actorPharm1,
      prescriptionId: rx1.id,
      input: { action: "START_REVIEW", expiresInDays: 30 },
    });
    expect(started.status).toBe(PrescriptionStatus.UNDER_REVIEW);

    await expect(
      prescriptionServerService.applyPharmacistDecision({
        actor: actorPharm2,
        prescriptionId: rx1.id,
        input: {
          action: "REJECT",
          feedback: "Concurrent attempt",
          expiresInDays: 30,
        },
      })
    ).rejects.toThrow(/Another pharmacist is actively reviewing/i);

    // 5. Pharmacist 1 requests resubmission -> customer uploads v2 -> Pharmacist approves TelmaFlow max 2
    const resubReq = await prescriptionServerService.applyPharmacistDecision({
      actor: actorPharm1,
      prescriptionId: rx1.id,
      input: {
        action: "REQUEST_RESUBMISSION",
        feedback: "Dosage strength section cropped; please upload clear scan.",
        expiresInDays: 30,
      },
    });
    expect(resubReq.status).toBe(PrescriptionStatus.RESUBMISSION_REQUIRED);

    const resubmitted = await prescriptionServerService.resubmitPrescriptionDocument({
      actor: actorC,
      prescriptionId: rx1.id,
      fileBuffer: SAMPLE_PDF,
      claimedMimeType: "application/pdf",
      originalFilename: "rx-v2-clear.pdf",
    });
    const doc2 = await prisma.prescriptionDocument.findFirstOrThrow({
      where: { prescriptionId: rx1.id, version: 2 },
    });
    createdStorageKeys.push(doc2.storageKey);
    expect(resubmitted.status).toBe(PrescriptionStatus.PENDING_REVIEW);
    expect(resubmitted.documents).toHaveLength(2);

    await prescriptionServerService.applyPharmacistDecision({
      actor: actorPharm1,
      prescriptionId: rx1.id,
      input: { action: "START_REVIEW", expectedVersion: resubmitted.version, expiresInDays: 30 },
    });

    const approved = await prescriptionServerService.applyPharmacistDecision({
      actor: actorPharm1,
      prescriptionId: rx1.id,
      input: {
        action: "APPROVE",
        feedback: "Verified 2 strips of TelmaFlow 40.",
        expiresInDays: 30,
        approvedItems: [{ medicineId: rxMedicineAId, approvedQuantity: 2 }],
      },
    });
    expect(approved.status).toBe(PrescriptionStatus.APPROVED);
    expect(approved.approvedMedicines[0]?.approvedQuantity).toBe(2);

    // 6. Cart qty = 2 for TelmaFlow 40 -> ELIGIBLE
    eligibility = await prescriptionServerService.evaluateCartPrescriptionEligibility(
      customerC.id,
      cart
    );
    expect(eligibility.eligibleForCheckout).toBe(true);
    expect(eligibility.blockingReasonCode).toBe("APPROVED_COVERAGE_COMPLETE");

    // 7. Cart qty increased to 3 (> approvedQuantity 2) -> BLOCKED
    cart = await cartServerService.setItemQuantity(customerC.id, rxMedicineAId, 3);
    eligibility = await prescriptionServerService.evaluateCartPrescriptionEligibility(
      customerC.id,
      cart
    );
    expect(eligibility.eligibleForCheckout).toBe(false);
    expect(eligibility.blockingReasonCode).toBe("QUANTITY_EXCEEDS_APPROVED");

    // Restore qty 2, add unrelated Rx medicine (LipiClear) -> BLOCKED
    await cartServerService.setItemQuantity(customerC.id, rxMedicineAId, 2);
    cart = await cartServerService.addItem(customerC.id, rxMedicineBId, 1);
    eligibility = await prescriptionServerService.evaluateCartPrescriptionEligibility(
      customerC.id,
      cart
    );
    expect(eligibility.eligibleForCheckout).toBe(false);
    expect(eligibility.blockingReasonCode).toBe("MEDICINE_NOT_COVERED");

    // Remove unrelated Rx medicine, simulate expired approval -> BLOCKED
    cart = await cartServerService.removeItem(customerC.id, rxMedicineBId);
    await prisma.prescription.update({
      where: { id: rx1.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    eligibility = await prescriptionServerService.evaluateCartPrescriptionEligibility(
      customerC.id,
      cart
    );
    expect(eligibility.eligibleForCheckout).toBe(false);
    expect(eligibility.blockingReasonCode).toBe("EXPIRED_ONLY");

    // Verify rejected Rx #2 transition is terminal
    const rx2 = await prescriptionServerService.createPrescriptionUpload({
      actor: actorC,
      meta: {
        patientName: customerC.name,
        doctorName: "Dr. Arvind Kulkarni",
        issuedAt: new Date().toISOString().slice(0, 10),
      },
      fileBuffer: SAMPLE_PNG,
      claimedMimeType: "image/png",
      originalFilename: "rx-reject.png",
    });
    const docReject = await prisma.prescriptionDocument.findFirstOrThrow({
      where: { prescriptionId: rx2.id },
    });
    createdStorageKeys.push(docReject.storageKey);

    await prescriptionServerService.applyPharmacistDecision({
      actor: actorPharm1,
      prescriptionId: rx2.id,
      input: { action: "START_REVIEW", expiresInDays: 30 },
    });
    const rejected = await prescriptionServerService.applyPharmacistDecision({
      actor: actorPharm1,
      prescriptionId: rx2.id,
      input: {
        action: "REJECT",
        feedback: "Missing valid medical council registration detail.",
        expiresInDays: 30,
      },
    });
    expect(rejected.status).toBe(PrescriptionStatus.REJECTED);

    await expect(
      prescriptionServerService.applyPharmacistDecision({
        actor: actorPharm1,
        prescriptionId: rx2.id,
        input: {
          action: "APPROVE",
          expiresInDays: 30,
          approvedItems: [{ medicineId: rxMedicineAId, approvedQuantity: 1 }],
        },
      })
    ).rejects.toThrow(/not permitted/i);

    const readyRes = await readyGet();
    expect(readyRes.status).toBe(200);
    const readyBody = (await readyRes.json()) as {
      status: string;
      checks: { database: string; storage: string };
    };
    expect(readyBody.status).toBe("ready");
    expect(readyBody.checks).toEqual({ database: "ok", storage: "ok" });
  });
});
