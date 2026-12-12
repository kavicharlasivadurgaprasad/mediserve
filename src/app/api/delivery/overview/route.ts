import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { requireRole } from "@/lib/rbac";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    const overview = await deliveryPartnerService.getOverview(actor);
    return jsonNoStore({ overview });
  } catch (error) {
    return handleRouteError(error, "GET /api/delivery/overview");
  }
}
