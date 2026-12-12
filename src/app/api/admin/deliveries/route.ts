import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { enforceRateLimit } from "@/lib/rate-limit";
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
    enforceRateLimit(
      `admin:deliveries:${actor.userId}`,
      60,
      15 * 60_000,
      "Admin dispatch assignment rate limit exceeded."
    );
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
