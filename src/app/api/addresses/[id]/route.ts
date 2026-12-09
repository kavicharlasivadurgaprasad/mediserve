import {
  extractRequestMeta,
  handleRouteError,
  jsonError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { assertSameOriginRequest, requireAuth } from "@/lib/rbac";
import { addressInputSchema, entityIdParamSchema } from "@/lib/validators/customer";
import { accountServerService } from "@/services/account.server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      return jsonError("INVALID_ID", "Invalid address identifier.", 400);
    }

    const address = await accountServerService.getAddressById(actor.userId, parsedId.data);
    return jsonNoStore({ address });
  } catch (error) {
    return handleRouteError(error, "GET /api/addresses/[id]");
  }
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      return jsonError("INVALID_ID", "Invalid address identifier.", 400);
    }

    const body = await parseJsonBody(req, addressInputSchema);
    const meta = extractRequestMeta(req);
    const address = await accountServerService.updateAddress(actor.userId, parsedId.data, body, {
      actorRole: actor.role,
      ...meta,
    });
    return jsonNoStore({ address });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/addresses/[id]");
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      return jsonError("INVALID_ID", "Invalid address identifier.", 400);
    }

    const meta = extractRequestMeta(req);
    await accountServerService.deleteAddress(actor.userId, parsedId.data, {
      actorRole: actor.role,
      ...meta,
    });
    return jsonNoStore({ deleted: true });
  } catch (error) {
    return handleRouteError(error, "DELETE /api/addresses/[id]");
  }
}
