import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { checkRateLimit } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { adminCodReconcileSchema } from "@/lib/validators/admin";
import { entityIdParamSchema } from "@/lib/validators/customer";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ paymentId: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    const rl = checkRateLimit(`admin:cod-reconcile:${actor.userId}`, 40, 15 * 60_000);
    if (!rl.allowed) {
      throw new DomainError("RATE_LIMITED", "COD reconciliation rate limit exceeded.", 429);
    }

    const { paymentId } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(paymentId);
    if (!parsedId.success) {
      throw new DomainError("INVALID_PAYMENT_ID", "Invalid payment identifier.", 400);
    }

    const body = await parseJsonBody(req, adminCodReconcileSchema);
    const settlement = await adminServerService.reconcileCodPayment(actor, parsedId.data, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ settlement }, 201);
  } catch (error) {
    return handleRouteError(error, "POST /api/admin/payments/[paymentId]/reconcile");
  }
}
