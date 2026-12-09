import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { assertSameOriginRequest, requireAuth } from "@/lib/rbac";
import { profileUpdateSchema } from "@/lib/validators/customer";
import { accountServerService } from "@/services/account.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuth();
    const profile = await accountServerService.getProfile(actor.userId);
    return jsonNoStore({ profile });
  } catch (error) {
    return handleRouteError(error, "GET /api/profile");
  }
}

export async function PATCH(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const body = await parseJsonBody(req, profileUpdateSchema);
    const meta = extractRequestMeta(req);
    const profile = await accountServerService.updateProfile(actor.userId, body, {
      actorRole: actor.role,
      ...meta,
    });
    return jsonNoStore({ profile });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/profile");
  }
}
