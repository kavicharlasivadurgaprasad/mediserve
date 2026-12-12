import { UserRole } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  assertValidBatchAdjustment,
  buildSafeCsv,
  redactAuditMetadata,
  sanitizeCsvCell,
} from "@/lib/domain/admin-ops";
import { validateProductImageBuffer } from "@/lib/storage/product-asset-storage";
import { adminStaffCreateSchema } from "@/lib/validators/admin";

describe("Administrator domain security & validation rules", () => {
  it("neutralizes spreadsheet formula injection in CSV exports and escapes quotes safely", () => {
    expect(sanitizeCsvCell("=cmd|' /C calc'!A0")).toBe("\"'=cmd|' /C calc'!A0\"");
    expect(sanitizeCsvCell("+SUM(A1:A2)")).toBe('"\'+SUM(A1:A2)"');
    expect(sanitizeCsvCell("-10+20")).toBe('"\'-10+20"');
    expect(sanitizeCsvCell("@RISK")).toBe('"\'@RISK"');
    expect(sanitizeCsvCell('Amoxy "500mg"')).toBe('"Amoxy ""500mg"""');

    const csv = buildSafeCsv(["Name", "Formula"], [["Safe", "=1+1"]]);
    expect(csv).toBe('"Name","Formula"\r\n"Safe","\'=1+1"');
  });

  it("redacts sensitive authentication and credential metadata keys recursively", () => {
    const clean = redactAuditMetadata({
      email: "user@mediserve.local",
      passwordHash: "$2b$12$abc",
      nested: {
        secretKey: "shh",
        authToken: "tok",
        safeField: 42,
      },
    });
    expect(clean).toEqual({
      email: "user@mediserve.local",
      passwordHash: "[REDACTED]",
      nested: {
        secretKey: "[REDACTED]",
        authToken: "[REDACTED]",
        safeField: 42,
      },
    });
  });

  it("blocks negative stock, wrong adjustment signs, and reductions below reserved units", () => {
    expect(() =>
      assertValidBatchAdjustment({
        mode: "MANUAL_ADJUSTMENT",
        currentAvailable: 20,
        currentReserved: 8,
        quantityDelta: -15,
      })
    ).toThrow(/reserved|committed/i);

    expect(() =>
      assertValidBatchAdjustment({
        mode: "STOCK_RECEIVED",
        currentAvailable: 10,
        currentReserved: 0,
        quantityDelta: -2,
      })
    ).toThrow(/positive/i);

    expect(() =>
      assertValidBatchAdjustment({
        mode: "DAMAGED_WRITE_OFF",
        currentAvailable: 10,
        currentReserved: 0,
        quantityDelta: 5,
      })
    ).toThrow(/negative/i);

    const ok = assertValidBatchAdjustment({
      mode: "MANUAL_ADJUSTMENT",
      currentAvailable: 20,
      currentReserved: 8,
      quantityDelta: -12,
    });
    expect(ok.resultingAvailable).toBe(8);
  });

  it("accepts genuine WebP/PNG product images and rejects SVG/HTML spoofing", () => {
    const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>');
    expect(() => validateProductImageBuffer(svgBuf)).toThrow(/WebP|PNG|JPEG/i);

    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52,
    ]);
    const valid = validateProductImageBuffer(pngHeader);
    expect(valid.mimeType).toBe("image/png");
    expect(valid.ext).toBe("png");
  });

  it("rejects ADMIN role escalation through normal staff creation schema", () => {
    expect(
      adminStaffCreateSchema.safeParse({
        name: "Unauthorized Escalation",
        email: "esc@mediserve.test",
        role: UserRole.ADMIN,
        password: "StrongPassword#2026",
      }).success
    ).toBe(false);

    expect(
      adminStaffCreateSchema.safeParse({
        name: "New Pharmacist",
        email: "pharm.new@mediserve.test",
        role: UserRole.PHARMACIST,
        password: "StrongPassword#2026",
      }).success
    ).toBe(true);
  });
});
