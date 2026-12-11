import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { orderIdParamSchema, staffOrderStatusTransitionSchema } from "@/lib/validators/orders";
import { orderServerService } from "@/services/order.server";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([
      UserRole.ADMIN,
      UserRole.PHARMACIST,
      UserRole.DELIVERY_PARTNER,
    ]);

    const { id } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const body = await parseJsonBody(req, staffOrderStatusTransitionSchema);
    const meta = extractRequestMeta(req);

    const result = await orderServerService.transitionOrderStatus(actor, parsedId.data, body, {
      actorRole: actor.role,
      ...meta,
    });

    return jsonNoStore(result);
  } catch (error) {
    return handleRouteError(error, "PATCH /api/orders/[id]/status");
  }
}
