import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { orderIdParamSchema } from "@/lib/validators/orders";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ orderId: string }> }) {
  try {
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    const { orderId } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(orderId);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const delivery = await deliveryPartnerService.getAssignedDeliveryDetail(actor, parsedId.data);
    return jsonNoStore({ delivery });
  } catch (error) {
    return handleRouteError(error, "GET /api/delivery/assignments/[orderId]");
  }
}
