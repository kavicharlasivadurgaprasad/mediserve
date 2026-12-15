import { describe, expect, it } from "vitest";
import { PrescriptionStatus } from "@prisma/client";
import { DEFAULT_PRESCRIPTION_MAX_BYTES } from "@/lib/env";
import { inspectDocumentQuarantineBoundary } from "@/lib/domain/prescription-file";
import { assertValidPrescriptionTransition } from "@/lib/domain/prescription-state-machine";
import {
  pharmacistDecisionSchema,
  uploadPrescriptionMetaSchema,
} from "@/lib/validators/prescription";

const MINIMAL_VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

const MINIMAL_VALID_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n",
  "latin1"
);

const MINIMAL_VALID_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0xff, 0xd9,
]);

describe("Prescription file signature quarantine inspection", () => {
  const MAX_BYTES = DEFAULT_PRESCRIPTION_MAX_BYTES;

  it("accepts authentic PDF, PNG, and JPEG buffers and computes SHA-256", () => {
    const png = inspectDocumentQuarantineBoundary({
      buffer: MINIMAL_VALID_PNG,
      claimedMimeType: "image/png",
      maxBytes: MAX_BYTES,
    });
    expect(png.validatedMimeType).toBe("image/png");
    expect(png.extension).toBe("png");
    expect(png.fileSha256).toHaveLength(64);

    const pdf = inspectDocumentQuarantineBoundary({
      buffer: MINIMAL_VALID_PDF,
      claimedMimeType: "application/pdf",
      maxBytes: MAX_BYTES,
    });
    expect(pdf.validatedMimeType).toBe("application/pdf");
    expect(pdf.extension).toBe("pdf");

    const jpg = inspectDocumentQuarantineBoundary({
      buffer: MINIMAL_VALID_JPEG,
      claimedMimeType: "image/jpeg",
      maxBytes: MAX_BYTES,
    });
    expect(jpg.validatedMimeType).toBe("image/jpeg");
    expect(jpg.extension).toBe("jpg");
  });

  it("rejects SVG, HTML, executables, spoofed MIME types, malformed files, and oversized buffers", () => {
    expect(() =>
      inspectDocumentQuarantineBoundary({
        buffer: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
        ),
        claimedMimeType: "image/svg+xml",
        maxBytes: MAX_BYTES,
      })
    ).toThrow(/PDF, JPEG, or PNG/);

    expect(() =>
      inspectDocumentQuarantineBoundary({
        buffer: Buffer.from("MZ\x90\x00\x03\x00\x00\x00"),
        claimedMimeType: "application/pdf",
        maxBytes: MAX_BYTES,
      })
    ).toThrow(/PDF, JPEG, or PNG/);

    // PNG bytes claiming to be application/pdf must be rejected as MIME_TYPE_MISMATCH
    expect(() =>
      inspectDocumentQuarantineBoundary({
        buffer: MINIMAL_VALID_PNG,
        claimedMimeType: "application/pdf",
        maxBytes: MAX_BYTES,
      })
    ).toThrow(/does not match/);

    // Truncated PDF missing %%EOF
    expect(() =>
      inspectDocumentQuarantineBoundary({
        buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\n"),
        claimedMimeType: "application/pdf",
        maxBytes: MAX_BYTES,
      })
    ).toThrow(/malformed/);

    // Oversized file rejected
    expect(() =>
      inspectDocumentQuarantineBoundary({
        buffer: Buffer.concat([MINIMAL_VALID_PNG, Buffer.alloc(1024)]),
        claimedMimeType: "image/png",
        maxBytes: 256,
      })
    ).toThrow(/maximum file size/);
  });
});

describe("Prescription state machine & validators", () => {
  it("enforces allowed transitions and feedback rules", () => {
    expect(() =>
      assertValidPrescriptionTransition(
        PrescriptionStatus.PENDING_REVIEW,
        PrescriptionStatus.UNDER_REVIEW
      )
    ).not.toThrow();

    expect(() =>
      assertValidPrescriptionTransition(
        PrescriptionStatus.PENDING_REVIEW,
        PrescriptionStatus.APPROVED
      )
    ).toThrow(/not permitted/);

    expect(() =>
      assertValidPrescriptionTransition(PrescriptionStatus.REJECTED, PrescriptionStatus.APPROVED)
    ).toThrow(/not permitted/);

    expect(() =>
      assertValidPrescriptionTransition(
        PrescriptionStatus.UNDER_REVIEW,
        PrescriptionStatus.REJECTED,
        "no"
      )
    ).toThrow(/feedback reason/);

    expect(() =>
      assertValidPrescriptionTransition(
        PrescriptionStatus.RESUBMISSION_REQUIRED,
        PrescriptionStatus.PENDING_REVIEW
      )
    ).not.toThrow();
  });

  it("validates prescription metadata and manual pharmacist decision payloads", () => {
    const validMeta = uploadPrescriptionMetaSchema.parse({
      patientName: "Ananya Verma",
      doctorName: "Dr. Kavita Menon",
      issuedAt: new Date().toISOString().slice(0, 10),
    });
    expect(validMeta.patientName).toBe("Ananya Verma");

    expect(() =>
      pharmacistDecisionSchema.parse({
        action: "APPROVE",
        approvedItems: [],
      })
    ).toThrow(/Select at least one/);

    expect(() =>
      pharmacistDecisionSchema.parse({
        action: "REJECT",
        feedback: "ok",
      })
    ).toThrow(/Feedback reason/);
  });
});
