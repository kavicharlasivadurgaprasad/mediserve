import { NextResponse } from "next/server";
import { handleRouteError } from "@/lib/api-response";
import { getClientIp } from "@/lib/rate-limit";
import { requireAuth } from "@/lib/rbac";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const url = new URL(req.url);
    const documentId = url.searchParams.get("documentId") ?? undefined;

    const file = await prescriptionServerService.streamAuthorizedPrescriptionDocument({
      actor,
      prescriptionId: id,
      documentId,
      requestContext: {
        ipAddress: getClientIp(req.headers),
        userAgent: req.headers.get("user-agent") ?? null,
      },
    });

    const body = new Uint8Array(file.bytes);
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `inline; filename="${file.downloadFilename}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, no-store, max-age=0",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch (error) {
    return handleRouteError(error, "GET /api/prescriptions/[id]/file");
  }
}
