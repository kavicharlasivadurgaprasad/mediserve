import { getEnv, getPrescriptionMaxBytes } from "@/lib/env";
import {
  handleRouteError,
  jsonError,
  jsonNoStore,
  readBoundedMultipartFormData,
} from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireAuth } from "@/lib/rbac";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const { id } = await context.params;
    const ipAddress = getClientIp(req.headers);
    const userAgent = req.headers.get("user-agent") ?? null;

    const rl = checkRateLimit(`rx-resubmit:${actor.userId}:${ipAddress}`, 12, 15 * 60 * 1000);
    if (!rl.allowed) {
      return jsonError(
        "RATE_LIMITED",
        "Too many prescription resubmission attempts. Please try again later.",
        429,
        undefined,
        { "Retry-After": String(rl.retryAfterSeconds) }
      );
    }

    const env = getEnv();
    const maxPrescriptionBytes = getPrescriptionMaxBytes(env);
    const maxMb = Math.round((maxPrescriptionBytes / (1024 * 1024)) * 10) / 10;
    const tooLargeMessage = `Prescription document exceeds the ${maxMb} MB maximum file size limit.`;

    const formData = await readBoundedMultipartFormData(
      req,
      maxPrescriptionBytes + 64 * 1024,
      tooLargeMessage
    );

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      throw new DomainError("MISSING_FILE", "Please attach a PDF, JPG, or PNG prescription.", 400);
    }

    if (fileEntry.size > maxPrescriptionBytes) {
      throw new DomainError(
        "FILE_TOO_LARGE",
        `Prescription document exceeds the ${maxMb} MB maximum file size limit.`,
        413
      );
    }

    const rawNotes = formData.get("customerNotes");
    const customerNotes =
      typeof rawNotes === "string" && rawNotes.trim().length > 0
        ? rawNotes.trim().slice(0, 400)
        : undefined;

    const fileBuffer = Buffer.from(await fileEntry.arrayBuffer());
    const prescription = await prescriptionServerService.resubmitPrescriptionDocument({
      actor,
      prescriptionId: id,
      fileBuffer,
      claimedMimeType: fileEntry.type,
      originalFilename: fileEntry.name,
      customerNotes,
      requestContext: { ipAddress, userAgent },
    });

    return jsonNoStore({ prescription }, 200);
  } catch (error) {
    return handleRouteError(error, "POST /api/prescriptions/[id]/resubmit");
  }
}
