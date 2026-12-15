// @vitest-environment node
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseJsonBody, readBoundedJson } from "@/lib/api-response";
import { sanitizeCallbackUrl } from "@/lib/auth-portal";
import { hashDeliveryOtp, verifyDeliveryOtpDigest } from "@/lib/domain/delivery-otp";
import { parseEnv } from "@/lib/env";
import { prisma } from "@/lib/db";
import { checkRateLimit, enforceRateLimit, resetRateLimitStore } from "@/lib/rate-limit";
import { registerRequestSchema } from "@/lib/validators/auth";

const mockAuth = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

import { POST as registerPost } from "@/app/api/auth/register/route";
import { PATCH as adminSettingsPatch } from "@/app/api/admin/settings/route";
import { GET as productAssetGet } from "@/app/api/product-assets/[...key]/route";

describe("Security Hardening Verification (OWASP / AppSec / DevSecOps)", () => {
  const suffix = crypto.randomBytes(4).toString("hex");
  let adminId = "";

  beforeAll(async () => {
    resetRateLimitStore();
    const hash = await bcrypt.hash("SecHardening#2026", 10);
    const admin = await prisma.user.create({
      data: {
        name: "Security Test Admin",
        email: `sec.admin.${suffix}@mediserve.test`,
        passwordHash: hash,
        role: UserRole.ADMIN,
        isActive: true,
      },
    });
    adminId = admin.id;
  });

  beforeEach(() => {
    resetRateLimitStore();
    vi.clearAllMocks();
  });

  it("blocks open-redirect callback URLs including backslash and control-character bypasses", () => {
    expect(sanitizeCallbackUrl("/shop")).toEqual({ url: "/shop", hasExplicitCallback: true });
    expect(sanitizeCallbackUrl("/orders/123?tab=track")).toEqual({
      url: "/orders/123?tab=track",
      hasExplicitCallback: true,
    });

    const unsafeInputs = [
      "https://evil.example/phish",
      "//evil.example/phish",
      "/\\evil.example",
      "/shop\r\nSet-Cookie: evil=1",
      "javascript:alert(1)",
      null,
      "",
    ];

    for (const input of unsafeInputs) {
      expect(sanitizeCallbackUrl(input)).toEqual({ url: "/shop", hasExplicitCallback: false });
    }
  });

  it("enforces bounded request JSON sizes (413 PAYLOAD_TOO_LARGE) and CSRF Origin checks (403)", async () => {
    const oversizedBody = JSON.stringify({
      name: "Patient",
      email: "oversized@mediserve.test",
      password: "Password#2026",
      padding: "x".repeat(24 * 1024),
    });

    const oversizeReg = await registerPost(
      new Request("http://127.0.0.1:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "127.0.0.1:3000",
          Origin: "http://127.0.0.1:3000",
        },
        body: oversizedBody,
      })
    );
    expect(oversizeReg.status).toBe(413);

    // Cross-origin CSRF blocked on public registration
    const csrfReg = await registerPost(
      new Request("http://127.0.0.1:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "127.0.0.1:3000",
          Origin: "https://attacker.example",
        },
        body: JSON.stringify({
          name: "CSRF Test",
          email: "csrf@mediserve.test",
          password: "Password#2026",
        }),
      })
    );
    expect(csrfReg.status).toBe(403);

    // Helper readBoundedJson + parseJsonBody reject oversized Content-Length and raw streams
    await expect(
      readBoundedJson(
        new Request("http://127.0.0.1:3000/api/test", {
          method: "POST",
          headers: { "Content-Length": "999999" },
          body: "{}",
        }),
        1024
      )
    ).rejects.toThrow(/exceeds/i);

    await expect(
      parseJsonBody(
        new Request("http://127.0.0.1:3000/api/test", {
          method: "POST",
          body: JSON.stringify({ junk: "a".repeat(2048) }),
        }),
        registerRequestSchema,
        512
      )
    ).rejects.toThrow(/exceeds/i);
  });

  it("rejects directory/path traversal attempts on /api/product-assets/[...key]", async () => {
    const res = await productAssetGet(new Request("http://127.0.0.1:3000/api/product-assets/x"), {
      params: Promise.resolve({ key: ["..", "..", "etc", "passwd"] }),
    });
    expect(res.status).toBe(404);
  });

  it("enforces sensitive admin endpoint rate limiting (429)", async () => {
    mockAuth.mockResolvedValue({ user: { id: adminId, role: UserRole.ADMIN } });

    for (let i = 0; i < 20; i++) {
      enforceRateLimit(`sec-test:${adminId}`, 20, 60_000);
    }
    expect(() => enforceRateLimit(`sec-test:${adminId}`, 20, 60_000)).toThrow(/Too many requests/i);

    // Trigger rate limit on PATCH /api/admin/settings cleanly (limit = 20 per 15m)
    for (let i = 0; i < 20; i++) {
      checkRateLimit(`admin:settings:${adminId}`, 20, 15 * 60_000);
    }
    const limitedRes = await adminSettingsPatch(
      new Request("http://127.0.0.1:3000/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeDeliveryThresholdPaise: 50000 }),
      })
    );
    expect(limitedRes.status).toBe(429);
  });

  it("requires explicit strong secrets in production mode and refuses OTP dev fallback keys", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        NEXT_PUBLIC_APP_MODE: "full-stack",
        DATABASE_URL: "postgresql://mediserve:pass@db:5432/mediserve",
        AUTH_SECRET: "short-secret-20chars",
      })
    ).toThrow(/at least 32 characters/i);

    const prevAuthSecret = process.env.AUTH_SECRET;
    const prevOtpSecret = process.env.DELIVERY_OTP_SECRET;

    try {
      vi.stubEnv("NODE_ENV", "production");
      process.env.AUTH_SECRET = "a-very-strong-auth-secret-with-32-plus-chars";
      delete process.env.DELIVERY_OTP_SECRET;

      expect(() =>
        hashDeliveryOtp({
          otp: "123456",
          orderId: "ord-1",
          customerId: "cust-1",
          partnerId: "dp-1",
        })
      ).toThrow(/DELIVERY_OTP_SECRET/i);
    } finally {
      vi.unstubAllEnvs();
      if (prevAuthSecret !== undefined) process.env.AUTH_SECRET = prevAuthSecret;
      else delete process.env.AUTH_SECRET;
      if (prevOtpSecret !== undefined) process.env.DELIVERY_OTP_SECRET = prevOtpSecret;
      else delete process.env.DELIVERY_OTP_SECRET;
    }

    // Valid verification checks constant-time mismatch handling
    const digest = hashDeliveryOtp({
      otp: "654321",
      orderId: "ord-sec",
      customerId: "cust-sec",
      partnerId: "dp-sec",
    });
    expect(
      verifyDeliveryOtpDigest({
        otp: "654321",
        orderId: "ord-sec",
        customerId: "cust-sec",
        partnerId: "dp-sec",
        expectedHash: digest,
      })
    ).toBe(true);
    expect(
      verifyDeliveryOtpDigest({
        otp: "000000",
        orderId: "ord-sec",
        customerId: "cust-sec",
        partnerId: "dp-sec",
        expectedHash: digest,
      })
    ).toBe(false);
  });
});
