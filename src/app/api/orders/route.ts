import { PaymentMethod, UserRole } from "@prisma/client";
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
import { idempotencyKeySchema } from "@/lib/validators/checkout";
import { customerOrdersQuerySchema, placeOrderRequestSchema } from "@/lib/validators/orders";
import { orderServerService } from "@/services/order.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.CUSTOMER]);
    const url = new URL(req.url);

    const parsedQuery = customerOrdersQuerySchema.safeParse({
      search: url.searchParams.get("search") || undefined,
      status: url.searchParams.get("status") || undefined,
      page: url.searchParams.get("page") || undefined,
      pageSize: url.searchParams.get("pageSize") || undefined,
    });

    if (!parsedQuery.success) {
      throw new DomainError(
        "VALIDATION_ERROR",
        parsedQuery.error.issues[0]?.message ?? "Invalid order query parameters.",
        400,
        parsedQuery.error.flatten().fieldErrors
      );
    }

    const result = await orderServerService.listCustomerOrders(actor.userId, parsedQuery.data);
    return jsonNoStore(result);
  } catch (error) {
    return handleRouteError(error, "GET /api/orders");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.CUSTOMER]);

    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`orders:place:${actor.userId}:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      return jsonError(
        "RATE_LIMITED",
        "Too many order placement attempts. Please wait a moment and retry.",
        429,
        undefined,
        { "Retry-After": String(rate.retryAfterSeconds) }
      );
    }

    const body = await parseJsonBody(req, placeOrderRequestSchema);
    const headerKey = req.headers.get("idempotency-key")?.trim();

    if (headerKey && body.idempotencyKey && headerKey !== body.idempotencyKey) {
      throw new DomainError(
        "IDEMPOTENCY_KEY_MISMATCH",
        "Idempotency-Key header does not match idempotencyKey in request body.",
        400
      );
    }

    const rawKey = headerKey || body.idempotencyKey;
    const keyResult = idempotencyKeySchema.safeParse(rawKey);
    if (!keyResult.success) {
      throw new DomainError(
        "VALIDATION_ERROR",
        keyResult.error.issues[0]?.message ??
          "A valid Idempotency-Key is required to place an order.",
        400
      );
    }

    const meta = extractRequestMeta(req);
    const result = await orderServerService.placeCodOrder(
      actor,
      {
        checkoutSessionId: body.checkoutSessionId,
        paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
        idempotencyKey: keyResult.data,
      },
      {
        actorRole: actor.role,
        ...meta,
      }
    );

    return jsonNoStore(result, result.idempotentReplay ? 200 : 201);
  } catch (error) {
    return handleRouteError(error, "POST /api/orders");
  }
}
