import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore, parseJsonBody } from "@/lib/api-response";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { markNotificationReadSchema } from "@/lib/validators/pharmacist";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const url = new URL(req.url);
    const unreadOnly = url.searchParams.get("unreadOnly") === "1";
    const data = await adminServerService.syncAndListAdminNotifications(actor, unreadOnly);
    return jsonNoStore(data);
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/notifications");
  }
}

export async function PATCH(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    const body = await parseJsonBody(req, markNotificationReadSchema);
    const res = await adminServerService.markAdminNotificationRead(actor, body.notificationId);
    return jsonNoStore(res);
  } catch (error) {
    return handleRouteError(error, "PATCH /api/admin/notifications");
  }
}
