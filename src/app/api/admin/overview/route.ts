import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { adminOverviewQuerySchema } from "@/lib/validators/admin";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const url = new URL(req.url);
    const parsed = adminOverviewQuerySchema.safeParse({
      days: url.searchParams.get("days") ?? 30,
    });
    if (!parsed.success) {
      throw new DomainError("INVALID_QUERY_PARAMS", "Invalid days filter.", 400);
    }
    const overview = await adminServerService.getOverviewStats(actor, parsed.data.days);
    return jsonNoStore({ overview });
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/overview");
  }
}
