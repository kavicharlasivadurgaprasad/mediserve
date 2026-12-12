import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { adminDeliveryAssignSchema } from "@/lib/validators/admin";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const board = await adminServerService.listDeliveryBoard(actor);
    return jsonNoStore(board);
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/deliveries");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    const body = await parseJsonBody(req, adminDeliveryAssignSchema);
    const order = await adminServerService.assignDeliveryPartner(actor, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ order });
  } catch (error) {
    return handleRouteError(error, "POST /api/admin/deliveries");
  }
}
