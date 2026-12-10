import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { getClientIp } from "@/lib/rate-limit";
import { requireAuth } from "@/lib/rbac";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const prescription = await prescriptionServerService.getPrescriptionForActor(actor, id, {
      ipAddress: getClientIp(req.headers),
      userAgent: req.headers.get("user-agent") ?? null,
    });
    return jsonNoStore({ prescription });
  } catch (error) {
    return handleRouteError(error, "GET /api/prescriptions/[id]");
  }
}
