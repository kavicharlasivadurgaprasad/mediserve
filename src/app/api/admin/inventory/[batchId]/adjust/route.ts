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
import { adminInventoryAdjustSchema } from "@/lib/validators/admin";
import { entityIdParamSchema } from "@/lib/validators/customer";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ batchId: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    enforceRateLimit(
      `admin:inventory-adjust:${actor.userId}`,
      60,
      15 * 60_000,
      "Inventory adjustment rate limit exceeded."
    );
    const { batchId } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(batchId);
    if (!parsedId.success) {
      throw new DomainError("INVALID_BATCH_ID", "Invalid batch identifier.", 400);
    }

    const body = await parseJsonBody(req, adminInventoryAdjustSchema);
    const result = await adminServerService.adjustBatchStock(actor, parsedId.data, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ result });
  } catch (error) {
    return handleRouteError(error, "POST /api/admin/inventory/[batchId]/adjust");
  }
}
