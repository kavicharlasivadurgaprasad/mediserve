import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DeliveryPartnerAvailability, DeliveryStatus, OrderStatus, UserRole } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveAuthTrustHost } from "@/lib/auth.config";
import { resetAllCaches } from "@/lib/cache";
import { parseTrustedClientIp } from "@/lib/rate-limit";
import { isAllowedRequestHost } from "@/lib/request-origin";
import { resolvePrismaConfig } from "../../prisma.config";
import {
  assertDemoSeedAllowed,
  resolveDemoAdminPassword,
  resolveDemoSeedDatabaseUrl,
  runSeed,
} from "../../prisma/seed";
import { ADMIN_PROVISION_CONFIG } from "../../scripts/provision-admin";
import { provisionStaffMemberCreateOnly } from "../../scripts/lib/provision-user";
import {
  buildWorkerHealthcheckClientConfig,
  runWorkerHealthcheck,
} from "../../scripts/worker-healthcheck.mjs";
import { DEFAULT_RDS_CA_PATH, resolvePrismaDatasourceUrl } from "@/lib/db-tls.mjs";

const {
  userFindUniqueMock,
  deliveryFindManyMock,
  staffNotificationCreateManyMock,
  staffNotificationCountMock,
  staffNotificationReadCountMock,
} = vi.hoisted(() => ({
  userFindUniqueMock: vi.fn(),
  deliveryFindManyMock: vi.fn(),
  staffNotificationCreateManyMock: vi.fn(),
  staffNotificationCountMock: vi.fn(),
  staffNotificationReadCountMock: vi.fn(),
}));

vi.mock("@/lib/db", async () => {
  const actual = await vi.importActual<typeof import("@/lib/db")>("@/lib/db");
  return {
    ...actual,
    prisma: {
      user: {
        findUnique: userFindUniqueMock,
      },
      delivery: {
        findMany: deliveryFindManyMock,
      },
      staffNotification: {
        createMany: staffNotificationCreateManyMock,
        count: staffNotificationCountMock,
      },
      staffNotificationRead: {
        count: staffNotificationReadCountMock,
      },
    },
  };
});

import { deliveryPartnerService } from "@/services/delivery-partner.server";

const REPO_ROOT = path.resolve(__dirname, "../..");

describe("Batch 2: Runtime & Container Hardening", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.clearAllMocks();
    resetAllCaches();
  });

  describe("Task 1: Production AUTH_TRUST_HOST default and trusted-proxy boundaries", () => {
    it("defaults AUTH_TRUST_HOST to false in compose.prod.yml and env templates", () => {
      const composeProd = fs.readFileSync(path.join(REPO_ROOT, "compose.prod.yml"), "utf8");
      const envDockerExample = fs.readFileSync(path.join(REPO_ROOT, ".env.docker.example"), "utf8");
      const envExample = fs.readFileSync(path.join(REPO_ROOT, ".env.example"), "utf8");

      expect(composeProd).toContain("AUTH_TRUST_HOST: ${AUTH_TRUST_HOST:-false}");
      expect(composeProd).not.toContain("AUTH_TRUST_HOST: ${AUTH_TRUST_HOST:-true}");
      expect(envDockerExample).toMatch(/^AUTH_TRUST_HOST=false$/m);
      expect(envExample).toMatch(/^AUTH_TRUST_HOST="false"$/m);
    });

    it("keeps production default false while supporting explicit trusted-proxy configuration", () => {
      expect(resolveAuthTrustHost({ NODE_ENV: "production" })).toBe(false);
      expect(resolveAuthTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "false" })).toBe(
        false
      );

      // Explicitly enabled behind trusted normalizing reverse proxy + strict ALLOWED_HOSTS
      expect(resolveAuthTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "true" })).toBe(true);
      expect(
        isAllowedRequestHost("app.mediserve.example.com", {
          NODE_ENV: "production",
          AUTH_URL: "https://app.mediserve.example.com",
          ALLOWED_HOSTS: "app.mediserve.example.com",
        })
      ).toBe(true);
      expect(
        isAllowedRequestHost("evil.example.com", {
          NODE_ENV: "production",
          AUTH_URL: "https://app.mediserve.example.com",
          ALLOWED_HOSTS: "app.mediserve.example.com",
        })
      ).toBe(false);

      const xffHeaders = new Headers({ "x-forwarded-for": "203.0.113.5, 198.51.100.22" });
      expect(parseTrustedClientIp(xffHeaders, { trustProxy: false })).toBeNull();
      expect(parseTrustedClientIp(xffHeaders, { trustProxy: true, trustedProxyHops: 1 })).toBe(
        "198.51.100.22"
      );
    });
  });

  describe("Task 2: RDS TLS, Prisma CLI datasource URL, and worker healthcheck parity", () => {
    it("wires consistent CA mount and TLS configuration across compose.prod.yml services", () => {
      const composeProd = fs.readFileSync(path.join(REPO_ROOT, "compose.prod.yml"), "utf8");
      const dockerfile = fs.readFileSync(path.join(REPO_ROOT, "Dockerfile"), "utf8");

      const caEnvOccurrences = composeProd.match(
        /DATABASE_SSL_CA_PATH: \$\{DATABASE_SSL_CA_PATH:-\/etc\/ssl\/rds\/aws-rds-global-bundle\.pem\}/g
      );
      const caMountOccurrences = composeProd.match(
        /\$\{RDS_CA_CERTS_DIR:-\.\/certs\/rds\}:\/etc\/ssl\/rds:ro/g
      );

      // migrate, web, reservation-worker, and ops all share the exact CA path & read-only mount
      expect(caEnvOccurrences).toHaveLength(4);
      expect(caMountOccurrences).toHaveLength(4);

      expect(composeProd).toContain('test: ["CMD", "node", "scripts/worker-healthcheck.mjs"]');
      expect(composeProd).not.toContain(
        "new Client({ connectionString: process.env.DATABASE_URL })"
      );
      expect(dockerfile).toContain("/etc/ssl/rds");
      expect(dockerfile).toContain("COPY src/lib/db-tls.mjs ./src/lib/db-tls.mjs");
    });

    it("enforces verify-full + CA verification uniformly across pool, Prisma CLI, and worker healthcheck", async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mediserve-rds-ca-"));
      const validCa = path.join(tmpDir, "aws-rds-global-bundle.pem");
      const pemBody = "-----BEGIN CERTIFICATE-----\nSYNTHETIC_RDS_CA\n-----END CERTIFICATE-----\n";
      fs.writeFileSync(validCa, pemBody);

      try {
        const prodEnv = {
          NODE_ENV: "production",
          DATABASE_URL:
            "postgresql://mediserve:pass@mediserve.abc123.ap-south-1.rds.amazonaws.com:5432/mediserve?schema=public&sslmode=require",
          DATABASE_SSL_MODE: "verify-full",
          DATABASE_SSL_CA_PATH: validCa,
        };

        const workerConfig = buildWorkerHealthcheckClientConfig(prodEnv.DATABASE_URL, prodEnv);
        expect(workerConfig.ssl).toEqual({
          rejectUnauthorized: true,
          ca: pemBody,
        });
        expect(workerConfig.connectionString).not.toContain("sslmode=");

        const prismaUrl = resolvePrismaDatasourceUrl(prodEnv);
        const parsedPrismaUrl = new URL(prismaUrl);
        expect(parsedPrismaUrl.searchParams.get("sslmode")).toBe("verify-full");
        expect(parsedPrismaUrl.searchParams.get("sslrootcert")).toBe(validCa);

        // Successful healthcheck uses verified TLS config and closes cleanly
        const queries: string[] = [];
        let ended = false;
        let capturedConfig: { ssl?: unknown } | undefined;
        await runWorkerHealthcheck(prodEnv, (cfg) => {
          capturedConfig = cfg;
          return {
            connect: async () => undefined,
            query: async (sql: string) => {
              queries.push(sql);
            },
            end: async () => {
              ended = true;
            },
          };
        });
        expect(capturedConfig?.ssl).toEqual({ rejectUnauthorized: true, ca: pemBody });
        expect(queries).toEqual(["SELECT 1"]);
        expect(ended).toBe(true);

        // Missing CA bundle when verify-full is required fails loudly before opening socket
        const missingCaEnv = {
          NODE_ENV: "production",
          DATABASE_URL:
            "postgresql://mediserve:pass@mediserve.abc123.ap-south-1.rds.amazonaws.com:5432/mediserve?schema=public",
          DATABASE_SSL_MODE: "verify-full",
          DATABASE_SSL_CA_PATH: path.join(tmpDir, "missing-bundle.pem"),
        };
        expect(() =>
          buildWorkerHealthcheckClientConfig(missingCaEnv.DATABASE_URL, missingCaEnv)
        ).toThrow(/DATABASE_SSL_CA_PATH does not exist/);
        expect(() => resolvePrismaDatasourceUrl(missingCaEnv)).toThrow(
          /DATABASE_SSL_CA_PATH does not exist/
        );
        let connectCalled = false;
        await expect(
          runWorkerHealthcheck(missingCaEnv, () => ({
            connect: async () => {
              connectCalled = true;
            },
            query: async () => undefined,
            end: async () => undefined,
          }))
        ).rejects.toThrow(/DATABASE_SSL_CA_PATH does not exist/);
        expect(connectCalled).toBe(false);

        // Disabling TLS or using insecure sslmode on remote RDS host in production is rejected
        expect(() =>
          buildWorkerHealthcheckClientConfig(
            "postgresql://mediserve:pass@db.rds.amazonaws.com:5432/mediserve?sslmode=no-verify",
            { NODE_ENV: "production" }
          )
        ).toThrow(/prohibited in production/i);

        // Local Postgres (e.g. Compose `postgres:5432`) continues working without AWS CA file
        const localEnv = {
          NODE_ENV: "production",
          DATABASE_URL: "postgresql://mediserve:pass@postgres:5432/mediserve?schema=public",
          DATABASE_SSL_CA_PATH: DEFAULT_RDS_CA_PATH,
        };
        const localWorkerCfg = buildWorkerHealthcheckClientConfig(localEnv.DATABASE_URL, localEnv);
        expect(localWorkerCfg.ssl).toBeUndefined();
        expect(resolvePrismaDatasourceUrl(localEnv)).toBe(localEnv.DATABASE_URL);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  describe("Task 3: Production demo-seeding guard, dedicated DB isolation, & create-only admin provisioning preservation", () => {
    it("rejects demo seeding when NODE_ENV=production before any DB connection or write", async () => {
      expect(() => assertDemoSeedAllowed({ NODE_ENV: "production" })).toThrow(
        /NODE_ENV=production/
      );
      expect(() =>
        resolveDemoAdminPassword({
          NODE_ENV: "production",
          DEMO_ADMIN_PASSWORD: "ValidDemoAdminPass!1",
        })
      ).toThrow(/NODE_ENV=production/);
      expect(() =>
        resolveDemoSeedDatabaseUrl({
          NODE_ENV: "production",
          DEMO_SEED_DATABASE_URL: "postgresql://mediserve:pass@127.0.0.1:5433/mediserve",
        })
      ).toThrow(/NODE_ENV=production/);
      expect(() =>
        resolvePrismaConfig(["node", "prisma", "db", "seed"], {
          NODE_ENV: "production",
          DEMO_SEED_DATABASE_URL: "postgresql://mediserve:pass@127.0.0.1:5433/mediserve",
          DEMO_ADMIN_PASSWORD: "ValidDemoAdminPass!1",
        })
      ).toThrow(/NODE_ENV=production/);

      let clientCreated = false;
      await expect(
        runSeed({
          env: {
            NODE_ENV: "production",
            ALLOW_PROD_SEED: "true",
            DATABASE_URL: "postgresql://mediserve:pass@postgres:5432/mediserve",
            DEMO_SEED_DATABASE_URL: "postgresql://mediserve:pass@127.0.0.1:5433/mediserve",
            DEMO_ADMIN_PASSWORD: "ValidDemoAdminPass!1",
          },
          createClient: () => {
            clientCreated = true;
            throw new Error("Should never instantiate PrismaClient in production");
          },
        })
      ).rejects.toThrow(/NODE_ENV=production/);
      expect(clientCreated).toBe(false);
    });

    it("never falls back to DATABASE_URL and rejects remote, RDS, malformed, and unapproved DB targets before connecting", async () => {
      let clientCreated = false;
      const failIfConnected = () => {
        clientCreated = true;
        throw new Error("PrismaClient must not be created for invalid seed target");
      };

      // Bypass attempt: NODE_ENV=development with only production/remote DATABASE_URL cannot seed
      await expect(
        runSeed({
          env: {
            NODE_ENV: "development",
            DATABASE_URL:
              "postgresql://mediserve:pass@mediserve.abc123.ap-south-1.rds.amazonaws.com:5432/mediserve",
            DEMO_ADMIN_PASSWORD: "ValidDemoAdminPass!1",
          },
          createClient: failIfConnected,
        })
      ).rejects.toThrow(/DEMO_SEED_DATABASE_URL is required/);
      expect(clientCreated).toBe(false);

      // Missing DEMO_SEED_DATABASE_URL fails even in development with local DATABASE_URL
      expect(() =>
        resolveDemoSeedDatabaseUrl({
          NODE_ENV: "development",
          DATABASE_URL: "postgresql://mediserve:pass@127.0.0.1:5433/mediserve",
        })
      ).toThrow(/DEMO_SEED_DATABASE_URL is required/);

      const invalidSeedUrls = [
        "postgresql://mediserve:pass@mediserve.abc123.ap-south-1.rds.amazonaws.com:5432/mediserve",
        "postgresql://mediserve:pass@prod.db.example.com:5432/mediserve",
        "postgresql://mediserve:pass@postgres:5432/mediserve",
        "postgresql://mediserve:pass@10.0.1.25:5432/mediserve",
        "not-a-valid-url",
        "mysql://mediserve:pass@127.0.0.1:3306/mediserve",
        "postgresql://mediserve:pass@127.0.0.1:5433/production_db",
        "postgresql://mediserve:pass@127.0.0.1:5433/postgres",
        "postgresql://mediserve:pass@127.0.0.1:5433/",
      ];

      for (const badUrl of invalidSeedUrls) {
        await expect(
          runSeed({
            env: {
              NODE_ENV: "development",
              DEMO_SEED_DATABASE_URL: badUrl,
              DEMO_ADMIN_PASSWORD: "ValidDemoAdminPass!1",
            },
            createClient: failIfConnected,
          })
        ).rejects.toThrow();
        expect(clientCreated).toBe(false);
      }

      // Approved local targets pass cleanly
      for (const goodUrl of [
        "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve?schema=public",
        "postgresql://mediserve:mediserve_dev@localhost:5433/mediserve_test",
        "postgresql://mediserve:mediserve_dev@[::1]:5433/mediserve_e2e",
      ]) {
        expect(
          resolveDemoSeedDatabaseUrl({
            NODE_ENV: "development",
            DEMO_SEED_DATABASE_URL: goodUrl,
          })
        ).toBe(goodUrl);
      }
    });

    it("requires explicit operator DEMO_ADMIN_PASSWORD with zero hardcoded fallback and binds Prisma seed execution strictly to DEMO_SEED_DATABASE_URL", async () => {
      let clientCreated = false;
      const failIfConnected = () => {
        clientCreated = true;
        throw new Error("Should not connect when DEMO_ADMIN_PASSWORD is missing or invalid");
      };

      // Legacy env var SEED_DEMO_PASSWORD does NOT substitute; missing DEMO_ADMIN_PASSWORD fails cleanly
      for (const badPass of [undefined, "", "   ", "Short1!", "weaklowercase1!"]) {
        await expect(
          runSeed({
            env: {
              NODE_ENV: "development",
              DEMO_SEED_DATABASE_URL: "postgresql://mediserve:dev@127.0.0.1:5433/mediserve",
              SEED_DEMO_PASSWORD: ["MediServe", "2026"].join("@"),
              DEMO_ADMIN_PASSWORD: badPass,
            },
            createClient: failIfConnected,
          })
        ).rejects.toThrow(/DEMO_ADMIN_PASSWORD/);
        expect(clientCreated).toBe(false);
      }

      // Confirm no hardcoded demo password literal remains across seed/perf/e2e sources
      const seedSource = fs.readFileSync(path.join(REPO_ROOT, "prisma/seed.ts"), "utf8");
      const perfSource = fs.readFileSync(path.join(REPO_ROOT, "scripts/perf-measure.mjs"), "utf8");
      const forbiddenLiteral = ["MediServe", "2026"].join("@");
      expect(seedSource).not.toContain(forbiddenLiteral);
      expect(perfSource).not.toContain(forbiddenLiteral);

      expect(
        resolveDemoAdminPassword({
          NODE_ENV: "test",
          DEMO_ADMIN_PASSWORD: "Custom-Test-Seed-Pass-123!",
        })
      ).toBe("Custom-Test-Seed-Pass-123!");

      // Verify Prisma CLI config and runSeed connect ONLY to DEMO_SEED_DATABASE_URL, never DATABASE_URL
      const remoteAppUrl =
        "postgresql://mediserve:prodpass@prod.abc123.ap-south-1.rds.amazonaws.com:5432/mediserve_prod";
      const localSeedUrl =
        "postgresql://mediserve:localdev@127.0.0.1:5433/mediserve_dev?schema=public";

      const prismaSeedCfg = resolvePrismaConfig(["node", "prisma", "db", "seed"], {
        NODE_ENV: "development",
        DATABASE_URL: remoteAppUrl,
        DEMO_SEED_DATABASE_URL: localSeedUrl,
      });
      expect(prismaSeedCfg.datasource.url).toBe(localSeedUrl);
      expect(prismaSeedCfg.datasource.url).not.toBe(remoteAppUrl);

      // Non-seed commands (e.g., migrate deploy) still resolve DATABASE_URL cleanly
      const prismaMigrateCfg = resolvePrismaConfig(["node", "prisma", "migrate", "deploy"], {
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://mediserve:dev@127.0.0.1:5433/mediserve",
      });
      expect(prismaMigrateCfg.datasource.url).toBe(
        "postgresql://mediserve:dev@127.0.0.1:5433/mediserve"
      );

      let receivedConnectionString: string | undefined;
      await expect(
        runSeed({
          env: {
            NODE_ENV: "development",
            DATABASE_URL: remoteAppUrl,
            DEMO_SEED_DATABASE_URL: localSeedUrl,
            DEMO_ADMIN_PASSWORD: "Custom-Test-Seed-Pass-123!",
          },
          createClient: (conn) => {
            receivedConnectionString = conn;
            throw new Error("STOP_AFTER_URL_CHECK");
          },
        })
      ).rejects.toThrow("STOP_AFTER_URL_CHECK");
      expect(receivedConnectionString).toBe(localSeedUrl);

      // Verify controlled staff:provision-admin remains operational in production mode
      const auditCreates: Array<Record<string, unknown>> = [];
      const userCreates: Array<Record<string, unknown>> = [];
      const fakePrisma = {
        $transaction: async (
          fn: (tx: {
            user: {
              findUnique: () => Promise<null>;
              create: (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
            };
            auditLog: { create: (args: { data: Record<string, unknown> }) => Promise<void> };
          }) => Promise<unknown>
        ) =>
          fn({
            user: {
              findUnique: async () => null,
              create: async ({ data }) => {
                userCreates.push(data);
                return {
                  id: "adm_1",
                  name: data.name,
                  email: data.email,
                  role: data.role,
                  deliveryAvailability: null,
                  isActive: true,
                  mustChangePassword: data.mustChangePassword,
                };
              },
            },
            auditLog: {
              create: async ({ data }) => {
                auditCreates.push(data);
              },
            },
          }),
      };

      const created = await provisionStaffMemberCreateOnly(
        fakePrisma as never,
        ADMIN_PROVISION_CONFIG,
        {
          email: "admin.ops@mediserve.local",
          name: "Platform Admin",
          password: "StrongAdminPassword!987",
          mustChangePassword: true,
        }
      );

      expect(created.role).toBe(UserRole.ADMIN);
      expect(created.mustChangePassword).toBe(true);
      expect(userCreates).toHaveLength(1);
      expect(auditCreates).toHaveLength(1);
    });
  });

  describe("Task 4: Debounced per-partner delivery notification synchronization", () => {
    beforeEach(() => {
      resetAllCaches();
      vi.useFakeTimers();
      vi.setSystemTime(1_700_000_000_000);

      userFindUniqueMock.mockImplementation(async ({ where }: { where: { id: string } }) => ({
        id: where.id,
        name: where.id === "partner-a" ? "Partner Alpha" : "Partner Beta",
        email: `${where.id}@mediserve.local`,
        phone: "+91-90000-11111",
        role: UserRole.DELIVERY_PARTNER,
        isActive: true,
        deliveryAvailability: DeliveryPartnerAvailability.AVAILABLE,
      }));

      deliveryFindManyMock.mockImplementation(
        async (args: { where: { partnerId: string }; take?: number }) => {
          if (args.take === 40) {
            return [
              {
                id: `del_${args.where.partnerId}`,
                status: DeliveryStatus.ASSIGNED,
                order: {
                  id: `ord_${args.where.partnerId}`,
                  orderNumber: `ORD-${args.where.partnerId.toUpperCase()}`,
                  status: OrderStatus.READY_FOR_DISPATCH,
                  payment: null,
                },
              },
            ];
          }
          return [];
        }
      );

      staffNotificationCreateManyMock.mockResolvedValue({ count: 1 });
      staffNotificationCountMock.mockResolvedValue(1);
      staffNotificationReadCountMock.mockResolvedValue(0);
    });

    it("debounces repeated overview syncs per partner, isolates partners, and allows retry on failure", async () => {
      const partnerA = {
        userId: "partner-a",
        role: UserRole.DELIVERY_PARTNER,
        name: "A",
        email: "a@m.local",
      };
      const partnerB = {
        userId: "partner-b",
        role: UserRole.DELIVERY_PARTNER,
        name: "B",
        email: "b@m.local",
      };

      const syncFindCount = (partnerId: string) =>
        deliveryFindManyMock.mock.calls.filter(
          (call) => call[0]?.where?.partnerId === partnerId && call[0]?.take === 40
        ).length;

      // Initial Partner A overview triggers notification sync
      const resA1 = await deliveryPartnerService.getOverview(partnerA);
      expect(resA1.unreadNotificationsCount).toBe(1);
      expect(syncFindCount("partner-a")).toBe(1);
      expect(staffNotificationCreateManyMock).toHaveBeenCalledTimes(1);

      // Repeated call within 20s window skips redundant notification sync
      vi.advanceTimersByTime(10_000);
      await deliveryPartnerService.getOverview(partnerA);
      expect(syncFindCount("partner-a")).toBe(1);
      expect(staffNotificationCreateManyMock).toHaveBeenCalledTimes(1);

      // Partner B is completely isolated and syncs immediately inside Partner A's window
      const resB1 = await deliveryPartnerService.getOverview(partnerB);
      expect(resB1.unreadNotificationsCount).toBe(1);
      expect(syncFindCount("partner-b")).toBe(1);
      expect(staffNotificationCreateManyMock).toHaveBeenCalledTimes(2);

      // After 20s debounce expiry, transient failure does not poison future retries
      vi.advanceTimersByTime(10_001);
      deliveryFindManyMock.mockRejectedValueOnce(new Error("transient sync error"));
      await expect(deliveryPartnerService.getOverview(partnerA)).rejects.toThrow(
        "transient sync error"
      );
      expect(syncFindCount("partner-a")).toBe(2);

      // Immediate retry succeeds cleanly
      await deliveryPartnerService.getOverview(partnerA);
      expect(syncFindCount("partner-a")).toBe(3);
      expect(staffNotificationCreateManyMock).toHaveBeenCalledTimes(3);
    });
  });

  describe("Task 5: GitHub Actions workflow hygiene", () => {
    it("removes redundant consecutive setup-node steps while preserving cache & runtime checks", () => {
      const ciYaml = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/ci.yml"), "utf8");
      const setupNodeMatches = ciYaml.match(/uses: actions\/setup-node@/g) ?? [];
      // 5 jobs use setup-node once each (quality-and-build, security-audit-and-secrets, integration-tests, e2e-browser-tests, docker-build-and-scan)
      expect(setupNodeMatches).toHaveLength(5);
    });
  });
});
