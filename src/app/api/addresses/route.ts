import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { assertSameOriginRequest, requireAuth } from "@/lib/rbac";
import { addressInputSchema } from "@/lib/validators/customer";
import { accountServerService } from "@/services/account.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuth();
    const addresses = await accountServerService.listAddresses(actor.userId);
    return jsonNoStore({ addresses });
  } catch (error) {
    return handleRouteError(error, "GET /api/addresses");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const body = await parseJsonBody(req, addressInputSchema);
    const meta = extractRequestMeta(req);
    const address = await accountServerService.createAddress(actor.userId, body, {
      actorRole: actor.role,
      ...meta,
    });
    return jsonNoStore({ address }, 201);
  } catch (error) {
    return handleRouteError(error, "POST /api/addresses");
  }
}
