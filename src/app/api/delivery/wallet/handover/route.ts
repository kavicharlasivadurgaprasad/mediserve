import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { enforceRateLimit } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { submitCashHandoverSchema } from "@/lib/validators/delivery";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    enforceRateLimit(
      `delivery:handover:${actor.userId}`,
      20,
      15 * 60_000,
      "Cash handover submission rate limit exceeded."
    );
    const body = await parseJsonBody(req, submitCashHandoverSchema);
    const meta = extractRequestMeta(req);
    const result = await deliveryPartnerService.submitCashHandover(actor, body, {
      actorRole: actor.role,
      ...meta,
    });
    return jsonNoStore(result);
  } catch (error) {
    return handleRouteError(error, "POST /api/delivery/wallet/handover");
  }
}
