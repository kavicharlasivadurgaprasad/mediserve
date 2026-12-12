import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { requireRole } from "@/lib/rbac";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireRole([UserRole.PHARMACIST]);
    const overview = await pharmacistServerService.getOverviewStats(actor);
    return jsonNoStore({ overview });
  } catch (error) {
    return handleRouteError(error, "GET /api/pharmacist/overview");
  }
}
