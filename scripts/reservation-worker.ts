import fs from "node:fs";
import path from "node:path";
import { Pool, type PoolClient } from "pg";
import { prisma } from "@/lib/db";
import { checkoutServerService } from "@/services/checkout.server";

const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

const SWEEP_LOCK_KEY = 88_421_001;
const DEFAULT_INTERVAL_SECONDS = 60;

function resolveIntervalMs(): number {
  const raw = Number(process.env.EXPIRATION_SWEEP_INTERVAL_SECONDS ?? DEFAULT_INTERVAL_SECONDS);
  if (!Number.isFinite(raw) || raw < 10) return DEFAULT_INTERVAL_SECONDS * 1000;
  return Math.min(3600, Math.floor(raw)) * 1000;
}

const lockPool = new Pool({
  connectionString:
    process.env.DATABASE_URL ??
    "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve?schema=public",
  max: 1,
  min: 0,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  allowExitOnIdle: true,
});

let shuttingDown = false;
let runningSweep = false;
let activeTimer: ReturnType<typeof setTimeout> | null = null;

async function runSingleSweep(): Promise<void> {
  if (shuttingDown || runningSweep) return;
  runningSweep = true;
  const startedAt = Date.now();
  let lockClient: PoolClient | null = null;
  let acquiredLock = false;

  try {
    lockClient = await lockPool.connect();
    const lockResult = await lockClient.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS locked",
      [SWEEP_LOCK_KEY]
    );
    acquiredLock = Boolean(lockResult.rows[0]?.locked);

    if (!acquiredLock) {
      console.info(
        JSON.stringify({
          event: "checkout_reservation_sweep_skipped_locked",
          service: "mediserve-reservation-worker",
          timestamp: new Date().toISOString(),
        })
      );
      return;
    }

    const result = await checkoutServerService.expireStaleCheckouts(new Date());
    console.info(
      JSON.stringify({
        event: "checkout_reservation_sweep_completed",
        service: "mediserve-reservation-worker",
        expiredCount: result.expiredCount,
        releasedBatchUnits: result.releasedBatchUnits,
        durationMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      })
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "checkout_reservation_sweep_failed",
        service: "mediserve-reservation-worker",
        durationMs: Date.now() - startedAt,
        errorMessage: err instanceof Error ? err.message : "Unknown sweep error",
        timestamp: new Date().toISOString(),
      })
    );
  } finally {
    if (lockClient) {
      if (acquiredLock) {
        await lockClient.query("SELECT pg_advisory_unlock($1)", [SWEEP_LOCK_KEY]).catch(() => {});
      }
      lockClient.release();
    }
    runningSweep = false;
  }
}

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }

  const deadline = Date.now() + 8000;
  while (runningSweep && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  console.info(
    JSON.stringify({
      event: "reservation_worker_shutdown",
      service: "mediserve-reservation-worker",
      signal,
      timestamp: new Date().toISOString(),
    })
  );

  await Promise.allSettled([prisma.$disconnect(), lockPool.end()]);
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

async function main(): Promise<void> {
  const intervalMs = resolveIntervalMs();
  console.info(
    JSON.stringify({
      event: "reservation_worker_started",
      service: "mediserve-reservation-worker",
      intervalSeconds: Math.round(intervalMs / 1000),
      timestamp: new Date().toISOString(),
    })
  );

  await runSingleSweep();

  const scheduleNext = () => {
    if (shuttingDown) return;
    activeTimer = setTimeout(() => {
      void runSingleSweep().finally(scheduleNext);
    }, intervalMs);
  };

  scheduleNext();
}

void main();
