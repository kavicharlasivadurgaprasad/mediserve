import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { requireRole } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const oversight = await adminServerService.getPrescriptionOversight(actor);
    return jsonNoStore({ oversight });
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/prescriptions/oversight");
  }
}
