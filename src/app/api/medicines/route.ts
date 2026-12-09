import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api-response";
import { logger } from "@/lib/logger";
import { medicineQuerySchema } from "@/lib/validators/catalogue";
import { catalogueServerService } from "@/services/catalogue.server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    const rawQuery = {
      search: params.get("search") ?? undefined,
      category: params.get("category") ?? undefined,
      rx: params.get("rx") ?? undefined,
      collection: params.get("collection") ?? undefined,
      inStockOnly: params.get("inStockOnly") ?? undefined,
      minPricePaise: params.get("minPricePaise") ?? undefined,
      maxPricePaise: params.get("maxPricePaise") ?? undefined,
      sort: params.get("sort") ?? undefined,
      page: params.get("page") ?? undefined,
      pageSize: params.get("pageSize") ?? undefined,
    };

    const parsed = medicineQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      return jsonError(
        "VALIDATION_ERROR",
        "Invalid catalogue filter parameters",
        400,
        parsed.error.flatten().fieldErrors
      );
    }

    const result = await catalogueServerService.queryMedicines(parsed.data);

    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    logger.error("Failed to query medicines", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return jsonError("CATALOGUE_UNAVAILABLE", "Unable to load medicine catalogue", 500);
  }
}
