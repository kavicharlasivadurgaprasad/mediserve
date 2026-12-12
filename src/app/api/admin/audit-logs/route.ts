import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { adminAuditLogsQuerySchema } from "@/lib/validators/admin";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const url = new URL(req.url);
    const parsed = adminAuditLogsQuerySchema.safeParse({
      search: url.searchParams.get("search") ?? undefined,
      actorRole: url.searchParams.get("actorRole") ?? "ALL",
      entityType: url.searchParams.get("entityType") ?? undefined,
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 20,
    });
    if (!parsed.success) {
      throw new DomainError("INVALID_QUERY_PARAMS", "Invalid audit log query.", 400);
    }

    const data = await adminServerService.queryAuditLogs(actor, parsed.data);
    return jsonNoStore(data);
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/audit-logs");
  }
}
