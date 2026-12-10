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
import { createCheckoutRequestSchema, idempotencyKeySchema } from "@/lib/validators/checkout";
import { checkoutServerService } from "@/services/checkout.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireRole([UserRole.CUSTOMER]);
    const context = await checkoutServerService.getCustomerCheckoutContext(actor.userId);
    return jsonNoStore(context);
  } catch (error) {
    return handleRouteError(error, "GET /api/checkout");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.CUSTOMER]);

    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`checkout:create:${actor.userId}:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      return jsonError(
        "RATE_LIMITED",
        "Too many checkout reservation attempts. Please wait a moment and try again.",
        429,
        undefined,
        { "Retry-After": String(rate.retryAfterSeconds) }
      );
    }

    const body = await parseJsonBody(req, createCheckoutRequestSchema);
    const headerKey = req.headers.get("idempotency-key")?.trim();

    if (headerKey && body.idempotencyKey && headerKey !== body.idempotencyKey) {
      throw new DomainError(
        "IDEMPOTENCY_KEY_MISMATCH",
        "Idempotency-Key header does not match idempotencyKey in request body.",
        400
      );
    }

    const rawIdempotencyKey = headerKey || body.idempotencyKey;
    const keyResult = idempotencyKeySchema.safeParse(rawIdempotencyKey);
    if (!keyResult.success) {
      throw new DomainError(
        "VALIDATION_ERROR",
        keyResult.error.issues[0]?.message ?? "A valid Idempotency-Key is required for checkout.",
        400
      );
    }

    const meta = extractRequestMeta(req);
    const result = await checkoutServerService.createCheckoutSession(
      actor,
      {
        addressId: body.addressId,
        idempotencyKey: keyResult.data,
      },
      {
        actorRole: actor.role,
        ...meta,
      }
    );

    return jsonNoStore(result, result.idempotentReplay ? 200 : 201);
  } catch (error) {
    return handleRouteError(error, "POST /api/checkout");
  }
}
