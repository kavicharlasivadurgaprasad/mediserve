import { handleRouteError, jsonNoStore, parseJsonBody } from "@/lib/api-response";
import { assertSameOriginRequest, requireAuth } from "@/lib/rbac";
import { wishlistMutationSchema } from "@/lib/validators/customer";
import { wishlistServerService } from "@/services/wishlist.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuth();
    const items = await wishlistServerService.listWishlist(actor.userId);
    return jsonNoStore({ items });
  } catch (error) {
    return handleRouteError(error, "GET /api/wishlist");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const body = await parseJsonBody(req, wishlistMutationSchema);

    if (body.action === "add") {
      const items = await wishlistServerService.addItem(actor.userId, body.medicineId);
      return jsonNoStore({ saved: true, items });
    }

    const result = await wishlistServerService.toggleItem(actor.userId, body.medicineId);
    return jsonNoStore(result);
  } catch (error) {
    return handleRouteError(error, "POST /api/wishlist");
  }
}
