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
      throw new DomainError("INVALID_QUERY_PARAMS", "Invalid analytics date range.", 400);
    }

    if (url.searchParams.get("format") === "csv") {
      const csv = await adminServerService.exportScopedAnalyticsCsv(actor, parsed.data.days);
      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="mediserve-analytics-${parsed.data.days}d.csv"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const report = await adminServerService.getAnalyticsReport(actor, parsed.data.days);
    return jsonNoStore({ report });
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/analytics");
  }
}
