import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { enforceRateLimit } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { adminBatchCreateSchema } from "@/lib/validators/admin";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const url = new URL(req.url);
    const data = await adminServerService.listInventoryBatchesAndMovements(actor, {
      search: url.searchParams.get("search") ?? undefined,
    });
    return jsonNoStore(data);
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/inventory");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    enforceRateLimit(
      `admin:inventory-create:${actor.userId}`,
      60,
      15 * 60_000,
      "Admin batch creation rate limit exceeded."
    );
    const body = await parseJsonBody(req, adminBatchCreateSchema);
    const batch = await adminServerService.createBatch(actor, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ batch }, 201);
  } catch (error) {
    return handleRouteError(error, "POST /api/admin/inventory");
  }
}
