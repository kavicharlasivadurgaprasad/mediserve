import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { requireRole } from "@/lib/rbac";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    const scopeParam = new URL(req.url).searchParams.get("scope");
    const scope =
      scopeParam === "assigned" ||
      scopeParam === "active" ||
      scopeParam === "returns" ||
      scopeParam === "all"
        ? scopeParam
        : "all";
    const assignments = await deliveryPartnerService.listAssignedDeliveries(actor, scope);
    return jsonNoStore({ assignments });
  } catch (error) {
    return handleRouteError(error, "GET /api/delivery/assignments");
  }
}
