import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool, type PoolConfig } from "pg";
import { resolvePgTlsConfig } from "./db-tls.mjs";

const globalForPrisma = globalThis as unknown as {
  pgPoolGlobal: Pool | undefined;
  prismaGlobal: PrismaClient | undefined;
};

function parsePoolMax(envInput: Record<string, string | undefined> = process.env): number {
  const raw = Number(envInput.PG_POOL_MAX ?? "10");
  if (!Number.isFinite(raw) || raw < 2) return 10;
  return Math.min(50, Math.floor(raw));
}

/**
 * Builds a `pg.PoolConfig` with explicit TLS certificate validation for remote/RDS
 * PostgreSQL databases. Strips `sslmode` query overrides before passing to `pg` so
 * `pg-connection-string` cannot discard `rejectUnauthorized: true` or the RDS CA bundle.
 */
export function buildPgPoolConfig(
  rawConnectionString?: string,
  envInput: Record<string, string | undefined> = process.env
): PoolConfig {
  const tlsConfig = resolvePgTlsConfig(rawConnectionString, envInput);

  return {
    ...tlsConfig,
    max: parsePoolMax(envInput),
    min: 0,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    allowExitOnIdle: true,
  };
}

function getOrCreatePool(): Pool {
  if (globalForPrisma.pgPoolGlobal) {
    return globalForPrisma.pgPoolGlobal;
  }

  const pool = new Pool(buildPgPoolConfig());

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.pgPoolGlobal = pool;
  }
  return pool;
}

function createPrismaClient(): PrismaClient {
  const pool = getOrCreatePool();
  const adapter = new PrismaPg(pool);

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma = globalForPrisma.prismaGlobal ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prismaGlobal = prisma;
}
