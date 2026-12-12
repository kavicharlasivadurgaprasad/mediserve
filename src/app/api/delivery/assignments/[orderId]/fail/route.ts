import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { deliveryFailureSchema } from "@/lib/validators/delivery";
import { orderIdParamSchema } from "@/lib/validators/orders";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ orderId: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    const { orderId } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(orderId);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const body = await parseJsonBody(req, deliveryFailureSchema);
    const meta = extractRequestMeta(req);
    const delivery = await deliveryPartnerService.reportDeliveryFailure(
      actor,
      parsedId.data,
      body,
      {
        actorRole: actor.role,
        ...meta,
      }
    );
    return jsonNoStore({ delivery });
  } catch (error) {
    return handleRouteError(error, "POST /api/delivery/assignments/[orderId]/fail");
  }
}
