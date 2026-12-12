import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { adminPlatformSettingsUpdateSchema } from "@/lib/validators/admin";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const settings = await adminServerService.getPlatformSettings(actor);
    return jsonNoStore({ settings });
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/settings");
  }
}

export async function PATCH(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    const body = await parseJsonBody(req, adminPlatformSettingsUpdateSchema);
    const settings = await adminServerService.updatePlatformSettings(actor, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ settings });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/admin/settings");
  }
}
