import { Prisma, UserRole } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  resolveIntegrationDatabaseTarget,
  validateStrictLocalPostgresUrl,
} from "@/lib/seed-config.mjs";
import { SeedOwnershipError, runSeed } from "../../prisma/seed";
import { runIsolatedIntegration } from "../../scripts/run-isolated-integration.mjs";

function makeFakeSeedPrisma(overrides?: {
  usersByEmail?: Record<
    string,
    {
      id: string;
      role: UserRole;
      isActive: boolean;
      isSeedManaged: boolean;
      passwordHash?: string;
    } | null
  >;
}) {
  const calls = {
    userUpdates: [] as Array<{ where: unknown; data: Record<string, unknown> }>,
    userCreates: [] as Array<{ data: Record<string, unknown> }>,
    categoryUpserts: 0,
    disconnected: false,
  };

  const usersByEmail = overrides?.usersByEmail ?? {};
  const client = {
    $transaction: vi.fn(
      async (
        fn: (tx: typeof client) => Promise<unknown>,
        txOpts?: { isolationLevel?: unknown }
      ) => {
        expect(txOpts?.isolationLevel).toBe(Prisma.TransactionIsolationLevel.Serializable);
        return fn(client);
      }
    ),
    user: {
      findUnique: vi.fn(async ({ where }: { where: { email: string } }) => {
        const record = usersByEmail[where.email] ?? null;
        if (!record) return null;
        return {
          id: record.id,
          role: record.role,
          isActive: record.isActive,
          isSeedManaged: record.isSeedManaged,
        };
      }),
      update: vi.fn(async (args: { where: unknown; data: Record<string, unknown> }) => {
        calls.userUpdates.push(args);
        const existing = Object.values(usersByEmail).find(
          (u) => u && u.id === (args.where as { id: string }).id
        );
        return {
          id: (args.where as { id: string }).id,
          role: existing?.role ?? UserRole.CUSTOMER,
          ...args.data,
        };
      }),
      create: vi.fn(async (args: { data: Record<string, unknown> }) => {
        calls.userCreates.push(args);
        return {
          id: `created_${calls.userCreates.length}`,
          role: args.data.role,
          ...args.data,
        };
      }),
      count: vi.fn(async () => 4),
    },
    category: {
      upsert: vi.fn(async ({ create }: { create: { slug: string } }) => {
        calls.categoryUpserts += 1;
        return { id: `cat_${create.slug}` };
      }),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    medicine: {
      upsert: vi.fn(async ({ create }: { create: { slug: string } }) => ({
        id: `med_${create.slug}`,
      })),
    },
    inventoryBatch: {
      upsert: vi.fn(async () => ({ id: "batch_1" })),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    medicineImage: {
      deleteMany: vi.fn(async () => ({ count: 0 })),
      createMany: vi.fn(async () => ({ count: 2 })),
    },
    cart: {
      upsert: vi.fn(async () => ({ id: "cart_1" })),
    },
    address: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async () => ({ id: "addr_1" })),
    },
    $disconnect: vi.fn(async () => {
      calls.disconnected = true;
    }),
  };

  return { client, calls };
}

describe("Batch 2 Review #5: Integration DB Guard & Seed User Account Protection", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Task 1: Block remote integration migrations before Prisma CLI execution", () => {
    it("rejects RDS, remote hosts, public/private IPs, bypass representations, unapproved DBs, and malformed URLs before spawning any CLI", () => {
      const secretToken = "SuperSecretPgPass987!";
      const rejectedInputs = [
        `postgresql://mediserve:${secretToken}@mediserve.abc123.ap-south-1.rds.amazonaws.com:5432/mediserve`,
        `postgresql://mediserve:${secretToken}@mediserve.abc123.ap-south-1.rds.amazonaws.com:5432/mediserve_test`,
        `postgresql://mediserve:${secretToken}@db.internal.company.com:5432/mediserve_test`,
        `postgresql://mediserve:${secretToken}@postgres:5432/mediserve_test`,
        `postgresql://mediserve:${secretToken}@203.0.113.10:5433/mediserve_test`,
        `postgresql://mediserve:${secretToken}@10.0.1.25:5433/mediserve_test`,
        // IPv4/IPv6 bypass representations & host-override query parameters
        `postgresql://mediserve:${secretToken}@0177.0.0.1:5433/mediserve_test`,
        `postgresql://mediserve:${secretToken}@2130706433:5433/mediserve_test`,
        `postgresql://mediserve:${secretToken}@127.1:5433/mediserve_test`,
        `postgresql://mediserve:${secretToken}@127.0.0.2:5433/mediserve_test`,
        `postgresql://mediserve:${secretToken}@[::ffff:127.0.0.1]:5433/mediserve_test`,
        `postgresql://mediserve:${secretToken}@[0:0:0:0:0:0:0:1]:5433/mediserve_test`,
        `postgresql://mediserve:${secretToken}@localhost.:5433/mediserve_test`,
        `postgresql://mediserve:${secretToken}@127.0.0.1:5433,evil.com:5432/mediserve_test`,
        `postgresql://mediserve:${secretToken}@127.0.0.1:5433/mediserve_test?host=evil.rds.amazonaws.com`,
        `postgresql://mediserve:${secretToken}@127.0.0.1:5433/mediserve_test?hostaddr=203.0.113.10`,
        `postgresql://mediserve:${secretToken}@127.0.0.1:5433/mediserve_test?sslmode=disable`,
        // Unapproved database names
        `postgresql://mediserve:${secretToken}@127.0.0.1:5433/production_db`,
        `postgresql://mediserve:${secretToken}@127.0.0.1:5433/postgres`,
        `postgresql://mediserve:${secretToken}@127.0.0.1:5433/mediserve_e2e`,
        `postgresql://mediserve:${secretToken}@127.0.0.1:5433/`,
        // Malformed / ambiguous / missing credentials / protocol
        `not-a-valid-url`,
        `http://mediserve:${secretToken}@127.0.0.1:5433/mediserve_test`,
        `postgresql://mediserve@127.0.0.1:5433/mediserve_test`,
        `postgresql://u@p:${secretToken}@127.0.0.1:5433/mediserve_test`,
        `postgresql://mediserve:${secretToken}@127.0.0.1:05433/mediserve_test`,
        `postgresql://mediserve:${secretToken}@127.0.0.1:5433/mediserve_test#frag`,
        `postgresql://mediserve:${secretToken}@127.0.0.1:5433/mediserve_test `,
      ];

      for (const badUrl of rejectedInputs) {
        const spawnSpy = vi.fn();
        let thrownMessage = "";
        try {
          runIsolatedIntegration({
            env: { DATABASE_URL: badUrl },
            spawn: spawnSpy,
          });
        } catch (err) {
          thrownMessage = err instanceof Error ? err.message : String(err);
        }

        expect(thrownMessage, `Expected rejection for ${badUrl}`).not.toBe("");
        // Must NEVER spawn docker, prisma migrate, prisma db seed, or vitest
        expect(spawnSpy).not.toHaveBeenCalled();
        // Must NEVER leak credentials or full database URL into error message
        expect(thrownMessage).not.toContain(secretToken);
        expect(thrownMessage).not.toContain(badUrl);
      }

      // Explicitly provided INTEGRATION_DATABASE_URL rejects non-mediserve_test targets before spawning
      const spawnSpy2 = vi.fn();
      expect(() =>
        runIsolatedIntegration({
          env: {
            INTEGRATION_DATABASE_URL: `postgresql://mediserve:${secretToken}@127.0.0.1:5433/mediserve`,
          },
          spawn: spawnSpy2,
        })
      ).toThrow(/unapproved database target/i);
      expect(spawnSpy2).not.toHaveBeenCalled();

      // Reject NODE_ENV=production before spawning
      const spawnSpy3 = vi.fn();
      expect(() =>
        runIsolatedIntegration({
          env: {
            NODE_ENV: "production",
            DATABASE_URL: "postgresql://mediserve:localpass@127.0.0.1:5433/mediserve",
          },
          spawn: spawnSpy3,
        })
      ).toThrow(/NODE_ENV=production/i);
      expect(spawnSpy3).not.toHaveBeenCalled();
    });

    it("accepts valid configured local integration targets and preserves exact CLI invocation order", () => {
      // Valid local DATABASE_URL constructs isolated /mediserve_test target cleanly
      const recordedCalls: Array<{
        cmd: string;
        args: readonly string[];
        dbUrl?: string;
        seedUrl?: string;
      }> = [];

      const exitCode = runIsolatedIntegration({
        env: {
          NODE_ENV: "test",
          DATABASE_URL:
            "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve?schema=public",
        },
        spawn: (cmd, args, opts) => {
          recordedCalls.push({
            cmd,
            args,
            dbUrl: opts?.env?.DATABASE_URL,
            seedUrl: opts?.env?.DEMO_SEED_DATABASE_URL,
          });
          if (cmd === "docker") {
            return { status: 0, stdout: "1\n" };
          }
          return { status: 0 };
        },
      });

      expect(exitCode).toBe(0);
      expect(recordedCalls.map((c) => `${c.cmd} ${c.args.slice(0, 3).join(" ")}`)).toEqual([
        "docker exec mediserve-postgres psql",
        "npx prisma migrate deploy",
        "npx prisma db seed",
        "npx vitest run tests/integration",
      ]);

      expect(recordedCalls[1]?.dbUrl).toBe(
        "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve_test?schema=public"
      );
      expect(recordedCalls[2]?.seedUrl).toBe(
        "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve_test?schema=public"
      );
      expect(recordedCalls[3]?.dbUrl).toBe(
        "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve_test?schema=public"
      );

      // Valid CI target on loopback /mediserve_test runs Vitest against exact validated URL
      const ciTarget = resolveIntegrationDatabaseTarget({
        CI: "true",
        DATABASE_URL:
          "postgresql://mediserve_ci:ci_secret@127.0.0.1:5433/mediserve_test?schema=public",
      });
      expect(ciTarget.database).toBe("mediserve_test");
      expect(ciTarget.host).toBe("127.0.0.1");

      // Valid explicit IPv6 [::1] target passes strict validation
      const ipv6Check = validateStrictLocalPostgresUrl(
        "postgresql://mediserve:mediserve_dev@[::1]:5433/mediserve_test",
        {
          envName: "INTEGRATION_DATABASE_URL",
          allowedDatabases: new Set(["mediserve_test"]),
        }
      );
      expect(ipv6Check.host).toBe("::1");
      expect(ipv6Check.database).toBe("mediserve_test");
    });
  });

  describe("Task 2: Protect existing user accounts with explicit seed-ownership checks", () => {
    const validSeedEnv = {
      NODE_ENV: "development",
      DEMO_SEED_DATABASE_URL: "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve",
      DEMO_ADMIN_PASSWORD: "OperatorLocalDemoPass#2026",
    };

    it("fails closed before any DB writes when a matching email lacks isSeedManaged=true ownership", async () => {
      const { client, calls } = makeFakeSeedPrisma({
        usersByEmail: {
          "patient.demo@mediserve.local": {
            id: "user_real_1",
            role: UserRole.CUSTOMER,
            isActive: false,
            isSeedManaged: false,
          },
        },
      });

      let thrownMsg = "";
      try {
        await runSeed({
          env: validSeedEnv,
          createClient: () => client as never,
        });
      } catch (err) {
        thrownMsg = err instanceof Error ? err.message : String(err);
      }

      expect(thrownMsg).toMatch(/explicit seed ownership \(isSeedManaged=true\)/i);
      expect(thrownMsg).not.toContain("OperatorLocalDemoPass#2026");
      expect(calls.categoryUpserts).toBe(0);
      expect(calls.userUpdates).toHaveLength(0);
      expect(calls.userCreates).toHaveLength(0);
      expect(calls.disconnected).toBe(true);
    });

    it("never modifies an existing account when role mismatches even if marked seed-managed", async () => {
      const { client, calls } = makeFakeSeedPrisma({
        usersByEmail: {
          "patient.demo@mediserve.local": {
            id: "user_admin_mismatch",
            role: UserRole.ADMIN,
            isActive: true,
            isSeedManaged: true,
          },
        },
      });

      await expect(
        runSeed({
          env: validSeedEnv,
          createClient: () => client as never,
        })
      ).rejects.toThrow(/matching role \(CUSTOMER\)/i);

      expect(calls.categoryUpserts).toBe(0);
      expect(calls.userUpdates).toHaveLength(0);
      expect(calls.userCreates).toHaveLength(0);
      expect(calls.disconnected).toBe(true);
    });

    it("creates new synthetic accounts with isSeedManaged=true and safely updates only verified seed-owned accounts", async () => {
      const { client, calls } = makeFakeSeedPrisma({
        usersByEmail: {
          // patient.demo already exists as verified seed-managed CUSTOMER
          "patient.demo@mediserve.local": {
            id: "seed_cust_1",
            role: UserRole.CUSTOMER,
            isActive: true,
            isSeedManaged: true,
          },
          // pharmacist, admin, delivery do not exist yet -> created with isSeedManaged=true
        },
      });

      await runSeed({
        env: validSeedEnv,
        createClient: () => client as never,
      });

      expect(calls.categoryUpserts).toBe(8);
      // Only patient.demo updated, preserving role and ownership
      expect(calls.userUpdates).toHaveLength(1);
      expect(calls.userUpdates[0]?.where).toEqual({ id: "seed_cust_1" });
      expect(calls.userUpdates[0]?.data.role).toBeUndefined();
      expect(calls.userUpdates[0]?.data.isSeedManaged).toBeUndefined();
      expect(typeof calls.userUpdates[0]?.data.passwordHash).toBe("string");

      // Remaining 3 accounts created explicitly marked isSeedManaged: true
      expect(calls.userCreates).toHaveLength(3);
      for (const created of calls.userCreates) {
        expect(created.data.isSeedManaged).toBe(true);
      }
      expect(calls.disconnected).toBe(true);
    });

    it("retries bounded Serializable conflicts (P2034) and re-runs ownership preflight inside the fresh transaction", async () => {
      const { client } = makeFakeSeedPrisma();
      let attempts = 0;

      client.$transaction = vi.fn(async (fn: (tx: typeof client) => Promise<unknown>) => {
        attempts += 1;
        if (attempts === 1) {
          throw { code: "P2034", message: "could not serialize access due to concurrent update" };
        }
        // On retry attempt #2, simulate that the concurrent tx created an unowned matching user
        (client.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
          id: "concurrent_user",
          role: UserRole.CUSTOMER,
          isActive: true,
          isSeedManaged: false,
        });
        return fn(client);
      }) as typeof client.$transaction;

      await expect(
        runSeed({
          env: validSeedEnv,
          createClient: () => client as never,
        })
      ).rejects.toThrow(SeedOwnershipError);
      expect(attempts).toBe(2);
    });

    it("does not retry P2002 unique-constraint conflicts and converts them to a clean fail-closed error", async () => {
      const { client } = makeFakeSeedPrisma();
      let attempts = 0;

      client.$transaction = vi.fn(async () => {
        attempts += 1;
        throw { code: "P2002", message: "Unique constraint failed on the fields: (`email`)" };
      }) as typeof client.$transaction;

      await expect(
        runSeed({
          env: validSeedEnv,
          createClient: () => client as never,
        })
      ).rejects.toThrow(/Seed aborted and rolled back/);
      expect(attempts).toBe(1);
    });
  });
});
