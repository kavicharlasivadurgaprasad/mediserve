import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { checkStorageBucketsReady } from "@/lib/storage/s3-storage";

export const dynamic = "force-dynamic";

const READINESS_TIMEOUT_MS = 2500;

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("READINESS_TIMEOUT")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function GET(): Promise<NextResponse> {
  let env: ReturnType<typeof getEnv>;
  try {
    env = getEnv();
  } catch {
    return NextResponse.json(
      {
        status: "not_ready",
        service: "mediserve-web",
        checks: { database: "error", storage: "error" },
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  if (env.NEXT_PUBLIC_APP_MODE !== "full-stack") {
    return NextResponse.json(
      {
        status: "ready",
        service: "mediserve-web",
        mode: env.NEXT_PUBLIC_APP_MODE,
        checks: { database: "skipped", storage: "skipped" },
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  let databaseOk = false;
  try {
    await withTimeout(prisma.$queryRaw`SELECT 1`, READINESS_TIMEOUT_MS);
    databaseOk = true;
  } catch {
    databaseOk = false;
  }

  let storageStatus: "ok" | "error" | "disabled" = "disabled";
  if (env.S3_ENABLED === "true") {
    try {
      const ready = await checkStorageBucketsReady(READINESS_TIMEOUT_MS);
      storageStatus = ready ? "ok" : "error";
    } catch {
      storageStatus = "error";
    }
  }

  const ready = databaseOk && storageStatus === "ok";

  return NextResponse.json(
    {
      status: ready ? "ready" : "not_ready",
      service: "mediserve-web",
      mode: env.NEXT_PUBLIC_APP_MODE,
      checks: {
        database: databaseOk ? "ok" : "error",
        storage: storageStatus,
      },
      timestamp: new Date().toISOString(),
    },
    {
      status: ready ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
