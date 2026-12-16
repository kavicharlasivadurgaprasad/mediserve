import fs from "node:fs";

export const DEFAULT_LOCAL_DB_URL =
  "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve?schema=public";
export const DEFAULT_RDS_CA_PATH = "/etc/ssl/rds/aws-rds-global-bundle.pem";

const LOCAL_DB_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "postgres"]);
const INSECURE_SSL_MODES = new Set(["no-verify", "allow", "prefer"]);

/**
 * Resolves fail-closed PostgreSQL TLS settings for `pg` (`Pool` and `Client`).
 * Strips `sslmode` / `sslrootcert` query parameters from `pg`'s connectionString so
 * `pg-connection-string` cannot silently discard `rejectUnauthorized: true` or the CA bundle.
 */
export function resolvePgTlsConfig(rawConnectionString, envInput = process.env) {
  const baseConnectionString = rawConnectionString ?? envInput.DATABASE_URL ?? DEFAULT_LOCAL_DB_URL;

  const isProd = envInput.NODE_ENV === "production";
  const envSslMode = envInput.DATABASE_SSL_MODE?.trim().toLowerCase();
  const caPath = envInput.DATABASE_SSL_CA_PATH?.trim();

  let parsedUrl = null;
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

  if (isProd && envSslMode && INSECURE_SSL_MODES.has(envSslMode)) {
    throw new Error(
      `Insecure DATABASE_SSL_MODE "${envSslMode}" is prohibited in production; use verify-full.`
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
      (Boolean(caPath) && !isLocalHost) ||
      (isProd && !isLocalHost));

  let connectionString = baseConnectionString;
  let ssl = undefined;

  if (shouldUseTls) {
    let ca = undefined;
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
  };
}

/**
 * Resolves the Prisma CLI datasource URL (`prisma.config.ts`) with equivalent RDS
 * certificate verification query parameters (`sslmode=verify-full` & `sslrootcert`).
 */
export function resolvePrismaDatasourceUrl(envInput = process.env) {
  const baseConnectionString = envInput.DATABASE_URL ?? DEFAULT_LOCAL_DB_URL;
  const resolved = resolvePgTlsConfig(baseConnectionString, envInput);
  if (!resolved.ssl) {
    return baseConnectionString;
  }

  const parsed = new URL(baseConnectionString);
  parsed.searchParams.set("sslmode", "verify-full");
  const caPath = envInput.DATABASE_SSL_CA_PATH?.trim();
  if (caPath) {
    parsed.searchParams.set("sslrootcert", caPath);
  }
  return parsed.toString();
}
