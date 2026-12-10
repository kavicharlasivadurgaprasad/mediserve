import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

const rawDbUrl = process.env.DATABASE_URL;
if (!rawDbUrl) {
  console.error("DATABASE_URL is required to run integration tests.");
  process.exit(1);
}

let targetDbUrl = rawDbUrl;
if (process.env.CI !== "true") {
  const parsed = new URL(rawDbUrl);
  parsed.pathname = "/mediserve_test";
  targetDbUrl = parsed.toString();

  // Ensure isolated test database exists, has latest migrations, and has synthetic seed baseline
  const defaultDb = parsed.toString().replace("/mediserve_test", "/mediserve");
  const containerCheck = spawnSync(
    "docker",
    [
      "exec",
      "mediserve-postgres",
      "psql",
      "-U",
      parsed.username || "mediserve",
      "-d",
      "mediserve",
      "-tc",
      "SELECT 1 FROM pg_database WHERE datname = 'mediserve_test'",
    ],
    { encoding: "utf8" }
  );

  if (containerCheck.status === 0 && !containerCheck.stdout.includes("1")) {
    spawnSync(
      "docker",
      [
        "exec",
        "mediserve-postgres",
        "psql",
        "-U",
        parsed.username || "mediserve",
        "-d",
        "mediserve",
        "-c",
        "CREATE DATABASE mediserve_test;",
      ],
      { stdio: "inherit" }
    );
  }

  void defaultDb;
  const migrate = spawnSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: targetDbUrl },
    stdio: "inherit",
  });
  if (migrate.status !== 0) {
    process.exit(migrate.status ?? 1);
  }

  const seed = spawnSync("npx", ["prisma", "db", "seed"], {
    env: { ...process.env, DATABASE_URL: targetDbUrl },
    stdio: "inherit",
  });
  if (seed.status !== 0) {
    process.exit(seed.status ?? 1);
  }
}

const vitest = spawnSync("npx", ["vitest", "run", "tests/integration"], {
  env: { ...process.env, DATABASE_URL: targetDbUrl },
  stdio: "inherit",
});

process.exit(vitest.status ?? 1);
