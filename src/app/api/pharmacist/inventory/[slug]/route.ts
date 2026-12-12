import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const actor = await requireRole([UserRole.PHARMACIST]);
    const { slug } = await context.params;
    const clean = slug.trim();
    if (!clean || clean.length > 100) {
      throw new DomainError("INVALID_MEDICINE_SLUG", "Invalid medicine identifier.", 400);
    }
    const detail = await pharmacistServerService.getMedicineBatchDetail(actor, clean);
    return jsonNoStore({ detail });
  } catch (error) {
    return handleRouteError(error, "GET /api/pharmacist/inventory/[slug]");
  }
}
