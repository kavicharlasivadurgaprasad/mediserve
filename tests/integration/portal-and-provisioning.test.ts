// @vitest-environment node
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { resetRateLimitStore } from "@/lib/rate-limit";
import {
  DuplicateProvisionEmailError,
  provisionStaffMemberCreateOnly,
} from "../../scripts/lib/provision-user";
import { ADMIN_PROVISION_CONFIG } from "../../scripts/provision-admin";
import { PHARMACIST_PROVISION_CONFIG } from "../../scripts/provision-pharmacist";
import { DELIVERY_PROVISION_CONFIG } from "../../scripts/provision-delivery-partner";

const mockSession = vi.fn();

vi.mock("next-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-auth")>();
  return {
    ...actual,
    default: vi.fn(() => ({
      handlers: { GET: vi.fn(), POST: vi.fn() },
      auth: () => mockSession(),
      signIn: vi.fn(),
      signOut: vi.fn(),
    })),
  };
});

import {
  authenticateWithWorkspace,
  SuspendedAccountError,
  WorkspaceMismatchError,
} from "@/lib/auth";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as authMeGet } from "@/app/api/auth/me/route";
import { POST as adminStaffPost } from "@/app/api/admin/staff/route";
import { POST as profilePasswordPost } from "@/app/api/profile/password/route";

describe("Portal workspace enforcement, create-only CLI provisioning, and forced initial password setup", () => {
  const suffix = crypto.randomBytes(4).toString("hex");

  let adminId = "";
  let pharmacistId = "";
  let customerId = "";
  let partnerId = "";
  let inactiveCustomerId = "";

  const adminEmail = `portal.adm.${suffix}@mediserve.test`;
  const pharmEmail = `portal.pharm.${suffix}@mediserve.test`;
  const customerEmail = `portal.cust.${suffix}@mediserve.test`;
  const partnerEmail = `portal.deliv.${suffix}@mediserve.test`;
  const inactiveEmail = `portal.suspended.${suffix}@mediserve.test`;
  const commonPass = "PortalStrong#2026";

  function setSession(userId: string, role: UserRole) {
    mockSession.mockResolvedValue({ user: { id: userId, role } });
  }

  beforeAll(async () => {
    resetRateLimitStore();
    const hash = await bcrypt.hash(commonPass, 10);

    const [admin, pharm, cust, partner, inactive] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Portal Admin",
          email: adminEmail,
          passwordHash: hash,
          role: UserRole.ADMIN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "Portal Pharmacist",
          email: pharmEmail,
          passwordHash: hash,
          role: UserRole.PHARMACIST,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "Portal Customer",
          email: customerEmail,
          passwordHash: hash,
          role: UserRole.CUSTOMER,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "Portal Courier",
          email: partnerEmail,
          passwordHash: hash,
          role: UserRole.DELIVERY_PARTNER,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "Suspended User",
          email: inactiveEmail,
          passwordHash: hash,
          role: UserRole.CUSTOMER,
          isActive: false,
        },
      }),
    ]);

    adminId = admin.id;
    pharmacistId = pharm.id;
    customerId = cust.id;
    partnerId = partner.id;
    inactiveCustomerId = inactive.id;
  });

  beforeEach(() => {
    resetRateLimitStore();
  });

  it("enforces workspace-to-role matching, rejects suspended users, and avoids leaking role via wrong password", async () => {
    // 1. Valid workspace matches
    const custOk = await authenticateWithWorkspace({
      email: customerEmail,
      password: commonPass,
      workspace: "patient",
    });
    expect(custOk?.role).toBe(UserRole.CUSTOMER);

    const adminOk = await authenticateWithWorkspace({
      email: adminEmail,
      password: commonPass,
      workspace: "admin",
    });
    expect(adminOk?.role).toBe(UserRole.ADMIN);

    const pharmOk = await authenticateWithWorkspace({
      email: pharmEmail,
      password: commonPass,
      workspace: "pharmacist",
    });
    expect(pharmOk?.role).toBe(UserRole.PHARMACIST);

    const delivOk = await authenticateWithWorkspace({
      email: partnerEmail,
      password: commonPass,
      workspace: "delivery",
    });
    expect(delivOk?.role).toBe(UserRole.DELIVERY_PARTNER);

    // 2. Wrong password on mismatched workspace still returns generic null (never leaks role)
    const wrongPassMismatch = await authenticateWithWorkspace({
      email: customerEmail,
      password: "WrongPassword#999",
      workspace: "admin",
    });
    expect(wrongPassMismatch).toBeNull();

    // 3. Valid password on wrong workspace throws WorkspaceMismatchError & records AuditLog
    await expect(
      authenticateWithWorkspace({
        email: customerEmail,
        password: commonPass,
        workspace: "pharmacist",
      })
    ).rejects.toBeInstanceOf(WorkspaceMismatchError);

    await expect(
      authenticateWithWorkspace({
        email: pharmEmail,
        password: commonPass,
        workspace: "admin",
      })
    ).rejects.toBeInstanceOf(WorkspaceMismatchError);

    await expect(
      authenticateWithWorkspace({
        email: adminEmail,
        password: commonPass,
        workspace: "patient",
      })
    ).rejects.toBeInstanceOf(WorkspaceMismatchError);

    const mismatchLog = await prisma.auditLog.findFirst({
      where: {
        actorId: customerId,
        action: "LOGIN_WORKSPACE_DENIED",
      },
      orderBy: { createdAt: "desc" },
    });
    expect(mismatchLog).toBeTruthy();

    // 4. Suspended account throws SuspendedAccountError
    await expect(
      authenticateWithWorkspace({
        email: inactiveEmail,
        password: commonPass,
        workspace: "patient",
      })
    ).rejects.toBeInstanceOf(SuspendedAccountError);
  });

  it("keeps CLI provisioning scripts create-only and preserves existing customer/staff accounts untouched", async () => {
    const freshAdminEmail = `cli.adm.${suffix}@mediserve.test`;
    const freshPharmEmail = `cli.pharm.${suffix}@mediserve.test`;
    const freshDelivEmail = `cli.deliv.${suffix}@mediserve.test`;

    const createdAdmin = await provisionStaffMemberCreateOnly(prisma, ADMIN_PROVISION_CONFIG, {
      email: freshAdminEmail,
      name: "CLI Bootstrap Admin",
      password: "AdminCliPass#2026!",
    });
    expect(createdAdmin.role).toBe(UserRole.ADMIN);

    const createdPharm = await provisionStaffMemberCreateOnly(prisma, PHARMACIST_PROVISION_CONFIG, {
      email: freshPharmEmail,
      name: "CLI Pharmacist",
      password: "PharmCliPass#2026!",
    });
    expect(createdPharm.role).toBe(UserRole.PHARMACIST);

    const createdDeliv = await provisionStaffMemberCreateOnly(prisma, DELIVERY_PROVISION_CONFIG, {
      email: freshDelivEmail,
      name: "CLI Courier",
      password: "DelivCliPass#2026!",
    });
    expect(createdDeliv.role).toBe(UserRole.DELIVERY_PARTNER);

    // Attempting to overwrite an existing CUSTOMER into ADMIN or PHARMACIST MUST fail!
    const customerBefore = await prisma.user.findUniqueOrThrow({ where: { id: customerId } });

    await expect(
      provisionStaffMemberCreateOnly(prisma, ADMIN_PROVISION_CONFIG, {
        email: customerEmail,
        name: "Attempted Promotion",
        password: "NewHijackPass#2026!",
      })
    ).rejects.toBeInstanceOf(DuplicateProvisionEmailError);

    await expect(
      provisionStaffMemberCreateOnly(prisma, PHARMACIST_PROVISION_CONFIG, {
        email: customerEmail,
        name: "Attempted Promotion",
        password: "NewHijackPass#2026!",
      })
    ).rejects.toBeInstanceOf(DuplicateProvisionEmailError);

    await expect(
      provisionStaffMemberCreateOnly(prisma, DELIVERY_PROVISION_CONFIG, {
        email: freshAdminEmail,
        name: "Attempted Downgrade",
        password: "NewHijackPass#2026!",
      })
    ).rejects.toBeInstanceOf(DuplicateProvisionEmailError);

    const customerAfter = await prisma.user.findUniqueOrThrow({ where: { id: customerId } });
    expect(customerAfter.role).toBe(UserRole.CUSTOMER);
    expect(customerAfter.passwordHash).toBe(customerBefore.passwordHash);
    expect(customerAfter.name).toBe(customerBefore.name);

    const rejectedLog = await prisma.auditLog.findFirst({
      where: {
        entityId: customerId,
        action: "STAFF_PROVISION_REJECTED_EXISTING_EMAIL_CLI",
      },
    });
    expect(rejectedLog).toBeTruthy();
  }, 45_000);

  it("enforces CUSTOMER-only public signup, admin staff onboarding with forced password change, and /api/profile/password completion", async () => {
    // 1. Public registration ignores client-sent ADMIN role
    const regEmail = `public.reg.${suffix}@mediserve.test`;
    const regRes = await registerPost(
      new Request("http://127.0.0.1:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Public Patient",
          email: regEmail,
          password: "PatientPass#2026",
          role: "ADMIN",
        }),
      })
    );
    expect(regRes.status).toBe(201);
    const regUser = await prisma.user.findUniqueOrThrow({ where: { email: regEmail } });
    expect(regUser.role).toBe(UserRole.CUSTOMER);

    // 2. Non-admin cannot access staff provisioning
    setSession(customerId, UserRole.CUSTOMER);
    const nonAdminStaffRes = await adminStaffPost(
      new Request("http://127.0.0.1:3000/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Unauthorized Staff",
          email: `unauth.${suffix}@mediserve.test`,
          role: "PHARMACIST",
          password: "TempStaffPass#2026",
        }),
      })
    );
    expect(nonAdminStaffRes.status).toBe(403);

    // 3. Admin creates staff with mustChangePassword: true
    setSession(adminId, UserRole.ADMIN);
    const staffEmail = `onboard.pharm.${suffix}@mediserve.test`;
    const tempPass = "TempInit#2026";
    const newStaffPass = "PrivateOps#9021";

    const createRes = await adminStaffPost(
      new Request("http://127.0.0.1:3000/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Onboarded Pharmacist",
          email: staffEmail,
          role: "PHARMACIST",
          password: tempPass,
          isActive: true,
          mustChangePassword: true,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createJson = (await createRes.json()) as {
      member: { id: string; mustChangePassword: boolean; passwordHash?: string };
    };
    expect(createJson.member.mustChangePassword).toBe(true);
    expect(createJson.member.passwordHash).toBeUndefined();

    // Duplicate email rejected with 409
    const dupRes = await adminStaffPost(
      new Request("http://127.0.0.1:3000/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Duplicate",
          email: staffEmail,
          role: "DELIVERY_PARTNER",
          password: tempPass,
        }),
      })
    );
    expect(dupRes.status).toBe(409);

    // 4. First login reports /change-password via /api/auth/me
    setSession(createJson.member.id, UserRole.PHARMACIST);
    const meBefore = await authMeGet();
    const meBeforeJson = (await meBefore.json()) as {
      user: { mustChangePassword: boolean; defaultRedirect: string };
    };
    expect(meBeforeJson.user.mustChangePassword).toBe(true);
    expect(meBeforeJson.user.defaultRedirect).toBe("/change-password");

    // Wrong current password rejected
    const badChangeRes = await profilePasswordPost(
      new Request("http://127.0.0.1:3000/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: "WrongTemp#2026",
          newPassword: newStaffPass,
          confirmNewPassword: newStaffPass,
        }),
      })
    );
    expect(badChangeRes.status).toBe(400);

    // Reusing initial password rejected
    const sameChangeRes = await profilePasswordPost(
      new Request("http://127.0.0.1:3000/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: tempPass,
          newPassword: tempPass,
          confirmNewPassword: tempPass,
        }),
      })
    );
    expect(sameChangeRes.status).toBe(400);

    // Valid password update clears mustChangePassword & redirects to /pharmacist
    const goodChangeRes = await profilePasswordPost(
      new Request("http://127.0.0.1:3000/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: tempPass,
          newPassword: newStaffPass,
          confirmNewPassword: newStaffPass,
        }),
      })
    );
    expect(goodChangeRes.status).toBe(200);
    const goodJson = (await goodChangeRes.json()) as {
      updated: boolean;
      defaultRedirect: string;
    };
    expect(goodJson.updated).toBe(true);
    expect(goodJson.defaultRedirect).toBe("/pharmacist");

    const meAfter = await authMeGet();
    const meAfterJson = (await meAfter.json()) as {
      user: { mustChangePassword: boolean; defaultRedirect: string };
    };
    expect(meAfterJson.user.mustChangePassword).toBe(false);
    expect(meAfterJson.user.defaultRedirect).toBe("/pharmacist");
  });
});
