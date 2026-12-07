import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";

export async function GET(): Promise<NextResponse> {
  const env = getEnv();

  return NextResponse.json(
    {
      status: "ok",
      service: "mediserve-web",
      mode: env.NEXT_PUBLIC_APP_MODE,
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
