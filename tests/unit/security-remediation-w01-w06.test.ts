// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { UserRole } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockRequireAuth } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
}));

vi.mock("@/lib/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/rbac")>();
  return {
    ...actual,
    requireAuth: () => mockRequireAuth(),
  };
});

import { POST as prescriptionsPost } from "@/app/api/prescriptions/route";
import { POST as resubmitPost } from "@/app/api/prescriptions/[id]/resubmit/route";
import { resolveAuthTrustHost } from "@/lib/auth.config";
import { buildPgPoolConfig } from "@/lib/db";
import { encryptDeliveryOtpForCustomer, hashDeliveryOtp } from "@/lib/domain/delivery-otp";
import {
  DEFAULT_PRESCRIPTION_MAX_BYTES,
  getPrescriptionMaxBytes,
  parseEnv,
  resetEnvCache,
} from "@/lib/env";
import { getClientIp, parseTrustedClientIp } from "@/lib/rate-limit";
import { proxy } from "@/proxy";
import { assertSameOriginRequest } from "@/lib/rbac";
import {
  resolveCanonicalOrigin,
  resolveSafeRedirectTarget,
  resolveSafeRequestHost,
  resolveSafeRequestOrigin,
} from "@/lib/request-origin";
import {
  AuditServiceError,
  parseAuditOutput,
  runAuditGate,
} from "../../scripts/check-npm-audit.mjs";
import {
  GLOBAL_NPM_TAR_CVES,
  TrivyServiceError,
  evaluateTrivyOpsReport,
  parseTrivyReport,
  runTrivyOpsGate,
} from "../../scripts/check-trivy-ops.mjs";

describe("Security Remediation Verification (W-01 through W-06)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetEnvCache();
    mockRequireAuth.mockResolvedValue({
      userId: "cust-upload-1",
      name: "Test Patient",
      email: "patient@mediserve.test",
      role: UserRole.CUSTOMER,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  describe("W-01: npm audit fail-closed behavior and exit separation", () => {
    it("throws AuditServiceError (exit 2) on registry errors, timeouts, signals, and invalid JSON", () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const tmpReportDir = fs.mkdtempSync(path.join(os.tmpdir(), "mediserve-audit-"));

      try {
        // Offline / registry error JSON payload
        expect(() =>
          parseAuditOutput(["audit", "--json"], {
            status: 1,
            stdout: JSON.stringify({
              message: "request to registry failed, reason: getaddrinfo EAI_AGAIN",
              error: { summary: "", detail: "" },
            }),
            stderr: "",
          })
        ).toThrow(AuditServiceError);

        // Spawn error / timeout
        const timeoutExit = runAuditGate({
          reportOutDir: tmpReportDir,
          runner: () => ({
            status: null,
            signal: null,
            error: Object.assign(new Error("ETIMEDOUT"), { code: "ETIMEDOUT" }),
            stdout: "",
            stderr: "",
          }),
        });
        expect(timeoutExit).toBe(2);
        const timeoutSummary = JSON.parse(
          fs.readFileSync(path.join(tmpReportDir, "npm-audit-summary.json"), "utf8")
        ) as { status: string };
        expect(timeoutSummary.status).toBe("service_failure");

        // Terminated by signal
        expect(() =>
          parseAuditOutput(["audit", "--json"], {
            status: null,
            signal: "SIGTERM",
            stdout: "",
            stderr: "",
          })
        ).toThrow(AuditServiceError);

        // Unapproved vulnerability -> exit 1 (vulnerability_failure)
        const vulnExit = runAuditGate({
          reportOutDir: tmpReportDir,
          runner: () => ({
            status: 1,
            signal: null,
            stdout: JSON.stringify({
              metadata: {
                vulnerabilities: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 },
              },
              vulnerabilities: {
                "evil-pkg": { severity: "high", range: "<1.0.0", via: [] },
              },
            }),
            stderr: "",
          }),
        });
        expect(vulnExit).toBe(1);
        const vulnSummary = JSON.parse(
          fs.readFileSync(path.join(tmpReportDir, "npm-audit-summary.json"), "utf8")
        ) as { status: string };
        expect(vulnSummary.status).toBe("vulnerability_failure");

        // Exact documented Prisma CLI-only chain (`effect` -> `@prisma/config` -> `prisma`) -> exit 0 (ok)
        const okExit = runAuditGate({
          reportOutDir: tmpReportDir,
          runner: () => ({
            status: 1,
            signal: null,
            stdout: JSON.stringify({
              metadata: {
                vulnerabilities: { info: 0, low: 0, moderate: 0, high: 3, critical: 0, total: 3 },
              },
              vulnerabilities: {
                effect: {
                  severity: "high",
                  isDirect: false,
                  range: "<=3.22.0",
                  effects: ["@prisma/config"],
                  via: [
                    {
                      source: 1248071,
                      name: "effect",
                      dependency: "effect",
                      severity: "high",
                      range: "<=3.22.0",
                      url: "https://github.com/advisories/GHSA-7589-6fvf-x4pw",
                    },
                  ],
                },
                "@prisma/config": {
                  severity: "high",
                  isDirect: false,
                  range: ">=6.13.0-dev.1",
                  via: ["effect"],
                  effects: ["prisma"],
                },
                prisma: {
                  severity: "high",
                  isDirect: true,
                  range: ">=6.13.0-dev.1",
                  via: ["@prisma/config"],
                  effects: [],
                },
              },
            }),
            stderr: "",
          }),
        });
        expect(okExit).toBe(0);

        // Negative test: unrelated runtime package referencing `effect` / `@prisma/config` MUST fail
        const runtimeLeakedChainExit = runAuditGate({
          reportOutDir: tmpReportDir,
          runner: () => ({
            status: 1,
            signal: null,
            stdout: JSON.stringify({
              metadata: {
                vulnerabilities: { info: 0, low: 0, moderate: 0, high: 4, critical: 0, total: 4 },
              },
              vulnerabilities: {
                effect: {
                  severity: "high",
                  isDirect: false,
                  range: "<=3.22.0",
                  effects: ["@prisma/config", "next"],
                  via: [
                    {
                      source: 1248071,
                      name: "effect",
                      dependency: "effect",
                      severity: "high",
                      range: "<=3.22.0",
                      url: "https://github.com/advisories/GHSA-7589-6fvf-x4pw",
                    },
                  ],
                },
                "@prisma/config": {
                  severity: "high",
                  isDirect: false,
                  range: ">=6.13.0-dev.1",
                  via: ["effect"],
                  effects: ["prisma"],
                },
                prisma: {
                  severity: "high",
                  isDirect: true,
                  range: ">=6.13.0-dev.1",
                  via: ["@prisma/config"],
                  effects: [],
                },
                next: {
                  severity: "high",
                  isDirect: true,
                  range: ">=16.0.0",
                  via: ["effect"],
                  effects: [],
                },
              },
            }),
            stderr: "",
          }),
        });
        expect(runtimeLeakedChainExit).toBe(1);

        // Negative test: missing or wrong advisory source ID on `effect` MUST fail
        for (const badSource of [undefined, null, 999999, "1248071"]) {
          const badVia: Record<string, unknown> = {
            name: "effect",
            dependency: "effect",
            severity: "high",
            range: "<=3.22.0",
            url: "https://github.com/advisories/GHSA-7589-6fvf-x4pw",
          };
          if (badSource !== undefined) {
            badVia.source = badSource;
          }
          const badSourceExit = runAuditGate({
            reportOutDir: tmpReportDir,
            runner: () => ({
              status: 1,
              signal: null,
              stdout: JSON.stringify({
                metadata: {
                  vulnerabilities: { info: 0, low: 0, moderate: 0, high: 3, critical: 0, total: 3 },
                },
                vulnerabilities: {
                  effect: {
                    severity: "high",
                    isDirect: false,
                    range: "<=3.22.0",
                    effects: ["@prisma/config"],
                    via: [badVia],
                  },
                  "@prisma/config": {
                    severity: "high",
                    isDirect: false,
                    range: ">=6.13.0-dev.1",
                    via: ["effect"],
                    effects: ["prisma"],
                  },
                  prisma: {
                    severity: "high",
                    isDirect: true,
                    range: ">=6.13.0-dev.1",
                    via: ["@prisma/config"],
                    effects: [],
                  },
                },
              }),
              stderr: "",
            }),
          });
          expect(badSourceExit).toBe(1);
        }

        // Negative test: new advisory URL on `effect` or direct CVE on `prisma` MUST fail
        const newEffectAdvisoryExit = runAuditGate({
          reportOutDir: tmpReportDir,
          runner: () => ({
            status: 1,
            signal: null,
            stdout: JSON.stringify({
              metadata: {
                vulnerabilities: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 },
              },
              vulnerabilities: {
                effect: {
                  severity: "high",
                  isDirect: false,
                  range: "<=3.22.0",
                  effects: ["@prisma/config"],
                  via: [
                    {
                      source: 9999999,
                      name: "effect",
                      dependency: "effect",
                      severity: "high",
                      url: "https://github.com/advisories/GHSA-new-unrelated-cve",
                    },
                  ],
                },
              },
            }),
            stderr: "",
          }),
        });
        expect(newEffectAdvisoryExit).toBe(1);

        // Negative test: malformed payloads (arrays, bad severity, truncated map, invalid JSON) -> exit 2
        for (const badPayload of [
          "[]",
          JSON.stringify({ metadata: [], vulnerabilities: {} }),
          JSON.stringify({
            metadata: {
              vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 },
            },
            vulnerabilities: [],
          }),
          JSON.stringify({
            metadata: {
              vulnerabilities: {
                info: 0,
                low: 0,
                moderate: 0,
                high: "bad",
                critical: 0,
                total: 0,
              },
            },
            vulnerabilities: {},
          }),
          JSON.stringify({
            metadata: {
              vulnerabilities: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 },
            },
            vulnerabilities: {
              pkg: { severity: "extreme", via: [] },
            },
          }),
          JSON.stringify({
            metadata: {
              vulnerabilities: { info: 0, low: 0, moderate: 0, high: 2, critical: 0, total: 2 },
            },
            vulnerabilities: {},
          }),
          "{not-valid-json",
        ]) {
          expect(() =>
            parseAuditOutput(["audit", "--json"], { status: 0, signal: null, stdout: badPayload })
          ).toThrow(AuditServiceError);
        }
      } finally {
        errorSpy.mockRestore();
        logSpy.mockRestore();
        fs.rmSync(tmpReportDir, { recursive: true, force: true });
      }
    });
  });

  describe("W-02: Trusted proxy, X-Forwarded-For anti-spoofing, and Auth.js trustHost", () => {
    it("ignores forwarded headers unless TRUST_PROXY=true and selects right-most non-proxy hop", () => {
      const spoofedHeaders = new Headers({
        "x-forwarded-for": "198.51.100.77, 203.0.113.42",
        "x-real-ip": "198.51.100.88",
        "x-forwarded-host": "evil.example",
        "x-forwarded-proto": "http",
        host: "mediserve.example.com",
      });

      // Default untrusted proxy mode rejects client-spoofed IP/host/proto headers and enforces canonical allowlist
      expect(parseTrustedClientIp(spoofedHeaders, { trustProxy: false })).toBeNull();
      expect(getClientIp(spoofedHeaders)).toBe("127.0.0.1");
      expect(
        resolveSafeRequestHost(spoofedHeaders, {
          NODE_ENV: "production",
          TRUST_PROXY: "false",
          AUTH_URL: "https://mediserve.example.com",
        })
      ).toBe("mediserve.example.com");
      expect(
        resolveSafeRequestOrigin(spoofedHeaders, "https://attacker.example", "https:", {
          NODE_ENV: "production",
          TRUST_PROXY: "false",
          AUTH_URL: "https://mediserve.example.com",
        })
      ).toBe("https://mediserve.example.com");

      // Unknown Host / X-Forwarded-Host injection is rejected and canonical origin ignores injected Host
      const injectedHeaders = new Headers({
        host: "evil.example",
        "x-forwarded-host": "evil.example",
      });
      expect(
        resolveSafeRequestHost(injectedHeaders, {
          NODE_ENV: "production",
          TRUST_PROXY: "true",
          AUTH_URL: "https://mediserve.example.com",
        })
      ).toBeNull();
      expect(
        resolveCanonicalOrigin({
          AUTH_URL: "https://mediserve.example.com",
        })
      ).toBe("https://mediserve.example.com");
      expect(
        resolveSafeRedirectTarget(injectedHeaders, "https:", {
          NODE_ENV: "production",
          TRUST_PROXY: "true",
          AUTH_URL: "https://mediserve.example.com",
        })
      ).toEqual({
        origin: "https://mediserve.example.com",
        untrustedHost: true,
      });

      // Single trusted proxy hop picks proxy-appended IP from right (ignoring client-prepended 198.51.100.77)
      expect(parseTrustedClientIp(spoofedHeaders, { trustProxy: true, trustedProxyHops: 1 })).toBe(
        "203.0.113.42"
      );

      // Multi-hop trusted proxies (e.g. CloudFront/ALB -> Nginx)
      const chainHeaders = new Headers({
        "x-forwarded-for": "9.9.9.9, 203.0.113.50, 10.0.1.12",
      });
      expect(parseTrustedClientIp(chainHeaders, { trustProxy: true, trustedProxyHops: 2 })).toBe(
        "203.0.113.50"
      );

      // Rejects invalid IP literals / injection attempts
      const malformedHeaders = new Headers({
        "x-forwarded-for": "not-an-ip, 127.0.0.1;drop-table",
        "x-real-ip": "invalid-ip-literal",
      });
      expect(parseTrustedClientIp(malformedHeaders, { trustProxy: true })).toBeNull();
    });

    it("protects assertSameOriginRequest, resolveAuthTrustHost, and proxy redirects against untrusted hosts", async () => {
      vi.stubEnv("TRUST_PROXY", "false");
      vi.stubEnv("ALLOWED_HOSTS", "mediserve.local");
      const reqWithSpoofedForwardedHost = new NextRequest("http://mediserve.local/api/test", {
        method: "POST",
        headers: {
          host: "mediserve.local",
          "x-forwarded-host": "attacker.example",
          origin: "https://attacker.example",
        },
      });
      expect(() => assertSameOriginRequest(reqWithSpoofedForwardedHost)).toThrow(/Cross-origin/i);

      // Proxy rejects unknown Host header instead of reflecting it in redirect Location
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("AUTH_URL", "https://app.mediserve.example.com");
      vi.stubEnv("ALLOWED_HOSTS", "app.mediserve.example.com");
      const hostileProxyRes = await proxy(
        new NextRequest("http://attacker.example/shop", {
          headers: { host: "attacker.example" },
        })
      );
      expect(hostileProxyRes.status).toBe(400);
      expect(hostileProxyRes.headers.get("location")).toBeNull();

      // Loopback upstream Host with forwarded headers is rejected by default when TRUST_PROXY=true
      vi.stubEnv("TRUST_PROXY", "true");
      vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
      const defaultLoopbackProxyRes = await proxy(
        new NextRequest("http://127.0.0.1:3000/shop?cat=wellness", {
          headers: {
            host: "127.0.0.1:3000",
            "x-forwarded-host": "app.mediserve.example.com",
            "x-forwarded-proto": "https",
          },
        })
      );
      expect(defaultLoopbackProxyRes.status).toBe(400);

      // Normalizing reverse proxy (Host overwritten to allowlisted canonical domain) redirects cleanly
      const validProxyRes = await proxy(
        new NextRequest("http://127.0.0.1:3000/shop?cat=wellness", {
          headers: {
            host: "app.mediserve.example.com",
            "x-forwarded-host": "app.mediserve.example.com",
            "x-forwarded-proto": "https",
          },
        })
      );
      expect(validProxyRes.status).toBe(307);
      expect(validProxyRes.headers.get("location")).toBe(
        "https://app.mediserve.example.com/login?callbackUrl=%2Fshop%3Fcat%3Dwellness"
      );

      // Loopback entries in TRUSTED_PROXY_UPSTREAM_HOSTS must still be rejected cleanly
      vi.stubEnv("TRUSTED_PROXY_UPSTREAM_HOSTS", "127.0.0.1:3000");
      const rejectedLoopbackRes = await proxy(
        new NextRequest("http://127.0.0.1:3000/shop?cat=wellness", {
          headers: {
            host: "127.0.0.1:3000",
            "x-forwarded-host": "app.mediserve.example.com",
            "x-forwarded-proto": "https",
          },
        })
      );
      expect(rejectedLoopbackRes.status).toBe(400);

      expect(resolveAuthTrustHost({ NODE_ENV: "production" })).toBe(false);
      expect(resolveAuthTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "true" })).toBe(true);
      expect(resolveAuthTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "false" })).toBe(
        false
      );
      expect(resolveAuthTrustHost({ NODE_ENV: "development" })).toBe(true);
    });
  });

  describe("W-03: S3 path-style defaults", () => {
    it("defaults S3_FORCE_PATH_STYLE to false for AWS S3 and true when S3_ENDPOINT is set", () => {
      const awsEnv = parseEnv({
        NEXT_PUBLIC_APP_MODE: "full-stack",
        DATABASE_URL: "postgresql://mediserve:pass@rds.internal:5432/mediserve",
        AUTH_SECRET: "test-placeholder-value-0000000000000000",
      });
      expect(awsEnv.S3_FORCE_PATH_STYLE).toBe("false");

      const minioEnv = parseEnv({
        NEXT_PUBLIC_APP_MODE: "full-stack",
        DATABASE_URL: "postgresql://mediserve:pass@127.0.0.1:5433/mediserve",
        AUTH_SECRET: "test-placeholder-value-0000000000000000",
        S3_ENDPOINT: "http://127.0.0.1:9000",
      });
      expect(minioEnv.S3_FORCE_PATH_STYLE).toBe("true");
    });
  });

  describe("W-04: RDS PostgreSQL TLS enforcement and CA verification", () => {
    it("enforces strict TLS for remote RDS hosts, strips sslmode overrides, and validates CA files", () => {
      const caDir = fs.mkdtempSync(path.join(os.tmpdir(), "mediserve-ca-"));
      const caPath = path.join(caDir, "rds-ca.pem");
      fs.writeFileSync(
        caPath,
        "-----BEGIN CERTIFICATE-----\nSYNTHETIC\n-----END CERTIFICATE-----\n"
      );

      try {
        const rdsConfig = buildPgPoolConfig(
          "postgresql://mediserve:pass@mediserve.c1234.ap-south-1.rds.amazonaws.com:5432/mediserve?schema=public&sslmode=verify-full",
          {
            NODE_ENV: "production",
            DATABASE_SSL_CA_PATH: caPath,
          }
        );

        expect(rdsConfig.ssl).toEqual({
          rejectUnauthorized: true,
          ca: "-----BEGIN CERTIFICATE-----\nSYNTHETIC\n-----END CERTIFICATE-----\n",
        });
        expect(rdsConfig.connectionString).not.toContain("sslmode=");
        expect(rdsConfig.connectionString).toContain("schema=public");

        // Production remote host without explicit sslmode still enforces TLS verification
        const implicitProdTls = buildPgPoolConfig(
          "postgresql://mediserve:pass@db.internal:5432/mediserve",
          { NODE_ENV: "production" }
        );
        expect(implicitProdTls.ssl).toEqual({ rejectUnauthorized: true });

        // Never allow silent insecure sslmode or disabling TLS on remote production DB
        expect(() =>
          buildPgPoolConfig(
            "postgresql://mediserve:pass@db.rds.amazonaws.com:5432/mediserve?sslmode=no-verify",
            { NODE_ENV: "production" }
          )
        ).toThrow(/prohibited in production/i);

        expect(() =>
          buildPgPoolConfig(
            "postgresql://mediserve:pass@db.rds.amazonaws.com:5432/mediserve?sslmode=disable",
            { NODE_ENV: "production" }
          )
        ).toThrow(/cannot be disabled/i);

        expect(() =>
          buildPgPoolConfig("postgresql://mediserve:pass@db.rds.amazonaws.com:5432/mediserve", {
            NODE_ENV: "production",
            DATABASE_SSL_CA_PATH: path.join(caDir, "missing.pem"),
          })
        ).toThrow(/does not exist/i);

        // Local dev / internal docker compose PostgreSQL remains usable without TLS
        const localConfig = buildPgPoolConfig(
          "postgresql://mediserve:pass@postgres:5432/mediserve?schema=public",
          { NODE_ENV: "production" }
        );
        expect(localConfig.ssl).toBeUndefined();
      } finally {
        fs.rmSync(caDir, { recursive: true, force: true });
      }
    });
  });

  describe("W-05: Strict production DELIVERY_OTP_SECRET requirement", () => {
    it("refuses AUTH_SECRET fallback and short keys in production while preserving dev usage", () => {
      expect(() =>
        parseEnv({
          NODE_ENV: "production",
          NEXT_PUBLIC_APP_MODE: "full-stack",
          DATABASE_URL: "postgresql://mediserve:pass@rds:5432/mediserve",
          AUTH_SECRET: "a-very-strong-auth-secret-32-chars",
        })
      ).toThrow(/DELIVERY_OTP_SECRET/i);

      expect(() =>
        parseEnv({
          NODE_ENV: "production",
          NEXT_PUBLIC_APP_MODE: "full-stack",
          DATABASE_URL: "postgresql://mediserve:pass@rds:5432/mediserve",
          AUTH_SECRET: "a-very-strong-auth-secret-32-chars",
          DELIVERY_OTP_SECRET: "too-short-otp-secret",
        })
      ).toThrow(/at least 32 characters/i);

      // Identical AUTH_SECRET and DELIVERY_OTP_SECRET must be rejected cleanly without leaking values
      const sharedSecretValue = "shared-secret-value-over-32-characters-long!";
      let sharedEnvError = "";
      try {
        parseEnv({
          NODE_ENV: "production",
          NEXT_PUBLIC_APP_MODE: "full-stack",
          DATABASE_URL: "postgresql://mediserve:pass@rds:5432/mediserve",
          AUTH_SECRET: sharedSecretValue,
          DELIVERY_OTP_SECRET: sharedSecretValue,
        });
      } catch (err) {
        sharedEnvError = err instanceof Error ? err.message : String(err);
      }
      expect(sharedEnvError).toMatch(/must not reuse AUTH_SECRET/i);
      expect(sharedEnvError).not.toContain(sharedSecretValue);

      // Distinct valid secrets succeed cleanly
      const distinctEnv = parseEnv({
        NODE_ENV: "production",
        NEXT_PUBLIC_APP_MODE: "full-stack",
        DATABASE_URL: "postgresql://mediserve:pass@rds:5432/mediserve",
        AUTH_SECRET: sharedSecretValue,
        DELIVERY_OTP_SECRET: "distinct-dedicated-otp-secret-32chars!",
      });
      expect(distinctEnv.DELIVERY_OTP_SECRET).toBe("distinct-dedicated-otp-secret-32chars!");

      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("AUTH_SECRET", sharedSecretValue);
      vi.stubEnv("DELIVERY_OTP_SECRET", sharedSecretValue);
      expect(() =>
        hashDeliveryOtp({
          otp: "123456",
          orderId: "ord-1",
          customerId: "cust-1",
          partnerId: "dp-1",
        })
      ).toThrow(/distinct from AUTH_SECRET/i);
      expect(() => encryptDeliveryOtpForCustomer("123456")).toThrow(/distinct from AUTH_SECRET/i);

      vi.stubEnv("DELIVERY_OTP_SECRET", "");

      expect(() =>
        hashDeliveryOtp({
          otp: "123456",
          orderId: "ord-1",
          customerId: "cust-1",
          partnerId: "dp-1",
        })
      ).toThrow(/DELIVERY_OTP_SECRET/i);
      expect(() => encryptDeliveryOtpForCustomer("123456")).toThrow(/DELIVERY_OTP_SECRET/i);

      vi.stubEnv("DELIVERY_OTP_SECRET", "dedicated-prod-otp-secret-32chars!");
      const cipher = encryptDeliveryOtpForCustomer("654321");
      expect(cipher.split(":")).toHaveLength(3);
    });
  });

  describe("W-06: Consistent 5 MB prescription upload limits", () => {
    it("defaults and caps effective prescription upload limits at 5 MB and rejects oversized multipart payloads", async () => {
      const defaultEnv = parseEnv({});
      expect(DEFAULT_PRESCRIPTION_MAX_BYTES).toBe(5 * 1024 * 1024);
      expect(defaultEnv.PRESCRIPTION_MAX_BYTES).toBe(5 * 1024 * 1024);
      expect(getPrescriptionMaxBytes(defaultEnv)).toBe(5 * 1024 * 1024);

      // Legacy 10 MB env override is safely clamped to 5 MB policy cap
      const legacyEnv = parseEnv({ PRESCRIPTION_MAX_BYTES: String(10 * 1024 * 1024) });
      expect(getPrescriptionMaxBytes(legacyEnv)).toBe(5 * 1024 * 1024);

      const tighterEnv = parseEnv({ PRESCRIPTION_MAX_BYTES: String(2 * 1024 * 1024) });
      expect(getPrescriptionMaxBytes(tighterEnv)).toBe(2 * 1024 * 1024);

      // Route rejects > 5 MB early via Content-Length before buffering formData
      vi.stubEnv("NEXT_PUBLIC_APP_MODE", "full-stack");
      vi.stubEnv("DATABASE_URL", "postgresql://mediserve:pass@127.0.0.1:5433/mediserve");
      vi.stubEnv("AUTH_SECRET", "local-test-auth-secret-32-chars-min");
      vi.stubEnv("PRESCRIPTION_MAX_BYTES", String(5 * 1024 * 1024));
      resetEnvCache();

      const oversizedUploadRes = await prescriptionsPost(
        new Request("http://127.0.0.1:3000/api/prescriptions", {
          method: "POST",
          headers: {
            host: "127.0.0.1:3000",
            origin: "http://127.0.0.1:3000",
            "content-type": "multipart/form-data; boundary=----mediserve",
            "content-length": String(6 * 1024 * 1024),
          },
        })
      );
      expect(oversizedUploadRes.status).toBe(413);
      const errJson = (await oversizedUploadRes.json()) as {
        error: { code: string; message: string };
      };
      expect(errJson.error.code).toBe("FILE_TOO_LARGE");
      expect(errJson.error.message).toContain("5 MB");

      const oversizedResubmitRes = await resubmitPost(
        new Request("http://127.0.0.1:3000/api/prescriptions/rx-1/resubmit", {
          method: "POST",
          headers: {
            host: "127.0.0.1:3000",
            origin: "http://127.0.0.1:3000",
            "content-type": "multipart/form-data; boundary=----mediserve",
            "content-length": String(6 * 1024 * 1024),
          },
        }),
        { params: Promise.resolve({ id: "rx-1" }) }
      );
      expect(oversizedResubmitRes.status).toBe(413);

      // Missing Content-Length + chunked stream (> 5 MB + 64 KB) aborts before pulling entire stream
      let chunksPulled = 0;
      const oversizedChunkedStream = new ReadableStream<Uint8Array>({
        pull(controller) {
          chunksPulled += 1;
          controller.enqueue(new Uint8Array(1024 * 1024)); // 1 MB per chunk
          if (chunksPulled >= 12) controller.close();
        },
      });
      const chunkedRequest = new Request("http://127.0.0.1:3000/api/prescriptions", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          origin: "http://127.0.0.1:3000",
          "content-type": "multipart/form-data; boundary=----mediservechunked",
        },
        body: oversizedChunkedStream,
        duplex: "half",
      } as RequestInit);
      const chunkedRes = await prescriptionsPost(chunkedRequest);
      expect(chunkedRes.status).toBe(413);
      // Aborted on 6th 1 MB chunk (> 5.0625 MB) rather than buffering all 12 MB
      expect(chunksPulled).toBeLessThanOrEqual(7);

      // Spoofed small Content-Length with oversized streamed multipart field (customerNotes) fails safely
      const boundary = "----mediservefieldbound";
      const oversizedNotesPart = Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="customerNotes"\r\n\r\n` +
          `${"A".repeat(5 * 1024 * 1024 + 128 * 1024)}\r\n--${boundary}--\r\n`,
        "utf8"
      );
      const spoofedLengthRes = await resubmitPost(
        new Request("http://127.0.0.1:3000/api/prescriptions/rx-1/resubmit", {
          method: "POST",
          headers: {
            host: "127.0.0.1:3000",
            origin: "http://127.0.0.1:3000",
            "content-type": `multipart/form-data; boundary=${boundary}`,
            "content-length": "128",
          },
          body: oversizedNotesPart,
        }),
        { params: Promise.resolve({ id: "rx-1" }) }
      );
      expect(spoofedLengthRes.status).toBe(413);

      // Missing Content-Length + oversized file (5 MB + 1 byte) inside small multipart envelope is rejected
      const overFileForm = new FormData();
      overFileForm.set(
        "file",
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], "huge.pdf", { type: "application/pdf" })
      );
      overFileForm.set("patientName", "Synthetic Patient");
      const exactOverFileRes = await prescriptionsPost(
        new Request("http://127.0.0.1:3000/api/prescriptions", {
          method: "POST",
          headers: {
            host: "127.0.0.1:3000",
            origin: "http://127.0.0.1:3000",
          },
          body: overFileForm,
        })
      );
      expect(exactOverFileRes.status).toBe(413);
    });

    it("enforces content-type check for multipart uploads", async () => {
      vi.stubEnv("NEXT_PUBLIC_APP_MODE", "full-stack");
      vi.stubEnv("DATABASE_URL", "postgresql://mediserve:pass@127.0.0.1:5433/mediserve");
      vi.stubEnv("AUTH_SECRET", "local-test-auth-secret-32-chars-min");
      resetEnvCache();

      const nonMultipartRes = await prescriptionsPost(
        new Request("http://127.0.0.1:3000/api/prescriptions", {
          method: "POST",
          headers: {
            host: "127.0.0.1:3000",
            origin: "http://127.0.0.1:3000",
            "content-type": "application/json",
          },
          body: JSON.stringify({ file: "not-multipart" }),
        })
      );
      expect(nonMultipartRes.status).toBe(400);
    });
  });

  describe("W-07: Trivy ops container fixable HIGH/CRITICAL exception policy", () => {
    it("allows only documented CLI-only effect & global npm tar HIGH exceptions and fails on any other CVE or CRITICAL finding", () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mediserve-trivy-"));
      const reportPath = path.join(tmpDir, "trivy-ops-fixable.json");
      const summaryPath = path.join(tmpDir, "trivy-ops-summary.json");
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      try {
        const baseValidMetadata = {
          ImageID: "sha256:ops-test-image-id",
          OS: { Family: "debian", Name: "12.15" },
        };

        const cleanOpsReport = {
          SchemaVersion: 2,
          ArtifactName: "mediserve-ops:verify",
          ArtifactType: "container_image",
          Metadata: baseValidMetadata,
          Results: [
            {
              Target: "mediserve-ops:verify (debian 12.15)",
              Class: "os-pkgs",
              Type: "debian",
              Vulnerabilities: [],
            },
            {
              Target: "Node.js",
              Class: "lang-pkgs",
              Type: "node-pkg",
              Vulnerabilities: [
                {
                  VulnerabilityID: "CVE-2026-121707",
                  PkgName: "effect",
                  PkgPath: "app/node_modules/effect/package.json",
                  InstalledVersion: "3.20.0",
                  FixedVersion: "3.22.1",
                  Severity: "HIGH",
                },
                {
                  VulnerabilityID: GLOBAL_NPM_TAR_CVES[0],
                  PkgName: "tar",
                  PkgPath: "usr/local/lib/node_modules/npm/node_modules/tar/package.json",
                  InstalledVersion: "7.5.22",
                  FixedVersion: "8.0.0",
                  Severity: "HIGH",
                },
              ],
            },
          ],
        };
        fs.writeFileSync(reportPath, JSON.stringify(cleanOpsReport));
        expect(
          runTrivyOpsGate({
            reportPath,
            expectedImage: "mediserve-ops:verify",
            summaryOutPath: summaryPath,
          })
        ).toBe(0);

        // Valid completed scan with zero vulnerabilities (both Debian OS and Node.js explicit empty arrays) -> exit 0
        const zeroVulnOpsReport = {
          SchemaVersion: 2,
          ArtifactName: "mediserve-ops:sha-abc123",
          ArtifactType: "container_image",
          Metadata: baseValidMetadata,
          Results: [
            {
              Target: "mediserve-ops:sha-abc123 (debian 12.15)",
              Class: "os-pkgs",
              Type: "debian",
              Vulnerabilities: [],
            },
            {
              Target: "Node.js",
              Class: "lang-pkgs",
              Type: "node-pkg",
              Vulnerabilities: [],
            },
          ],
        };
        fs.writeFileSync(reportPath, JSON.stringify(zeroVulnOpsReport));
        expect(
          runTrivyOpsGate({
            reportPath,
            expectedImage: "mediserve-ops:sha-abc123",
            summaryOutPath: summaryPath,
          })
        ).toBe(0);

        // Image identity binding tests (old tag, different repo/registry, other mediserve-ops tag, missing/empty arg -> exit 2)
        expect(() =>
          parseTrivyReport(JSON.stringify(zeroVulnOpsReport), "mediserve-ops:sha-old999")
        ).toThrow(TrivyServiceError);
        expect(() =>
          parseTrivyReport(
            JSON.stringify(zeroVulnOpsReport),
            "ghcr.io/other-org/mediserve-ops:sha-abc123"
          )
        ).toThrow(TrivyServiceError);
        expect(() =>
          parseTrivyReport(JSON.stringify(zeroVulnOpsReport), "mediserve-ops:latest")
        ).toThrow(TrivyServiceError);
        expect(() => parseTrivyReport(JSON.stringify(zeroVulnOpsReport), undefined)).toThrow(
          TrivyServiceError
        );
        expect(() => parseTrivyReport(JSON.stringify(zeroVulnOpsReport), "")).toThrow(
          TrivyServiceError
        );
        expect(() => parseTrivyReport(JSON.stringify(zeroVulnOpsReport), "   ")).toThrow(
          TrivyServiceError
        );
        expect(
          runTrivyOpsGate({
            reportPath,
            expectedImage: undefined,
            summaryOutPath: summaryPath,
          })
        ).toBe(2);
        expect(
          runTrivyOpsGate({
            reportPath,
            expectedImage: "",
            summaryOutPath: summaryPath,
          })
        ).toBe(2);
        expect(
          runTrivyOpsGate({
            reportPath,
            expectedImage: "mediserve-ops:sha-old999",
            summaryOutPath: summaryPath,
          })
        ).toBe(2);

        // Fails on runtime app tar path or unrelated OS HIGH CVE or ANY CRITICAL CVE
        expect(
          evaluateTrivyOpsReport({
            Results: [
              {
                Target: "Node.js",
                Vulnerabilities: [
                  {
                    VulnerabilityID: GLOBAL_NPM_TAR_CVES[0],
                    PkgName: "tar",
                    PkgPath: "app/node_modules/tar/package.json",
                    InstalledVersion: "7.5.22",
                    FixedVersion: "8.0.0",
                    Severity: "HIGH",
                  },
                ],
              },
            ],
          }).unapproved
        ).toHaveLength(1);

        expect(
          evaluateTrivyOpsReport({
            Results: [
              {
                Target: "mediserve-ops:verify (debian 12.15)",
                Vulnerabilities: [
                  {
                    VulnerabilityID: "CVE-2026-999999",
                    PkgName: "openssl",
                    InstalledVersion: "3.0.11",
                    FixedVersion: "3.0.12",
                    Severity: "HIGH",
                  },
                ],
              },
            ],
          }).unapproved
        ).toHaveLength(1);

        expect(
          evaluateTrivyOpsReport({
            Results: [
              {
                Target: "Node.js",
                Vulnerabilities: [
                  {
                    VulnerabilityID: "CVE-2026-121707",
                    PkgName: "effect",
                    PkgPath: "app/node_modules/effect/package.json",
                    InstalledVersion: "3.20.0",
                    FixedVersion: "3.22.1",
                    Severity: "CRITICAL",
                  },
                ],
              },
            ],
          }).unapproved
        ).toHaveLength(1);

        // Unfixed Debian OS CVEs inside full report are tolerated cleanly while any fixable OS CVE fails (exit 1)
        const unfixedOnlyFullReport = {
          SchemaVersion: 2,
          ArtifactName: "mediserve-ops:sha-abc123",
          ArtifactType: "container_image",
          Metadata: baseValidMetadata,
          Results: [
            {
              Target: "mediserve-ops:sha-abc123 (debian 12.15)",
              Class: "os-pkgs",
              Type: "debian",
              Vulnerabilities: [
                {
                  VulnerabilityID: "CVE-2026-0001",
                  PkgName: "zlib1g",
                  InstalledVersion: "1:1.2.13.dfsg-1",
                  Severity: "HIGH",
                },
              ],
            },
            {
              Target: "Node.js",
              Class: "lang-pkgs",
              Type: "node-pkg",
              Vulnerabilities: [],
            },
          ],
        };
        fs.writeFileSync(reportPath, JSON.stringify(unfixedOnlyFullReport));
        expect(
          runTrivyOpsGate({
            reportPath,
            expectedImage: "mediserve-ops:sha-abc123",
            summaryOutPath: summaryPath,
          })
        ).toBe(0);

        // Fails closed (exit 2) on empty Results, missing/null Results, missing/null/non-array Vulnerabilities on Debian OR Node.js, wrong image, malformed entries
        for (const incompleteReport of [
          [],
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "mediserve-ops:sha-abc123",
          },
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "mediserve-ops:sha-abc123",
            Metadata: baseValidMetadata,
            Results: null,
          },
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "mediserve-ops:sha-abc123",
            Metadata: baseValidMetadata,
            Results: [],
          },
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "other-image:v1",
            Metadata: baseValidMetadata,
            Results: zeroVulnOpsReport.Results,
          },
          // Debian result missing Vulnerabilities
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "mediserve-ops:sha-abc123",
            Metadata: baseValidMetadata,
            Results: [
              {
                Target: "mediserve-ops:sha-abc123 (debian 12.15)",
                Class: "os-pkgs",
                Type: "debian",
              },
              {
                Target: "Node.js",
                Class: "lang-pkgs",
                Type: "node-pkg",
                Vulnerabilities: [],
              },
            ],
          },
          // Debian result with null Vulnerabilities
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "mediserve-ops:sha-abc123",
            Metadata: baseValidMetadata,
            Results: [
              {
                Target: "mediserve-ops:sha-abc123 (debian 12.15)",
                Class: "os-pkgs",
                Type: "debian",
                Vulnerabilities: null,
              },
              {
                Target: "Node.js",
                Class: "lang-pkgs",
                Type: "node-pkg",
                Vulnerabilities: [],
              },
            ],
          },
          // Debian result with non-array Vulnerabilities
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "mediserve-ops:sha-abc123",
            Metadata: baseValidMetadata,
            Results: [
              {
                Target: "mediserve-ops:sha-abc123 (debian 12.15)",
                Class: "os-pkgs",
                Type: "debian",
                Vulnerabilities: { unexpected: true },
              },
              {
                Target: "Node.js",
                Class: "lang-pkgs",
                Type: "node-pkg",
                Vulnerabilities: [],
              },
            ],
          },
          // Node.js result missing Vulnerabilities
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "mediserve-ops:sha-abc123",
            Metadata: baseValidMetadata,
            Results: [
              {
                Target: "mediserve-ops:sha-abc123 (debian 12.15)",
                Class: "os-pkgs",
                Type: "debian",
                Vulnerabilities: [],
              },
              {
                Target: "Node.js",
                Class: "lang-pkgs",
                Type: "node-pkg",
              },
            ],
          },
          // Node.js result with null Vulnerabilities
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "mediserve-ops:sha-abc123",
            Metadata: baseValidMetadata,
            Results: [
              {
                Target: "mediserve-ops:sha-abc123 (debian 12.15)",
                Class: "os-pkgs",
                Type: "debian",
                Vulnerabilities: [],
              },
              {
                Target: "Node.js",
                Class: "lang-pkgs",
                Type: "node-pkg",
                Vulnerabilities: null,
              },
            ],
          },
          // Node.js result with non-array Vulnerabilities
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "mediserve-ops:sha-abc123",
            Metadata: baseValidMetadata,
            Results: [
              {
                Target: "mediserve-ops:sha-abc123 (debian 12.15)",
                Class: "os-pkgs",
                Type: "debian",
                Vulnerabilities: [],
              },
              {
                Target: "Node.js",
                Class: "lang-pkgs",
                Type: "node-pkg",
                Vulnerabilities: "none",
              },
            ],
          },
          // Malformed vulnerability entry missing required fields
          {
            SchemaVersion: 2,
            ArtifactType: "container_image",
            ArtifactName: "mediserve-ops:sha-abc123",
            Metadata: baseValidMetadata,
            Results: [
              {
                Target: "mediserve-ops:sha-abc123 (debian 12.15)",
                Class: "os-pkgs",
                Type: "debian",
                Vulnerabilities: [{ VulnerabilityID: "CVE-1" }],
              },
              {
                Target: "Node.js",
                Class: "lang-pkgs",
                Type: "node-pkg",
                Vulnerabilities: [],
              },
            ],
          },
        ]) {
          expect(() =>
            parseTrivyReport(JSON.stringify(incompleteReport), "mediserve-ops:sha-abc123")
          ).toThrow(TrivyServiceError);
          fs.writeFileSync(reportPath, JSON.stringify(incompleteReport));
          expect(
            runTrivyOpsGate({
              reportPath,
              expectedImage: "mediserve-ops:sha-abc123",
              summaryOutPath: summaryPath,
            })
          ).toBe(2);
        }
      } finally {
        logSpy.mockRestore();
        errSpy.mockRestore();
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });
});
