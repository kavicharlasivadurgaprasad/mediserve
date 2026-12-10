export interface FefoBatchCandidate {
  id: string;
  medicineId: string;
  batchNumber: string;
  quantityAvailable: number;
  quantityReserved: number;
  expiryDate: Date;
  isActive?: boolean;
  isQuarantined?: boolean;
  isRecalled?: boolean;
}

export interface FefoBatchAllocation {
  batchId: string;
  batchNumber: string;
  quantity: number;
  expiryDate: Date;
}

export type FefoAllocationResult =
  | {
      ok: true;
      allocations: FefoBatchAllocation[];
      totalAvailable: number;
    }
  | {
      ok: false;
      code: "INVALID_QUANTITY" | "OUT_OF_STOCK" | "INSUFFICIENT_STOCK";
      requestedQuantity: number;
      totalAvailable: number;
    };

export function getFefoMinExpiryCutoff(now: Date, minShelfLifeDays: number): Date {
  const safeDays = Math.max(0, Math.floor(minShelfLifeDays));
  return new Date(now.getTime() + safeDays * 86_400_000);
}

export function isBatchEligibleForAllocation(
  batch: FefoBatchCandidate,
  now: Date,
  minShelfLifeDays: number
): boolean {
  if (batch.isActive === false || batch.isQuarantined === true || batch.isRecalled === true) {
    return false;
  }

  const cutoff = getFefoMinExpiryCutoff(now, minShelfLifeDays);
  if (batch.expiryDate.getTime() <= cutoff.getTime()) {
    return false;
  }

  return batch.quantityAvailable - batch.quantityReserved > 0;
}

/**
 * Pure deterministic First-Expired-First-Out (FEFO) inventory batch allocator.
 * Sorts eligible batches strictly by earliest expiryDate ascending, with id ascending
 * as deterministic tie-breaker matching PostgreSQL row-lock acquisition order.
 */
export function allocateFefoBatches(
  medicineId: string,
  requestedQuantity: number,
  batches: ReadonlyArray<FefoBatchCandidate>,
  options: { now?: Date; minShelfLifeDays?: number } = {}
): FefoAllocationResult {
  if (!Number.isInteger(requestedQuantity) || requestedQuantity <= 0) {
    return {
      ok: false,
      code: "INVALID_QUANTITY",
      requestedQuantity,
      totalAvailable: 0,
    };
  }

  const now = options.now ?? new Date();
  const minShelfLifeDays = options.minShelfLifeDays ?? 7;

  const eligible = batches
    .filter(
      (batch) =>
        batch.medicineId === medicineId &&
        isBatchEligibleForAllocation(batch, now, minShelfLifeDays)
    )
    .sort((a, b) => {
      const expiryDiff = a.expiryDate.getTime() - b.expiryDate.getTime();
      if (expiryDiff !== 0) return expiryDiff;
      return a.id.localeCompare(b.id);
    });

  const totalAvailable = eligible.reduce(
    (sum, batch) => sum + Math.max(0, batch.quantityAvailable - batch.quantityReserved),
    0
  );

  if (totalAvailable <= 0) {
    return {
      ok: false,
      code: "OUT_OF_STOCK",
      requestedQuantity,
      totalAvailable: 0,
    };
  }

  if (totalAvailable < requestedQuantity) {
    return {
      ok: false,
      code: "INSUFFICIENT_STOCK",
      requestedQuantity,
      totalAvailable,
    };
  }

  let remaining = requestedQuantity;
  const allocations: FefoBatchAllocation[] = [];

  for (const batch of eligible) {
    if (remaining <= 0) break;
    const unreserved = Math.max(0, batch.quantityAvailable - batch.quantityReserved);
    if (unreserved <= 0) continue;

    const allocateQty = Math.min(remaining, unreserved);
    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      quantity: allocateQty,
      expiryDate: batch.expiryDate,
    });
    remaining -= allocateQty;
  }

  return {
    ok: true,
    allocations,
    totalAvailable,
  };
}
