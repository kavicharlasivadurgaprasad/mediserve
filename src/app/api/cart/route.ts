import { handleRouteError, jsonNoStore, parseJsonBody } from "@/lib/api-response";
import { assertSameOriginRequest, requireAuth } from "@/lib/rbac";
import { cartAddItemSchema } from "@/lib/validators/customer";
import { cartServerService } from "@/services/cart.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuth();
    const cart = await cartServerService.getCart(actor.userId);
    return jsonNoStore({ cart });
  } catch (error) {
    return handleRouteError(error, "GET /api/cart");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const body = await parseJsonBody(req, cartAddItemSchema);
    const cart = await cartServerService.addItem(actor.userId, body.medicineId, body.quantity);
    return jsonNoStore({ cart }, 200);
  } catch (error) {
    return handleRouteError(error, "POST /api/cart");
  }
}

export async function DELETE(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const cart = await cartServerService.clearCart(actor.userId);
    return jsonNoStore({ cart }, 200);
  } catch (error) {
    return handleRouteError(error, "DELETE /api/cart");
  }
}
