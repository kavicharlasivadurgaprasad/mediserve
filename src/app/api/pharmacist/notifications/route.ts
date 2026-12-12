import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore, parseJsonBody } from "@/lib/api-response";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { markNotificationReadSchema } from "@/lib/validators/pharmacist";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.PHARMACIST]);
    const url = new URL(req.url);
    const unreadOnly = url.searchParams.get("unreadOnly") === "1";
    const data = await pharmacistServerService.syncAndListNotifications(actor, unreadOnly);
    return jsonNoStore(data);
  } catch (error) {
    return handleRouteError(error, "GET /api/pharmacist/notifications");
  }
}

export async function PATCH(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.PHARMACIST]);
    const body = await parseJsonBody(req, markNotificationReadSchema);
    const result = await pharmacistServerService.markNotificationRead(actor, body.notificationId);
    return jsonNoStore(result);
  } catch (error) {
    return handleRouteError(error, "PATCH /api/pharmacist/notifications");
  }
}
