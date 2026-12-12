import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { deliveryHistoryQuerySchema } from "@/lib/validators/delivery";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    const url = new URL(req.url);
    const parsed = deliveryHistoryQuerySchema.safeParse({
      search: url.searchParams.get("search") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      dateFrom: url.searchParams.get("dateFrom") ?? undefined,
      dateTo: url.searchParams.get("dateTo") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });

    if (!parsed.success) {
      throw new DomainError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid history filter parameters.",
        400
      );
    }

    const history = await deliveryPartnerService.queryDeliveryHistory(actor, parsed.data);
    return jsonNoStore({ history });
  } catch (error) {
    return handleRouteError(error, "GET /api/delivery/history");
  }
}
