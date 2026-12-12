import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  pgPoolGlobal: Pool | undefined;
  prismaGlobal: PrismaClient | undefined;
};

function parsePoolMax(): number {
  const raw = Number(process.env.PG_POOL_MAX ?? "10");
  if (!Number.isFinite(raw) || raw < 2) return 10;
  return Math.min(50, Math.floor(raw));
}

function getOrCreatePool(): Pool {
  if (globalForPrisma.pgPoolGlobal) {
    return globalForPrisma.pgPoolGlobal;
  }

  const connectionString =
    process.env.DATABASE_URL ??
    "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve?schema=public";

  const pool = new Pool({
    connectionString,
    max: parsePoolMax(),
    min: 0,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    allowExitOnIdle: true,
  });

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
