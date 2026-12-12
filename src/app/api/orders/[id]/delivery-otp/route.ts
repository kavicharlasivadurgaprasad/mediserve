import { UserRole } from "@prisma/client";
import { extractRequestMeta, handleRouteError, jsonError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { orderIdParamSchema } from "@/lib/validators/orders";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.CUSTOMER]);
    const { id } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(
      `customer-otp-regen:${actor.userId}:${parsedId.data}:${ip}`,
      6,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return jsonError(
        "RATE_LIMIT_EXCEEDED",
        `Too many OTP regeneration requests. Retry in ${rate.retryAfterSeconds}s.`,
        429,
        undefined,
        { "Retry-After": String(rate.retryAfterSeconds) }
      );
    }

    const meta = extractRequestMeta(req);
    const result = await deliveryPartnerService.regenerateCustomerDeliveryOtp(
      actor,
      parsedId.data,
      {
        actorRole: actor.role,
        ...meta,
      }
    );
    return jsonNoStore(result);
  } catch (error) {
    return handleRouteError(error, "POST /api/orders/[id]/delivery-otp");
  }
}
