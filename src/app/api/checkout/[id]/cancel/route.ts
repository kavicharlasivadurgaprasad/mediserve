import { extractRequestMeta, handleRouteError, jsonError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireAuth } from "@/lib/rbac";
import {
  cancelCheckoutRequestSchema,
  checkoutSessionIdParamSchema,
} from "@/lib/validators/checkout";
import { checkoutServerService } from "@/services/checkout.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();

    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`checkout:cancel:${actor.userId}:${ip}`, 30, 60_000);
    if (!rate.allowed) {
      return jsonError(
        "RATE_LIMITED",
        "Too many cancellation requests. Please wait a moment and try again.",
        429,
        undefined,
        { "Retry-After": String(rate.retryAfterSeconds) }
      );
    }

    const { id } = await context.params;
    const parsedId = checkoutSessionIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_CHECKOUT_ID", "Invalid checkout session identifier.", 400);
    }

    let reason: string | undefined;
    const rawText = await req.text();
    if (rawText.trim().length > 0) {
      let json: unknown;
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new DomainError("INVALID_JSON", "Malformed JSON request payload.", 400);
      }
      const parsedBody = cancelCheckoutRequestSchema.safeParse(json);
      if (!parsedBody.success) {
        throw new DomainError(
          "VALIDATION_ERROR",
          parsedBody.error.issues[0]?.message ?? "Invalid cancellation request payload.",
          400,
          parsedBody.error.flatten().fieldErrors
        );
      }
      reason = parsedBody.data.reason;
    }

    const meta = extractRequestMeta(req);
    const result = await checkoutServerService.cancelCheckoutSession(actor, parsedId.data, reason, {
      actorRole: actor.role,
      ...meta,
    });

    return jsonNoStore(result);
  } catch (error) {
    return handleRouteError(error, "POST /api/checkout/[id]/cancel");
  }
}
