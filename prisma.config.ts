import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "prisma/config";
import { resolvePrismaDatasourceUrl } from "./src/lib/db-tls.mjs";
import {
  assertDemoSeedAllowed,
  isPrismaDbSeedCommand,
  resolveDemoSeedDatabaseUrl,
} from "./src/lib/seed-config.mjs";

const envPath = path.resolve(process.cwd(), ".env");
if (isPrismaDbSeedCommand(process.argv)) {
  assertDemoSeedAllowed(process.env);
}
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

export function resolvePrismaConfig(
  argv: string[] = process.argv,
  envInput: Record<string, string | undefined> = process.env
) {
  const isSeed = isPrismaDbSeedCommand(argv);
  const url = isSeed ? resolveDemoSeedDatabaseUrl(envInput) : resolvePrismaDatasourceUrl(envInput);

  return {
    schema: "prisma/schema.prisma",
    migrations: {
      path: "prisma/migrations",
      seed: "tsx prisma/seed.ts",
    },
    datasource: {
      url,
    },
  };
}

export default defineConfig(resolvePrismaConfig());
