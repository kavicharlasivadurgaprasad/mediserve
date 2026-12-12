import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { requireRole } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const data = await adminServerService.listCodPayments(actor);
    return jsonNoStore(data);
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/payments");
  }
}
