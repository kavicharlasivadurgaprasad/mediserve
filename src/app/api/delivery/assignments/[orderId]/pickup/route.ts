import { UserRole } from "@prisma/client";
import { z } from "zod";
import { extractRequestMeta, handleRouteError, jsonNoStore } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import { orderIdParamSchema } from "@/lib/validators/orders";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

const optionalNoteSchema = z
  .object({
    note: z.string().trim().max(240).optional(),
  })
  .strict();

export async function POST(req: Request, context: { params: Promise<{ orderId: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.DELIVERY_PARTNER]);
    const { orderId } = await context.params;
    const parsedId = orderIdParamSchema.safeParse(orderId);
    if (!parsedId.success) {
      throw new DomainError("INVALID_ORDER_ID", "Invalid order identifier.", 400);
    }

    const raw = await req.text();
    let note: string | undefined;
    if (raw.trim().length > 0) {
      const parsedBody = optionalNoteSchema.safeParse(JSON.parse(raw));
      if (!parsedBody.success) {
        throw new DomainError("VALIDATION_ERROR", "Invalid pickup confirmation payload.", 400);
      }
      note = parsedBody.data.note;
    }

    const meta = extractRequestMeta(req);
    const delivery = await deliveryPartnerService.confirmPharmacyPickup(
      actor,
      parsedId.data,
      note,
      {
        actorRole: actor.role,
        ...meta,
      }
    );
    return jsonNoStore({ delivery });
  } catch (error) {
    return handleRouteError(error, "POST /api/delivery/assignments/[orderId]/pickup");
  }
}
