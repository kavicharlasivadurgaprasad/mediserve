import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { adminCategorySchema } from "@/lib/validators/admin";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const categories = await adminServerService.listCategories(actor);
    return jsonNoStore({ categories });
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/categories");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    const body = await parseJsonBody(req, adminCategorySchema);
    const category = await adminServerService.createCategory(actor, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ category }, 201);
  } catch (error) {
    return handleRouteError(error, "POST /api/admin/categories");
  }
}
