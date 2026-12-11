import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { orderIdParamSchema, recordCodCollectionSchema } from "@/lib/validators/orders";
import { deliveryServerService } from "@/services/delivery.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ orderId: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN, UserRole.DELIVERY_PARTNER]);
    const { orderId } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(orderId);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const body = await parseJsonBody(req, recordCodCollectionSchema);
    const meta = extractRequestMeta(req);
    const order = await deliveryServerService.recordCodCollection(actor, parsedId.data, body, {
      actorRole: actor.role,
      ...meta,
    });

    return jsonNoStore({ order });
  } catch (error) {
    return handleRouteError(error, "POST /api/delivery/[orderId]/cod-collect");
  }
}
