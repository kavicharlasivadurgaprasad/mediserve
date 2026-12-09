import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api-response";
import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";

export async function GET(): Promise<NextResponse> {
  const env = getEnv();

  if (env.NEXT_PUBLIC_APP_MODE === "full-stack") {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      return jsonError("DB_UNAVAILABLE", "Database health check failed.", 503);
    }
  }

  return NextResponse.json(
    {
      status: "ok",
      service: "mediserve-web",
      mode: env.NEXT_PUBLIC_APP_MODE,
      database: env.NEXT_PUBLIC_APP_MODE === "full-stack" ? "connected" : "preview",
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
