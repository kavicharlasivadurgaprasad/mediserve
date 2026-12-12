import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { checkRateLimit } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { adminUserStatusUpdateSchema } from "@/lib/validators/admin";
import { entityIdParamSchema } from "@/lib/validators/customer";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    const rl = checkRateLimit(`admin:user-status:${actor.userId}`, 30, 15 * 60_000);
    if (!rl.allowed) {
      throw new DomainError("RATE_LIMITED", "Rate limit exceeded for account updates.", 429);
    }

    const { id } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_USER_ID", "Invalid customer identifier.", 400);
    }

    const body = await parseJsonBody(req, adminUserStatusUpdateSchema);
    const user = await adminServerService.setUserAccountStatus(actor, parsedId.data, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ user });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/admin/customers/[id]/status");
  }
}
