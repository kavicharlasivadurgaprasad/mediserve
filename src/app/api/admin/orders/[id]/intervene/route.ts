import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { adminOrderInterventionSchema } from "@/lib/validators/admin";
import { orderIdParamSchema } from "@/lib/validators/orders";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    enforceRateLimit(
      `admin:order-intervene:${actor.userId}`,
      30,
      15 * 60_000,
      "Admin order intervention rate limit exceeded."
    );
    const { id } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const body = await parseJsonBody(req, adminOrderInterventionSchema);
    const order = await adminServerService.interveneOrder(actor, parsedId.data, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ order });
  } catch (error) {
    return handleRouteError(error, "POST /api/admin/orders/[id]/intervene");
  }
}
