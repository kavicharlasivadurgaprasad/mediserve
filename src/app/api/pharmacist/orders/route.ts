import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { pharmacistOrdersQuerySchema } from "@/lib/validators/pharmacist";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.PHARMACIST]);
    const url = new URL(req.url);
    const parsed = pharmacistOrdersQuerySchema.safeParse({
      search: url.searchParams.get("search") ?? undefined,
      status: url.searchParams.get("status") ?? "ACTIVE",
      rxFilter: url.searchParams.get("rxFilter") ?? "ALL",
      sort: url.searchParams.get("sort") ?? "CREATED_ASC",
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 10,
    });

    if (!parsed.success) {
      throw new DomainError(
        "INVALID_QUERY_PARAMS",
        parsed.error.issues[0]?.message ?? "Invalid fulfillment order filters.",
        400
      );
    }

    const data = await pharmacistServerService.queryFulfillmentOrders(actor, parsed.data);
    return jsonNoStore(data);
  } catch (error) {
    return handleRouteError(error, "GET /api/pharmacist/orders");
  }
}
