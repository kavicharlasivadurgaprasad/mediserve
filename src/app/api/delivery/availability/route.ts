import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { updateAvailabilitySchema } from "@/lib/validators/delivery";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    const body = await parseJsonBody(req, updateAvailabilitySchema);
    const meta = extractRequestMeta(req);
    const result = await deliveryPartnerService.updateAvailability(actor, body.availability, {
      actorRole: actor.role,
      ...meta,
    });
    return jsonNoStore(result);
  } catch (error) {
    return handleRouteError(error, "PATCH /api/delivery/availability");
  }
}
