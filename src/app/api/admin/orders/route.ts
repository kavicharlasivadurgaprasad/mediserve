import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { adminOrdersQuerySchema } from "@/lib/validators/admin";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const url = new URL(req.url);
    const parsed = adminOrdersQuerySchema.safeParse({
      search: url.searchParams.get("search") ?? undefined,
      status: url.searchParams.get("status") ?? "ALL",
      dateFrom: url.searchParams.get("dateFrom") ?? undefined,
      dateTo: url.searchParams.get("dateTo") ?? undefined,
      sort: url.searchParams.get("sort") ?? "CREATED_DESC",
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 12,
    });
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_QUERY_PARAMS",
        parsed.error.issues[0]?.message ?? "Invalid order query parameters.",
        400
      );
    }

    const data = await adminServerService.listAdminOrders(actor, parsed.data);
    return jsonNoStore(data);
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/orders");
  }
}
