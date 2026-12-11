import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireAuth } from "@/lib/rbac";
import { orderIdParamSchema } from "@/lib/validators/orders";
import { orderServerService } from "@/services/order.server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsed = orderIdParamSchema.safeParse(id);
    if (!parsed.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const order = await orderServerService.getOrderDetail(actor, parsed.data);
    return jsonNoStore({ order });
  } catch (error) {
    return handleRouteError(error, "GET /api/orders/[id]");
  }
}
