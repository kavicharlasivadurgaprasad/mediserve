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
import { completeDeliveryWithOtpSchema } from "@/lib/validators/delivery";
import { orderIdParamSchema } from "@/lib/validators/orders";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ orderId: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    const { orderId } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(orderId);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(
      `delivery-otp:${actor.userId}:${parsedId.data}:${ip}`,
      12,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return jsonError(
        "RATE_LIMIT_EXCEEDED",
        `Too many delivery verification requests. Retry in ${rate.retryAfterSeconds}s.`,
        429,
        undefined,
        { "Retry-After": String(rate.retryAfterSeconds) }
      );
    }

    const body = await parseJsonBody(req, completeDeliveryWithOtpSchema);
    const meta = extractRequestMeta(req);
    const delivery = await deliveryPartnerService.completeDeliveryWithOtpAndCod(
      actor,
      parsedId.data,
      body,
      { actorRole: actor.role, ...meta }
    );
    return jsonNoStore({ delivery });
  } catch (error) {
    return handleRouteError(error, "POST /api/delivery/assignments/[orderId]/complete");
  }
}
