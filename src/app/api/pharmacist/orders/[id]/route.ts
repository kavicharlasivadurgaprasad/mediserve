import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { orderIdParamSchema } from "@/lib/validators/orders";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRole([UserRole.PHARMACIST]);
    const { id } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const order = await pharmacistServerService.getFulfillmentOrderDetail(actor, parsedId.data);
    return jsonNoStore({ order });
  } catch (error) {
    return handleRouteError(error, "GET /api/pharmacist/orders/[id]");
  }
}
