import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { adminMedicineCreateSchema } from "@/lib/validators/admin";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const url = new URL(req.url);
    const medicines = await adminServerService.listAdminMedicines(actor, {
      search: url.searchParams.get("search") ?? undefined,
      categoryId: url.searchParams.get("categoryId") ?? "ALL",
      status: (url.searchParams.get("status") as "ALL" | "ACTIVE" | "INACTIVE") ?? "ALL",
    });
    return jsonNoStore({ medicines });
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/medicines");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    const body = await parseJsonBody(req, adminMedicineCreateSchema);
    const medicine = await adminServerService.createMedicine(actor, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ medicine }, 201);
  } catch (error) {
    return handleRouteError(error, "POST /api/admin/medicines");
  }
}
