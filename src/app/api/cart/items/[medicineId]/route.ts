import { handleRouteError, jsonError, jsonNoStore, parseJsonBody } from "@/lib/api-response";
import { assertSameOriginRequest, requireAuth } from "@/lib/rbac";
import { cartUpdateItemSchema, entityIdParamSchema } from "@/lib/validators/customer";
import { cartServerService } from "@/services/cart.server";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, context: { params: Promise<{ medicineId: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const { medicineId } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(medicineId);
    if (!parsedId.success) {
      return jsonError("INVALID_ID", "Invalid medicine identifier.", 400);
    }

    const body = await parseJsonBody(req, cartUpdateItemSchema);
    const cart = await cartServerService.setItemQuantity(
      actor.userId,
      parsedId.data,
      body.quantity
    );
    return jsonNoStore({ cart });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/cart/items/[medicineId]");
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ medicineId: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const { medicineId } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(medicineId);
    if (!parsedId.success) {
      return jsonError("INVALID_ID", "Invalid medicine identifier.", 400);
    }

    const cart = await cartServerService.removeItem(actor.userId, parsedId.data);
    return jsonNoStore({ cart });
  } catch (error) {
    return handleRouteError(error, "DELETE /api/cart/items/[medicineId]");
  }
}
