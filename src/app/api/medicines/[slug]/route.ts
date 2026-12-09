import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api-response";
import { logger } from "@/lib/logger";
import { medicineSlugSchema } from "@/lib/validators/catalogue";
import { catalogueServerService } from "@/services/catalogue.server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const parsedSlug = medicineSlugSchema.safeParse(slug);
    if (!parsedSlug.success) {
      return jsonError("INVALID_SLUG", "Invalid medicine identifier", 400);
    }

    const medicine = await catalogueServerService.getMedicineBySlug(parsedSlug.data);
    if (!medicine) {
      return jsonError("NOT_FOUND", "Medicine not found", 404);
    }

    const related = await catalogueServerService.getRelatedMedicines(medicine, 4);

    return NextResponse.json(
      { medicine, related },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    logger.error("Failed to load medicine details", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return jsonError("CATALOGUE_UNAVAILABLE", "Unable to load medicine details", 500);
  }
}
