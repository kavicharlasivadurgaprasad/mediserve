import fs from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool, type PoolConfig } from "pg";

const LOCAL_DB_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "postgres"]);
const INSECURE_SSL_MODES = new Set(["no-verify", "allow", "prefer"]);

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
  const baseConnectionString =
    rawConnectionString ??
    envInput.DATABASE_URL ??
    "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve?schema=public";

  const isProd = envInput.NODE_ENV === "production";
  const envSslMode = envInput.DATABASE_SSL_MODE?.trim().toLowerCase();
  const caPath = envInput.DATABASE_SSL_CA_PATH?.trim();

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(baseConnectionString);
  } catch {
    parsedUrl = null;
  }

  const hostname = parsedUrl?.hostname.replace(/^\[(.+)\]$/, "$1").toLowerCase() ?? "";
  const isLocalHost = LOCAL_DB_HOSTS.has(hostname);
  const urlSslMode = parsedUrl?.searchParams.get("sslmode")?.trim().toLowerCase();

  if (isProd && urlSslMode && INSECURE_SSL_MODES.has(urlSslMode)) {
    throw new Error(
      `Insecure PostgreSQL sslmode "${urlSslMode}" is prohibited in production; use verify-full.`
    );
  }

  const explicitlyDisabled = urlSslMode === "disable" || envSslMode === "disable";
  if (explicitlyDisabled && isProd && !isLocalHost) {
    throw new Error(
      `PostgreSQL TLS cannot be disabled for non-local database host "${hostname}" in production.`
    );
  }

  const shouldUseTls =
    !explicitlyDisabled &&
    (urlSslMode === "verify-full" ||
      urlSslMode === "require" ||
      envSslMode === "verify-full" ||
      Boolean(caPath) ||
      (isProd && !isLocalHost));

  let connectionString = baseConnectionString;
  let ssl: PoolConfig["ssl"] = undefined;

  if (shouldUseTls) {
    let ca: string | undefined;
    if (caPath) {
      if (!fs.existsSync(caPath)) {
        throw new Error(`DATABASE_SSL_CA_PATH does not exist: ${caPath}`);
      }
      ca = fs.readFileSync(caPath, "utf8");
      if (!ca.trim()) {
        throw new Error(`DATABASE_SSL_CA_PATH is empty: ${caPath}`);
      }
    }

    if (parsedUrl) {
      parsedUrl.searchParams.delete("sslmode");
      parsedUrl.searchParams.delete("sslrootcert");
      parsedUrl.searchParams.delete("sslcert");
      parsedUrl.searchParams.delete("sslkey");
      connectionString = parsedUrl.toString();
    }

    ssl = {
      rejectUnauthorized: true,
      ...(ca ? { ca } : {}),
    };
  }

  return {
    connectionString,
    ...(ssl ? { ssl } : {}),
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
