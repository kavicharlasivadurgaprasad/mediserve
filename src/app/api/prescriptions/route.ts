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
import { uploadPrescriptionMetaSchema } from "@/lib/validators/prescription";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuth();
    const prescriptions = await prescriptionServerService.listCustomerPrescriptions(actor.userId);
    return jsonNoStore({ prescriptions });
  } catch (error) {
    return handleRouteError(error, "GET /api/prescriptions");
  }
}

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const ipAddress = getClientIp(req.headers);
    const userAgent = req.headers.get("user-agent") ?? null;

    const rl = checkRateLimit(`rx-upload:${actor.userId}:${ipAddress}`, 12, 15 * 60 * 1000);
    if (!rl.allowed) {
      return jsonError(
        "RATE_LIMITED",
        "Too many prescription upload attempts. Please try again later.",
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
    const parsedMeta = uploadPrescriptionMetaSchema.safeParse({
      patientName: formData.get("patientName"),
      doctorName: formData.get("doctorName"),
      issuedAt: formData.get("issuedAt"),
      customerNotes: typeof rawNotes === "string" && rawNotes.trim() ? rawNotes : undefined,
    });

    if (!parsedMeta.success) {
      throw parsedMeta.error;
    }

    const fileBuffer = Buffer.from(await fileEntry.arrayBuffer());
    const prescription = await prescriptionServerService.createPrescriptionUpload({
      actor,
      meta: parsedMeta.data,
      fileBuffer,
      claimedMimeType: fileEntry.type,
      originalFilename: fileEntry.name,
      requestContext: { ipAddress, userAgent },
    });

    return jsonNoStore({ prescription }, 201);
  } catch (error) {
    return handleRouteError(error, "POST /api/prescriptions");
  }
}
