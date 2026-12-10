import crypto from "node:crypto";
import { DomainError } from "@/lib/domain/errors";

export const ALLOWED_PRESCRIPTION_MIMES = ["application/pdf", "image/jpeg", "image/png"] as const;

export type AllowedPrescriptionMime = (typeof ALLOWED_PRESCRIPTION_MIMES)[number];

export interface ValidatedPrescriptionFile {
  validatedMimeType: AllowedPrescriptionMime;
  extension: "pdf" | "jpg" | "png";
  fileSizeBytes: number;
  fileSha256: string;
  scanStatus: "VERIFIED_SIGNATURE";
}

const MIME_TO_EXTENSION: Record<AllowedPrescriptionMime, "pdf" | "jpg" | "png"> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

const TEXT_OR_SCRIPT_SIGNATURES = ["<svg", "<?xml", "<html", "<!doctype", "<script", "javascript:"];

function startsWithBytes(buf: Buffer, sig: number[]): boolean {
  if (buf.length < sig.length) return false;
  return sig.every((byte, idx) => buf[idx] === byte);
}

function isDangerousMagicPrefix(buf: Buffer): boolean {
  // Windows PE executable ("MZ"), ELF binary (\x7fELF), ZIP/OOXML ("PK\x03\x04"), Shebang (#!)
  if (startsWithBytes(buf, [0x4d, 0x5a])) return true;
  if (startsWithBytes(buf, [0x7f, 0x45, 0x4c, 0x46])) return true;
  if (startsWithBytes(buf, [0x50, 0x4b, 0x03, 0x04])) return true;
  if (startsWithBytes(buf, [0x23, 0x21])) return true;

  const headSample = buf.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
  return TEXT_OR_SCRIPT_SIGNATURES.some((marker) => headSample.startsWith(marker));
}

function detectMimeFromMagicBytes(buf: Buffer): AllowedPrescriptionMime | null {
  if (isDangerousMagicPrefix(buf)) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A + must include IHDR and IEND chunks
  if (startsWithBytes(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    const hasIhdr = buf.subarray(12, 16).toString("ascii") === "IHDR";
    const hasIend = buf.includes(Buffer.from("IEND"));
    if (!hasIhdr || !hasIend || buf.length < 33) {
      throw new DomainError(
        "MALFORMED_PRESCRIPTION_FILE",
        "The uploaded PNG image appears truncated or malformed.",
        400
      );
    }
    return "image/png";
  }

  // JPEG: FF D8 FF ... ending near FF D9
  if (startsWithBytes(buf, [0xff, 0xd8, 0xff])) {
    const tail = buf.subarray(Math.max(0, buf.length - 64));
    const hasEoi = tail.includes(Buffer.from([0xff, 0xd9]));
    if (!hasEoi || buf.length < 16) {
      throw new DomainError(
        "MALFORMED_PRESCRIPTION_FILE",
        "The uploaded JPEG image appears truncated or malformed.",
        400
      );
    }
    return "image/jpeg";
  }

  // PDF: %PDF-1.x ... with %%EOF or xref/obj markers
  if (startsWithBytes(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    const tail = buf.subarray(Math.max(0, buf.length - 1024)).toString("latin1");
    if (!tail.includes("%%EOF") || buf.length < 32) {
      throw new DomainError(
        "MALFORMED_PRESCRIPTION_FILE",
        "The uploaded PDF file appears malformed or incomplete.",
        400
      );
    }
    return "application/pdf";
  }

  return null;
}

/**
 * Validates file size, magic bytes, and claimed MIME type compatibility.
 * Marks files as VERIFIED_SIGNATURE at the application quarantine boundary;
 * full antivirus scanning (e.g. ClamAV) is documented for production deployment.
 */
export function inspectDocumentQuarantineBoundary(params: {
  buffer: Buffer;
  claimedMimeType?: string | null;
  maxBytes: number;
}): ValidatedPrescriptionFile {
  const { buffer, claimedMimeType, maxBytes } = params;

  if (!buffer || buffer.length === 0) {
    throw new DomainError("EMPTY_FILE", "Uploaded prescription file cannot be empty.", 400);
  }

  if (buffer.length > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new DomainError(
      "FILE_TOO_LARGE",
      `Prescription document exceeds the ${maxMb} MB maximum file size limit.`,
      413
    );
  }

  const detectedMime = detectMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    throw new DomainError(
      "UNSUPPORTED_FILE_TYPE",
      "Only authentic PDF, JPEG, or PNG prescription documents are accepted.",
      400
    );
  }

  const normalizedClaim = (claimedMimeType ?? "").trim().toLowerCase();
  const aliasMap: Record<string, AllowedPrescriptionMime> = {
    "application/pdf": "application/pdf",
    "image/jpeg": "image/jpeg",
    "image/jpg": "image/jpeg",
    "image/png": "image/png",
  };

  if (normalizedClaim.length > 0 && normalizedClaim !== "application/octet-stream") {
    const mappedClaim = aliasMap[normalizedClaim];
    if (!mappedClaim || mappedClaim !== detectedMime) {
      throw new DomainError(
        "MIME_TYPE_MISMATCH",
        "File signature does not match the declared prescription file format.",
        400
      );
    }
  }

  const fileSha256 = crypto.createHash("sha256").update(buffer).digest("hex");

  return {
    validatedMimeType: detectedMime,
    extension: MIME_TO_EXTENSION[detectedMime],
    fileSizeBytes: buffer.length,
    fileSha256,
    scanStatus: "VERIFIED_SIGNATURE",
  };
}

export function sanitizeDisplayFilename(
  rawName: string | null | undefined,
  fallbackExt: string
): string {
  const base = (rawName ?? `prescription.${fallbackExt}`)
    .split(/[/\\]/)
    .pop()
    ?.replace(/[\x00-\x1f\x7f<>:"|?*]/g, "")
    .trim();
  if (!base) {
    return `prescription.${fallbackExt}`;
  }
  return base.slice(0, 120);
}
