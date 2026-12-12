import { DomainError } from "@/lib/domain/errors";

/**
 * Neutralizes CSV spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR)
 * and safely double-quote escapes RFC 4180 cells.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildSafeCsv(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<unknown>>
): string {
  const headerLine = headers.map(sanitizeCsvCell).join(",");
  const dataLines = rows.map((row) => row.map(sanitizeCsvCell).join(","));
  return [headerLine, ...dataLines].join("\r\n");
}

const SENSITIVE_KEY_PATTERN = /(password|hash|secret|token|signature|pin|storagekey|creditcard)/i;

export function redactAuditMetadata(value: unknown, depth = 0): Record<string, unknown> {
  if (depth > 3 || typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = "[REDACTED]";
      continue;
    }
    if (typeof val === "object" && val !== null && !Array.isArray(val)) {
      clean[key] = redactAuditMetadata(val, depth + 1);
    } else {
      clean[key] = val;
    }
  }
  return clean;
}

export type StockAdjustmentMode = "STOCK_RECEIVED" | "MANUAL_ADJUSTMENT" | "DAMAGED_WRITE_OFF";

export function assertValidBatchAdjustment(params: {
  mode: StockAdjustmentMode;
  currentAvailable: number;
  currentReserved: number;
  quantityDelta: number;
}): { resultingAvailable: number } {
  const { mode, currentAvailable, currentReserved, quantityDelta } = params;

  if (!Number.isInteger(quantityDelta) || quantityDelta === 0) {
    throw new DomainError(
      "INVALID_ADJUSTMENT_QUANTITY",
      "Quantity change must be a non-zero integer.",
      400
    );
  }

  if (mode === "STOCK_RECEIVED" && quantityDelta < 0) {
    throw new DomainError(
      "INVALID_RECEIPT_QUANTITY",
      "Stock receipt quantity must be positive.",
      400
    );
  }

  if (mode === "DAMAGED_WRITE_OFF" && quantityDelta > 0) {
    throw new DomainError(
      "INVALID_DAMAGE_QUANTITY",
      "Damaged inventory write-off must be a negative quantity reduction.",
      400
    );
  }

  const resultingAvailable = currentAvailable + quantityDelta;
  if (resultingAvailable < 0) {
    throw new DomainError(
      "NEGATIVE_STOCK_FORBIDDEN",
      "Inventory adjustment cannot make batch quantity negative.",
      409
    );
  }

  if (resultingAvailable < currentReserved) {
    throw new DomainError(
      "BELOW_RESERVED_ALLOCATION",
      `Cannot reduce on-hand stock (${resultingAvailable}) below protected reserved/committed units (${currentReserved}).`,
      409
    );
  }

  return { resultingAvailable };
}
