// @vitest-environment node
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as adminOverviewGet } from "@/app/api/admin/overview/route";
import { GET as adminPaymentsGet } from "@/app/api/admin/payments/route";
import { POST as adminStaffPost } from "@/app/api/admin/staff/route";
import { POST as cartPost } from "@/app/api/cart/route";
import { GET as checkoutGet } from "@/app/api/checkout/route";
import { GET as deliveryOverviewGet } from "@/app/api/delivery/overview/route";
import { GET as deliveryWalletGet } from "@/app/api/delivery/wallet/route";
import { GET as ordersGet } from "@/app/api/orders/route";
import { GET as pharmacistOverviewGet } from "@/app/api/pharmacist/overview/route";
import { GET as pharmacistPrescriptionsGet } from "@/app/api/pharmacist/prescriptions/route";
import { POST as rxDecisionPost } from "@/app/api/pharmacist/prescriptions/[id]/decision/route";
import { GET as rxFileGet } from "@/app/api/prescriptions/[id]/file/route";
import { prisma } from "@/lib/db";
import { resetRateLimitStore } from "@/lib/rate-limit";

const mockAuth = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

describe("Four-Role Permission Matrix direct API enforcement", () => {
  const users: Record<UserRole, string> = {
    CUSTOMER: "",
    PHARMACIST: "",
    ADMIN: "",
    DELIVERY_PARTNER: "",
  };
  let customerBId = "";
  let customerAPrescriptionId = "";

  function setSession(userId: string, role: UserRole) {
    mockAuth.mockResolvedValue({ user: { id: userId, role } });
  }

  beforeAll(async () => {
    resetRateLimitStore();
    const hash = await bcrypt.hash("MatrixPass#2026", 10);

    const defs: Array<{ role: UserRole; email: string; name: string }> = [
      { role: UserRole.CUSTOMER, email: "mtx.cust.a@mediserve.test", name: "Matrix Cust A" },
      { role: UserRole.PHARMACIST, email: "mtx.pharm@mediserve.test", name: "Matrix Pharm" },
      { role: UserRole.ADMIN, email: "mtx.admin@mediserve.test", name: "Matrix Admin" },
      { role: UserRole.DELIVERY_PARTNER, email: "mtx.dp@mediserve.test", name: "Matrix Partner" },
    ];

    for (const def of defs) {
      const u = await prisma.user.upsert({
        where: { email: def.email },
        update: { name: def.name, role: def.role, isActive: true },
        create: { email: def.email, name: def.name, passwordHash: hash, role: def.role },
      });
      users[def.role] = u.id;
    }

    const custB = await prisma.user.upsert({
      where: { email: "mtx.cust.b@mediserve.test" },
      update: { name: "Matrix Cust B", role: UserRole.CUSTOMER, isActive: true },
      create: {
        email: "mtx.cust.b@mediserve.test",
        name: "Matrix Cust B",
        passwordHash: hash,
        role: UserRole.CUSTOMER,
      },
    });
    customerBId = custB.id;

    const rx = await prisma.prescription.create({
      data: {
        referenceCode: `RX-MTX-${Date.now()}`,
        customerId: users.CUSTOMER,
        patientName: "Matrix Patient",
        doctorName: "Dr. Synthetic",
        issuedAt: new Date(Date.now() - 3_600_000),
        expiresAt: new Date(Date.now() + 86_400_000 * 30),
      },
    });
    customerAPrescriptionId = rx.id;
  });

  beforeEach(() => {
    resetRateLimitStore();
    vi.clearAllMocks();
  });

  it("denies unauthenticated access across all protected operational endpoints (401)", async () => {
    mockAuth.mockResolvedValue(null);
    expect((await checkoutGet()).status).toBe(401);
    expect((await ordersGet(new Request("http://127.0.0.1/api/orders"))).status).toBe(401);
    expect((await pharmacistOverviewGet()).status).toBe(401);
    expect(
      (await adminOverviewGet(new Request("http://127.0.0.1/api/admin/overview"))).status
    ).toBe(401);
    expect((await deliveryOverviewGet()).status).toBe(401);
  });

  it("enforces strict role separation across Customer, Pharmacist, Admin, and Delivery Partner endpoints", async () => {
    // Customer denied Pharmacist, Admin, Delivery APIs
    setSession(users.CUSTOMER, UserRole.CUSTOMER);
    expect((await pharmacistOverviewGet()).status).toBe(403);
    expect(
      (
        await pharmacistPrescriptionsGet(
          new Request("http://127.0.0.1/api/pharmacist/prescriptions")
        )
      ).status
    ).toBe(403);
    expect(
      (await adminOverviewGet(new Request("http://127.0.0.1/api/admin/overview"))).status
    ).toBe(403);
    expect((await adminPaymentsGet()).status).toBe(403);
    expect((await deliveryOverviewGet()).status).toBe(403);
    expect((await deliveryWalletGet()).status).toBe(403);

    // Pharmacist denied Customer checkout/orders, Admin, Delivery APIs
    setSession(users.PHARMACIST, UserRole.PHARMACIST);
    expect((await checkoutGet()).status).toBe(403);
    expect((await ordersGet(new Request("http://127.0.0.1/api/orders"))).status).toBe(403);
    expect(
      (await adminOverviewGet(new Request("http://127.0.0.1/api/admin/overview"))).status
    ).toBe(403);
    expect((await deliveryOverviewGet()).status).toBe(403);

    // Admin denied Clinical Rx review/file & Customer checkout/orders & Delivery workspace APIs
    setSession(users.ADMIN, UserRole.ADMIN);
    expect((await checkoutGet()).status).toBe(403);
    expect((await ordersGet(new Request("http://127.0.0.1/api/orders"))).status).toBe(403);
    expect((await pharmacistOverviewGet()).status).toBe(403);
    expect((await deliveryOverviewGet()).status).toBe(403);
    expect(
      (
        await rxFileGet(
          new Request(`http://127.0.0.1/api/prescriptions/${customerAPrescriptionId}/file`),
          { params: Promise.resolve({ id: customerAPrescriptionId }) }
        )
      ).status
    ).toBe(403);
    expect(
      (
        await rxDecisionPost(
          new Request(
            `http://127.0.0.1/api/pharmacist/prescriptions/${customerAPrescriptionId}/decision`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "START_REVIEW", expectedVersion: 1 }),
            }
          ),
          { params: Promise.resolve({ id: customerAPrescriptionId }) }
        )
      ).status
    ).toBe(403);

    // Delivery Partner denied Customer checkout/orders, Pharmacist, Admin, and private Rx files
    setSession(users.DELIVERY_PARTNER, UserRole.DELIVERY_PARTNER);
    expect((await checkoutGet()).status).toBe(403);
    expect((await ordersGet(new Request("http://127.0.0.1/api/orders"))).status).toBe(403);
    expect((await pharmacistOverviewGet()).status).toBe(403);
    expect(
      (await adminOverviewGet(new Request("http://127.0.0.1/api/admin/overview"))).status
    ).toBe(403);
    expect(
      (
        await rxFileGet(
          new Request(`http://127.0.0.1/api/prescriptions/${customerAPrescriptionId}/file`),
          { params: Promise.resolve({ id: customerAPrescriptionId }) }
        )
      ).status
    ).toBe(403);

    // Cross-customer IDOR on Customer A's prescription file strictly rejected (403)
    setSession(customerBId, UserRole.CUSTOMER);
    expect(
      (
        await rxFileGet(
          new Request(`http://127.0.0.1/api/prescriptions/${customerAPrescriptionId}/file`),
          { params: Promise.resolve({ id: customerAPrescriptionId }) }
        )
      ).status
    ).toBe(403);
  });

  it("blocks role escalation in public registration, admin staff endpoint, and strict Zod cart inputs", async () => {
    const email = `mtx.escalate.${Date.now()}@mediserve.test`;
    const reg = await registerPost(
      new Request("http://127.0.0.1/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Privilege Escalation Attempt",
          email,
          password: "StrongPassword#2026",
          role: "ADMIN",
        }),
      })
    );
    expect(reg.status).toBe(201);
    const saved = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(saved.role).toBe(UserRole.CUSTOMER);

    // Admin staff endpoint blocks provisioning another ADMIN
    setSession(users.ADMIN, UserRole.ADMIN);
    const badStaff = await adminStaffPost(
      new Request("http://127.0.0.1/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Fake Admin",
          email: `mtx.fakeadm.${Date.now()}@mediserve.test`,
          role: "ADMIN",
          password: "StrongPassword#2026",
        }),
      })
    );
    expect(badStaff.status).toBe(400);

    // Cart strictly rejects client-injected extra fields (e.g., unitPricePaise: 1) via Zod strict()
    setSession(users.CUSTOMER, UserRole.CUSTOMER);
    const tamperedCart = await cartPost(
      new Request("http://127.0.0.1/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          medicineId: "med_nonexistent_id",
          quantity: 1,
          unitPricePaise: 1,
        }),
      })
    );
    expect(tamperedCart.status).toBe(400);
  });
});
