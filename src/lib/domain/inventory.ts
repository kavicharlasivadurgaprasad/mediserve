export interface InventoryBatchSnapshot {
  quantityAvailable: number;
  quantityReserved: number;
  expiryDate: Date;
}

export interface ComputedInventorySummary {
  availableUnits: number;
  inStock: boolean;
  nearestExpiryLabel: string;
}

const EXPIRY_MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Computes customer-sellable units using FEFO ordering:
 * - Excludes expired batches (`expiryDate <= now`)
 * - Subtracts reserved units and clamps per-batch net quantity to zero
 * - Uses the earliest valid non-empty batch expiry for display
 */
export function computeAvailableInventory(
  batches: ReadonlyArray<InventoryBatchSnapshot>,
  now: Date = new Date()
): ComputedInventorySummary {
  const nowMs = now.getTime();

  const validBatches = batches
    .filter((batch) => batch.expiryDate.getTime() > nowMs)
    .map((batch) => ({
      expiryDate: batch.expiryDate,
      netUnits: Math.max(0, batch.quantityAvailable - batch.quantityReserved),
    }))
    .filter((batch) => batch.netUnits > 0)
    .sort((a, b) => a.expiryDate.getTime() - b.expiryDate.getTime());

  const availableUnits = validBatches.reduce((sum, batch) => sum + batch.netUnits, 0);
  const earliestBatch = validBatches[0];

  if (availableUnits <= 0 || !earliestBatch) {
    return {
      availableUnits: 0,
      inStock: false,
      nearestExpiryLabel: "Out of stock",
    };
  }

  return {
    availableUnits,
    inStock: true,
    nearestExpiryLabel: EXPIRY_MONTH_FORMATTER.format(earliestBatch.expiryDate),
  };
}
