import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore, parseJsonBody } from "@/lib/api-response";
import { enforceRateLimit, getClientIp } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { pharmacistDecisionSchema } from "@/lib/validators/prescription";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.PHARMACIST]);
    enforceRateLimit(
      `pharmacist:rx-decision:${actor.userId}`,
      90,
      15 * 60_000,
      "Prescription review decision rate limit exceeded."
    );
    const { id } = await context.params;
    const body = await parseJsonBody(req, pharmacistDecisionSchema);

    const prescription = await prescriptionServerService.applyPharmacistDecision({
      actor,
      prescriptionId: id,
      input: body,
      requestContext: {
        ipAddress: getClientIp(req.headers),
        userAgent: req.headers.get("user-agent") ?? null,
      },
    });

    return jsonNoStore({ prescription });
  } catch (error) {
    return handleRouteError(error, "POST /api/pharmacist/prescriptions/[id]/decision");
  }
}
