import { PrescriptionStatus, UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { requireRole } from "@/lib/rbac";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await requireRole([UserRole.PHARMACIST]);
    const url = new URL(req.url);
    const rawStatus = url.searchParams.get("status");
    const allowed = new Set<string>(Object.values(PrescriptionStatus));
    const statusFilter =
      rawStatus && allowed.has(rawStatus) ? (rawStatus as PrescriptionStatus) : undefined;

    const prescriptions = await prescriptionServerService.listPharmacistQueue(statusFilter);
    return jsonNoStore({ prescriptions });
  } catch (error) {
    return handleRouteError(error, "GET /api/pharmacist/prescriptions");
  }
}
