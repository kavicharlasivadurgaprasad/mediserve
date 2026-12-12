import { PrescriptionStatus, UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { pharmacistPrescriptionsQuerySchema } from "@/lib/validators/pharmacist";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireRole([UserRole.PHARMACIST]);
    const url = new URL(req.url);
    const hasAdvancedQuery =
      url.searchParams.has("search") ||
      url.searchParams.has("assignment") ||
      url.searchParams.has("dateFrom") ||
      url.searchParams.has("dateTo") ||
      url.searchParams.has("page") ||
      url.searchParams.has("pageSize") ||
      url.searchParams.get("paginated") === "1";

    if (!hasAdvancedQuery) {
      const rawStatus = url.searchParams.get("status");
      const allowed = new Set<string>(Object.values(PrescriptionStatus));
      const statusFilter =
        rawStatus && allowed.has(rawStatus) ? (rawStatus as PrescriptionStatus) : undefined;
      const prescriptions = await prescriptionServerService.listPharmacistQueue(statusFilter);
      return jsonNoStore({ prescriptions });
    }

    const parsed = pharmacistPrescriptionsQuerySchema.safeParse({
      search: url.searchParams.get("search") ?? undefined,
      status: url.searchParams.get("status") ?? "ALL",
      assignment: url.searchParams.get("assignment") ?? "ALL",
      dateFrom: url.searchParams.get("dateFrom") ?? undefined,
      dateTo: url.searchParams.get("dateTo") ?? undefined,
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 10,
    });

    if (!parsed.success) {
      throw new DomainError(
        "INVALID_QUERY_PARAMS",
        parsed.error.issues[0]?.message ?? "Invalid prescription queue query parameters.",
        400
      );
    }

    const data = await prescriptionServerService.queryPharmacistQueue(actor.userId, parsed.data);
    return jsonNoStore({
      ...data,
      prescriptions: data.items,
    });
  } catch (error) {
    return handleRouteError(error, "GET /api/pharmacist/prescriptions");
  }
}
