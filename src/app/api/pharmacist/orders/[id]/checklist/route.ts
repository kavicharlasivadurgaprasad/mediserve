import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { orderIdParamSchema } from "@/lib/validators/orders";
import { orderPreparationChecklistSchema } from "@/lib/validators/pharmacist";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.PHARMACIST]);
    const { id } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const body = await parseJsonBody(req, orderPreparationChecklistSchema);
    const meta = extractRequestMeta(req);

    const order = await pharmacistServerService.updateOrderPreparationChecklist(
      actor,
      parsedId.data,
      body.checkedItemIds,
      { actorRole: actor.role, ...meta }
    );
    return jsonNoStore({ order });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/pharmacist/orders/[id]/checklist");
  }
}
