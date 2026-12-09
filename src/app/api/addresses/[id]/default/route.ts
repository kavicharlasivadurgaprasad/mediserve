import { extractRequestMeta, handleRouteError, jsonError, jsonNoStore } from "@/lib/api-response";
import { assertSameOriginRequest, requireAuth } from "@/lib/rbac";
import { entityIdParamSchema } from "@/lib/validators/customer";
import { accountServerService } from "@/services/account.server";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      return jsonError("INVALID_ID", "Invalid address identifier.", 400);
    }

    const meta = extractRequestMeta(req);
    const address = await accountServerService.setDefaultAddress(actor.userId, parsedId.data, {
      actorRole: actor.role,
      ...meta,
    });
    return jsonNoStore({ address });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/addresses/[id]/default");
  }
}
