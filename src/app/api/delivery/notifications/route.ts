import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore, parseJsonBody } from "@/lib/api-response";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { markNotificationReadSchema } from "@/lib/validators/pharmacist";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    const unreadOnly = new URL(req.url).searchParams.get("unreadOnly") === "1";
    const data = await deliveryPartnerService.syncAndListDeliveryNotifications(actor, unreadOnly);
    return jsonNoStore(data);
  } catch (error) {
    return handleRouteError(error, "GET /api/delivery/notifications");
  }
}

export async function PATCH(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    const body = await parseJsonBody(req, markNotificationReadSchema);
    const res = await deliveryPartnerService.markDeliveryNotificationRead(
      actor,
      body.notificationId
    );
    return jsonNoStore(res);
  } catch (error) {
    return handleRouteError(error, "PATCH /api/delivery/notifications");
  }
}
