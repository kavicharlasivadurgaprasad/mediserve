import { UserRole } from "@prisma/client";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { checkRateLimit } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { adminStaffCreateSchema } from "@/lib/validators/admin";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireRole([UserRole.ADMIN]);
    const staff = await adminServerService.listStaff(actor);
    return jsonNoStore({ staff });
  } catch (error) {
    return handleRouteError(error, "GET /api/admin/staff");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    const rl = checkRateLimit(`admin:staff-provision:${actor.userId}`, 20, 15 * 60_000);
    if (!rl.allowed) {
      throw new DomainError("RATE_LIMITED", "Staff provisioning rate limit exceeded.", 429);
    }
    const body = await parseJsonBody(req, adminStaffCreateSchema);
    const member = await adminServerService.provisionStaffAccount(actor, body, {
      actorRole: actor.role,
      ...extractRequestMeta(req),
    });
    return jsonNoStore({ member }, 201);
  } catch (error) {
    return handleRouteError(error, "POST /api/admin/staff");
  }
}
