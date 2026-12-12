import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { requireRole } from "@/lib/rbac";
import { entityIdParamSchema } from "@/lib/validators/customer";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const { id } = await context.params;
    const parsedId = entityIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new DomainError("INVALID_CUSTOMER_ID", "Invalid customer identifier.", 400);
    }
    const customer = await adminServerService.getCustomerDetail(actor, parsedId.data);
    return jsonNoStore({ customer });
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/customers/[id]");
  }
}
