import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { resolveIntegrationDatabaseTarget } from "../src/lib/seed-config.mjs";

export function runIsolatedIntegration(options = {}) {
  const spawn = options.spawn ?? spawnSync;
  const envInput = options.env ?? process.env;

  // Validate complete local-only integration target BEFORE running Docker, Prisma CLI, or Vitest
  const target = resolveIntegrationDatabaseTarget(envInput);

  if (envInput.CI !== "true") {
    const containerCheck = spawn(
      "docker",
      [
        "exec",
        "mediserve-postgres",
        "psql",
        "-U",
        target.username,
        "-d",
        "mediserve",
        "-tc",
        "SELECT 1 FROM pg_database WHERE datname = 'mediserve_test'",
      ],
      { encoding: "utf8" }
    );

    if (containerCheck.status === 0 && !String(containerCheck.stdout ?? "").includes("1")) {
      const createDb = spawn(
        "docker",
        [
          "exec",
          "mediserve-postgres",
          "psql",
          "-U",
          target.username,
          "-d",
          "mediserve",
          "-c",
          "CREATE DATABASE mediserve_test;",
        ],
        { stdio: "inherit" }
      );
      if (createDb.status !== 0) {
        return createDb.status ?? 1;
      }
    }

    const migrate = spawn("npx", ["prisma", "migrate", "deploy"], {
      env: { ...envInput, DATABASE_URL: target.targetUrl },
      stdio: "inherit",
    });
    if (migrate.status !== 0) {
      return migrate.status ?? 1;
    }

    const ephemeralDemoPassword =
      envInput.DEMO_ADMIN_PASSWORD ?? `${crypto.randomBytes(16).toString("base64url")}Aa1!`;

    const seed = spawn("npx", ["prisma", "db", "seed"], {
      env: {
        ...envInput,
        DATABASE_URL: target.targetUrl,
        DEMO_SEED_DATABASE_URL: target.targetUrl,
        DEMO_ADMIN_PASSWORD: ephemeralDemoPassword,
      },
      stdio: "inherit",
    });
    if (seed.status !== 0) {
      return seed.status ?? 1;
    }
  }

  const vitest = spawn("npx", ["vitest", "run", "tests/integration"], {
    env: { ...envInput, DATABASE_URL: target.targetUrl },
    stdio: "inherit",
  });

  return vitest.status ?? 1;
}

const isDirectExecution =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }

  try {
    const exitCode = runIsolatedIntegration();
    process.exit(exitCode);
  } catch (err) {
    // Log sanitized validation error only; never print credentials or full database URLs
    console.error(
      "Integration test target blocked:",
      err instanceof Error ? err.message : "Invalid integration database target"
    );
    process.exit(1);
  }
}
