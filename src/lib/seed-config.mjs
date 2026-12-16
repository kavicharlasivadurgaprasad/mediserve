export const APPROVED_DEMO_SEED_HOSTS = ["127.0.0.1", "localhost", "::1"];
export const APPROVED_DEMO_SEED_DATABASES = [
  "mediserve",
  "mediserve_dev",
  "mediserve_test",
  "mediserve_e2e",
];
export const APPROVED_INTEGRATION_SOURCE_DATABASES = [
  "mediserve",
  "mediserve_dev",
  "mediserve_test",
];
export const APPROVED_INTEGRATION_TARGET_DATABASES = ["mediserve_test"];

const APPROVED_HOST_SET = new Set(APPROVED_DEMO_SEED_HOSTS);
const APPROVED_DEMO_DB_SET = new Set(APPROVED_DEMO_SEED_DATABASES);
const APPROVED_INTEGRATION_SOURCE_DB_SET = new Set(APPROVED_INTEGRATION_SOURCE_DATABASES);
const APPROVED_INTEGRATION_TARGET_DB_SET = new Set(APPROVED_INTEGRATION_TARGET_DATABASES);

const POSTGRES_URI_PATTERN = /^(postgresql|postgres):\/\/([^/?#]+)(\/[^?#]*)?(\?[^#]*)?$/;

function decodeComponentStrict(rawValue, fieldName, envName) {
  try {
    const decoded = decodeURIComponent(rawValue);
    if (!decoded || /[\x00-\x1F\x7F\s]/.test(decoded)) {
      throw new Error("empty or control characters");
    }
    return decoded;
  } catch {
    throw new Error(`${envName} contains invalid ${fieldName}.`);
  }
}

function parseAuthorityStrict(authority, envName, allowedHosts) {
  if (authority.includes(",")) {
    throw new Error(`${envName} must specify a single local host (multi-host URIs are rejected).`);
  }

  const atCount = (authority.match(/@/g) ?? []).length;
  if (atCount !== 1) {
    throw new Error(
      `${envName} must include unambiguous user:password@host[:port] credentials with no unencoded '@' characters.`
    );
  }

  const atIndex = authority.indexOf("@");
  const credsPart = authority.slice(0, atIndex);
  const hostPortPart = authority.slice(atIndex + 1);

  const colonIndex = credsPart.indexOf(":");
  if (colonIndex <= 0 || colonIndex >= credsPart.length - 1) {
    throw new Error(
      `${envName} must specify non-empty database username and password credentials.`
    );
  }

  const username = decodeComponentStrict(credsPart.slice(0, colonIndex), "username", envName);
  decodeComponentStrict(credsPart.slice(colonIndex + 1), "password", envName);

  let host;
  let portPart = "";
  if (hostPortPart.startsWith("[")) {
    const closeIdx = hostPortPart.indexOf("]");
    if (closeIdx <= 1) {
      throw new Error(`${envName} contains malformed IPv6 host syntax.`);
    }
    host = hostPortPart.slice(1, closeIdx).toLowerCase();
    const remainder = hostPortPart.slice(closeIdx + 1);
    if (remainder.length > 0) {
      if (!remainder.startsWith(":")) {
        throw new Error(`${envName} contains invalid host/port delimiter.`);
      }
      portPart = remainder.slice(1);
    }
    if (host !== "::1") {
      throw new Error(
        `Refusing non-loopback or non-canonical IPv6 host in ${envName}. Permitted local hosts: ${APPROVED_DEMO_SEED_HOSTS.join(", ")}.`
      );
    }
  } else {
    const portMatches = hostPortPart.match(/:/g) ?? [];
    if (portMatches.length > 1) {
      throw new Error(`${envName} contains malformed host/port specification.`);
    }
    if (portMatches.length === 1) {
      const idx = hostPortPart.indexOf(":");
      host = hostPortPart.slice(0, idx).toLowerCase();
      portPart = hostPortPart.slice(idx + 1);
    } else {
      host = hostPortPart.toLowerCase();
    }

    if (host === "::1") {
      throw new Error(`${envName} must enclose IPv6 host ::1 in brackets ([::1]).`);
    }
  }

  if (!host || !allowedHosts.has(host)) {
    throw new Error(
      `Refusing non-local or unapproved host in ${envName}. Permitted local hosts: ${Array.from(allowedHosts).join(", ")}.`
    );
  }

  if (portPart !== "") {
    if (!/^[1-9]\d{0,4}$/.test(portPart)) {
      throw new Error(`${envName} contains an invalid TCP port number.`);
    }
    const portNum = Number(portPart);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error(`${envName} TCP port must be between 1 and 65535.`);
    }
  }

  return { username, host, port: portPart };
}

/**
 * Validates a PostgreSQL connection URL strictly against local loopback hosts,
 * approved database names, credentials, port, protocol, and query parameters.
 * Error messages intentionally omit full URLs and credentials.
 */
export function validateStrictLocalPostgresUrl(rawUrl, options) {
  const { envName, allowedHosts = APPROVED_HOST_SET, allowedDatabases } = options;

  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    throw new Error(`${envName} is required.`);
  }

  if (
    rawUrl !== rawUrl.trim() ||
    /\s/.test(rawUrl) ||
    /[\x00-\x1F\x7F]/.test(rawUrl) ||
    rawUrl.includes("\\") ||
    rawUrl.includes("#")
  ) {
    throw new Error(`${envName} contains forbidden whitespace, control characters, or fragments.`);
  }

  const uriMatch = rawUrl.match(POSTGRES_URI_PATTERN);
  if (!uriMatch) {
    throw new Error(
      `${envName} must be a canonical lowercase postgresql:// or postgres:// connection URL.`
    );
  }

  const authority = uriMatch[2];
  const parsedAuthority = parseAuthorityStrict(authority, envName, allowedHosts);

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`${envName} could not be parsed as a valid PostgreSQL connection URL.`);
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new Error(`${envName} must use the postgresql:// or postgres:// protocol.`);
  }

  if (parsed.hash !== "") {
    throw new Error(`${envName} must not include a URL fragment.`);
  }

  const parsedHost = parsed.hostname.replace(/^\[(.+)\]$/, "$1").toLowerCase();
  if (parsedHost !== parsedAuthority.host || !allowedHosts.has(parsedHost)) {
    throw new Error(
      `Refusing non-local or unapproved host in ${envName}. Permitted local hosts: ${Array.from(allowedHosts).join(", ")}.`
    );
  }

  if (!parsed.pathname || parsed.pathname === "/" || !parsed.pathname.startsWith("/")) {
    throw new Error(`${envName} must specify an explicit approved database name.`);
  }

  const dbName = parsed.pathname.slice(1);
  if (!dbName || dbName.includes("/") || dbName.includes("%") || !allowedDatabases.has(dbName)) {
    throw new Error(
      `Refusing unapproved database target in ${envName}. Approved databases: ${Array.from(allowedDatabases).join(", ")}.`
    );
  }

  for (const [key, value] of parsed.searchParams.entries()) {
    if (key.toLowerCase() !== "schema") {
      throw new Error(
        `Unsupported query parameter "${key}" in ${envName}; only schema=public is permitted.`
      );
    }
    if (value !== "public" || parsed.searchParams.getAll(key).length !== 1) {
      throw new Error(`Invalid schema parameter in ${envName}; only schema=public is permitted.`);
    }
  }

  return {
    url: rawUrl,
    username: parsedAuthority.username,
    host: parsedAuthority.host,
    port: parsedAuthority.port || "5432",
    database: dbName,
    parsedUrl: parsed,
  };
}

/**
 * Returns true when Prisma CLI is executing `prisma db seed`.
 */
export function isPrismaDbSeedCommand(argv = process.argv) {
  for (let i = 0; i < argv.length - 1; i += 1) {
    if (argv[i] === "db" && argv[i + 1] === "seed") {
      return true;
    }
  }
  return false;
}

/**
 * Unconditionally blocks demo/synthetic seeding when NODE_ENV=production.
 */
export function assertDemoSeedAllowed(envInput = process.env) {
  if (envInput.NODE_ENV?.trim().toLowerCase() === "production") {
    throw new Error(
      "Refusing to seed synthetic demo accounts while NODE_ENV=production. Use `npm run staff:provision-admin` for production administrator setup."
    );
  }
}

/**
 * Validates and returns the dedicated local-only demo seed PostgreSQL URL from
 * `DEMO_SEED_DATABASE_URL`. Never falls back to `DATABASE_URL` or defaults, and rejects
 * remote/RDS hosts and unapproved database names before any connection is opened.
 */
export function resolveDemoSeedDatabaseUrl(envInput = process.env) {
  assertDemoSeedAllowed(envInput);

  const rawUrl = envInput.DEMO_SEED_DATABASE_URL;
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    throw new Error(
      "DEMO_SEED_DATABASE_URL is required for demo seeding (DATABASE_URL is never used as a fallback). Set DEMO_SEED_DATABASE_URL to an approved local development PostgreSQL URL."
    );
  }

  return validateStrictLocalPostgresUrl(rawUrl, {
    envName: "DEMO_SEED_DATABASE_URL",
    allowedHosts: APPROVED_HOST_SET,
    allowedDatabases: APPROVED_DEMO_DB_SET,
  }).url;
}

/**
 * Resolves and validates the isolated local integration PostgreSQL target BEFORE any
 * Docker, Prisma migrate/generate/seed, or Vitest execution.
 * Never preserves an untrusted host from `DATABASE_URL` when switching to `mediserve_test`.
 */
export function resolveIntegrationDatabaseTarget(envInput = process.env) {
  if (envInput.NODE_ENV?.trim().toLowerCase() === "production") {
    throw new Error(
      "Refusing to run isolated integration migrations or tests while NODE_ENV=production."
    );
  }

  const explicitIntegrationUrl = envInput.INTEGRATION_DATABASE_URL;
  if (typeof explicitIntegrationUrl === "string" && explicitIntegrationUrl.trim().length > 0) {
    const validated = validateStrictLocalPostgresUrl(explicitIntegrationUrl, {
      envName: "INTEGRATION_DATABASE_URL",
      allowedHosts: APPROVED_HOST_SET,
      allowedDatabases: APPROVED_INTEGRATION_TARGET_DB_SET,
    });
    return {
      source: "INTEGRATION_DATABASE_URL",
      targetUrl: validated.url,
      username: validated.username,
      host: validated.host,
      port: validated.port,
      database: validated.database,
    };
  }

  const rawDbUrl = envInput.DATABASE_URL;
  if (typeof rawDbUrl !== "string" || rawDbUrl.trim().length === 0) {
    throw new Error(
      "INTEGRATION_DATABASE_URL or a local DATABASE_URL is required to run isolated integration tests."
    );
  }

  if (envInput.CI === "true") {
    const validatedCi = validateStrictLocalPostgresUrl(rawDbUrl, {
      envName: "DATABASE_URL",
      allowedHosts: APPROVED_HOST_SET,
      allowedDatabases: APPROVED_INTEGRATION_TARGET_DB_SET,
    });
    return {
      source: "CI_DATABASE_URL",
      targetUrl: validatedCi.url,
      username: validatedCi.username,
      host: validatedCi.host,
      port: validatedCi.port,
      database: validatedCi.database,
    };
  }

  // First validate the source DATABASE_URL strictly before constructing /mediserve_test
  const validatedSource = validateStrictLocalPostgresUrl(rawDbUrl, {
    envName: "DATABASE_URL",
    allowedHosts: APPROVED_HOST_SET,
    allowedDatabases: APPROVED_INTEGRATION_SOURCE_DB_SET,
  });

  const rewritten = new URL(validatedSource.url);
  rewritten.pathname = "/mediserve_test";
  const validatedTarget = validateStrictLocalPostgresUrl(rewritten.toString(), {
    envName: "INTEGRATION_DATABASE_URL",
    allowedHosts: APPROVED_HOST_SET,
    allowedDatabases: APPROVED_INTEGRATION_TARGET_DB_SET,
  });

  return {
    source: "LOCAL_DATABASE_URL",
    targetUrl: validatedTarget.url,
    username: validatedTarget.username,
    host: validatedTarget.host,
    port: validatedTarget.port,
    database: validatedTarget.database,
  };
}

/**
 * Validates the operator-supplied `DEMO_ADMIN_PASSWORD` with zero hardcoded fallback.
 */
export function resolveDemoAdminPassword(envInput = process.env) {
  assertDemoSeedAllowed(envInput);

  const raw = envInput.DEMO_ADMIN_PASSWORD;
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new Error(
      "DEMO_ADMIN_PASSWORD is required for demo seeding (no hardcoded default password exists)."
    );
  }

  if (raw.length < 12 || raw.length > 128) {
    throw new Error("DEMO_ADMIN_PASSWORD must be between 12 and 128 characters.");
  }

  if (!/[A-Z]/.test(raw) || !/[a-z]/.test(raw) || !/[0-9]/.test(raw) || !/[^A-Za-z0-9]/.test(raw)) {
    throw new Error(
      "DEMO_ADMIN_PASSWORD must contain at least one uppercase letter, lowercase letter, digit, and symbol."
    );
  }

  return raw;
}
