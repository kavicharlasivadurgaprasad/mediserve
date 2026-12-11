import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { cancelOrderRequestSchema, orderIdParamSchema } from "@/lib/validators/orders";
import { orderServerService } from "@/services/order.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.CUSTOMER]);

    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`orders:cancel:${actor.userId}:${ip}`, 25, 60_000);
    if (!rate.allowed) {
      return jsonError(
        "RATE_LIMITED",
        "Too many order cancellation attempts. Please try again shortly.",
        429,
        undefined,
        { "Retry-After": String(rate.retryAfterSeconds) }
      );
    }

    const { id } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const body = await parseJsonBody(req, cancelOrderRequestSchema);
    const meta = extractRequestMeta(req);
    const result = await orderServerService.cancelCustomerOrder(actor, parsedId.data, body.reason, {
      actorRole: actor.role,
      ...meta,
    });

    return jsonNoStore(result);
  } catch (error) {
    return handleRouteError(error, "POST /api/orders/[id]/cancel");
  }
}
