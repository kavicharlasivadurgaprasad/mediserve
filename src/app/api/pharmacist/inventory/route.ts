import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { pharmacistInventoryQuerySchema } from "@/lib/validators/pharmacist";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.PHARMACIST]);
    const url = new URL(req.url);
    const parsed = pharmacistInventoryQuerySchema.safeParse({
      search: url.searchParams.get("search") ?? undefined,
      categoryId: url.searchParams.get("categoryId") ?? undefined,
      stock: url.searchParams.get("stock") ?? "ALL",
      expiry: url.searchParams.get("expiry") ?? "ALL",
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 12,
    });

    if (!parsed.success) {
      throw new DomainError(
        "INVALID_QUERY_PARAMS",
        parsed.error.issues[0]?.message ?? "Invalid inventory query parameters.",
        400
      );
    }

    const inventory = await pharmacistServerService.queryInventory(actor, parsed.data);
    return jsonNoStore(inventory);
  } catch (error) {
    return handleRouteError(error, "GET /api/pharmacist/inventory");
  }
}
