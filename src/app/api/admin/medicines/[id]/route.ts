import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { adminMedicineUpdateSchema } from "@/lib/validators/admin";
import { entityIdParamSchema } from "@/lib/validators/customer";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    const { id } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_MEDICINE_ID", "Invalid medicine identifier.", 400);
    }

    const body = await parseJsonBody(req, adminMedicineUpdateSchema);
    const medicine = await adminServerService.updateMedicine(actor, parsedId.data, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ medicine });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/admin/medicines/[id]");
  }
}
