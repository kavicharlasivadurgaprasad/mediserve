import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { requireAuth } from "@/lib/rbac";
import { cartServerService } from "@/services/cart.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuth();
    const counts = await cartServerService.getCartCount(actor.userId);
    return jsonNoStore(counts);
  } catch (error) {
    return handleRouteError(error, "GET /api/cart/count");
  }
}
