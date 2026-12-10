import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { requireAuth } from "@/lib/rbac";
import { cartServerService } from "@/services/cart.server";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuth();
    const cart = await cartServerService.getCart(actor.userId);
    const eligibility = await prescriptionServerService.evaluateCartPrescriptionEligibility(
      actor.userId,
      cart
    );
    return jsonNoStore({ eligibility, cart });
  } catch (error) {
    return handleRouteError(error, "GET /api/cart/eligibility");
  }
}
