import { handleRouteError, jsonError, jsonNoStore } from "@/lib/api-response";
import { assertSameOriginRequest, requireAuth } from "@/lib/rbac";
import { entityIdParamSchema } from "@/lib/validators/customer";
import { wishlistServerService } from "@/services/wishlist.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ medicineId: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const { medicineId } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(medicineId);
    if (!parsedId.success) {
      return jsonError("INVALID_ID", "Invalid medicine identifier.", 400);
    }

    const result = await wishlistServerService.moveToCart(actor.userId, parsedId.data);
    return jsonNoStore(result);
  } catch (error) {
    return handleRouteError(error, "POST /api/wishlist/[medicineId]/move-to-cart");
  }
}
