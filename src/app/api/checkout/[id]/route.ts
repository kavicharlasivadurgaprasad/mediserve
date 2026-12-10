import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireAuth } from "@/lib/rbac";
import { checkoutSessionIdParamSchema } from "@/lib/validators/checkout";
import { checkoutServerService } from "@/services/checkout.server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsedId = checkoutSessionIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_CHECKOUT_ID", "Invalid checkout session identifier.", 400);
    }

    const session = await checkoutServerService.getCheckoutSession(actor, parsedId.data);
    return jsonNoStore({ session });
  } catch (error) {
    return handleRouteError(error, "GET /api/checkout/[id]");
  }
}
