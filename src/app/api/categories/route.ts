import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api-response";
import { logger } from "@/lib/logger";
import { catalogueServerService } from "@/services/catalogue.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const categories = await catalogueServerService.listCategories();
    return NextResponse.json(
      { categories },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    logger.error("Failed to fetch categories", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return jsonError("CATALOGUE_UNAVAILABLE", "Unable to load healthcare categories", 500);
  }
}
