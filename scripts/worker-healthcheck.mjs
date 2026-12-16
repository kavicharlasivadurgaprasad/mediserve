import { pathToFileURL } from "node:url";
import { Client } from "pg";
import { resolvePgTlsConfig } from "../src/lib/db-tls.mjs";

/**
 * Builds the `pg.Client` configuration for the `reservation-worker` container
 * healthcheck using the exact shared TLS/CA verification policy as the main app.
 */
export function buildWorkerHealthcheckClientConfig(rawConnectionString, envInput = process.env) {
  return {
    ...resolvePgTlsConfig(rawConnectionString, envInput),
    connectionTimeoutMillis: 3000,
  };
}

export async function runWorkerHealthcheck(
  envInput = process.env,
  clientFactory = (config) => new Client(config)
) {
  const config = buildWorkerHealthcheckClientConfig(envInput.DATABASE_URL, envInput);
  const client = clientFactory(config);
  await client.connect();
  try {
    await client.query("SELECT 1");
  } finally {
    await client.end().catch(() => {});
  }
}

const isDirectExecution =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runWorkerHealthcheck()
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      const msg = err instanceof Error ? err.message : "Database healthcheck failed";
      console.error(`worker-healthcheck failed: ${msg}`);
      process.exit(1);
    });
}
