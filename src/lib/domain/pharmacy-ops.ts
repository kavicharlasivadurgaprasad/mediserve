import { computeAvailableInventory } from "@/lib/domain/inventory";

/**
 * Configurable development thresholds for synthetic pharmacy inventory & expiry alerts.
 * These development defaults do not represent legal/regulatory pharmacy storage policy.
 */
export const PHARMACY_LOW_STOCK_THRESHOLD = 15;
export const PHARMACY_EXPIRY_WINDOWS_DAYS = [30, 60, 90] as const;

export type BatchEligibilityStatus =
  | "ELIGIBLE"
  | "NEAR_EXPIRY_30"
  | "NEAR_EXPIRY_60"
  | "NEAR_EXPIRY_90"
  | "EXPIRED"
  | "QUARANTINED"
  | "RECALLED"
  | "INACTIVE"
  | "DEPLETED";

export interface BatchClassification {
  status: BatchEligibilityStatus;
  label: string;
  isSellable: boolean;
  daysUntilExpiry: number;
  netAvailableUnits: number;
}

export function classifyInventoryBatch(
  batch: {
    quantityAvailable: number;
    quantityReserved: number;
    isActive: boolean;
    isQuarantined: boolean;
    isRecalled: boolean;
    expiryDate: Date;
  },
  now: Date = new Date()
): BatchClassification {
  const netAvailableUnits = Math.max(0, batch.quantityAvailable - batch.quantityReserved);
  const diffMs = batch.expiryDate.getTime() - now.getTime();
  const daysUntilExpiry = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (batch.isRecalled) {
    return {
      status: "RECALLED",
      label: "Recalled",
      isSellable: false,
      daysUntilExpiry,
      netAvailableUnits,
    };
  }
  if (batch.isQuarantined) {
    return {
      status: "QUARANTINED",
      label: "Quarantined",
      isSellable: false,
      daysUntilExpiry,
      netAvailableUnits,
    };
  }
  if (!batch.isActive) {
    return {
      status: "INACTIVE",
      label: "Inactive",
      isSellable: false,
      daysUntilExpiry,
      netAvailableUnits,
    };
  }
  if (batch.expiryDate.getTime() <= now.getTime()) {
    return {
      status: "EXPIRED",
      label: "Expired",
      isSellable: false,
      daysUntilExpiry,
      netAvailableUnits,
    };
  }
  if (netAvailableUnits <= 0) {
    return {
      status: "DEPLETED",
      label: "Depleted",
      isSellable: false,
      daysUntilExpiry,
      netAvailableUnits: 0,
    };
  }
  if (daysUntilExpiry <= 30) {
    return {
      status: "NEAR_EXPIRY_30",
      label: "Expires <= 30d",
      isSellable: true,
      daysUntilExpiry,
      netAvailableUnits,
    };
  }
  if (daysUntilExpiry <= 60) {
    return {
      status: "NEAR_EXPIRY_60",
      label: "Expires <= 60d",
      isSellable: true,
      daysUntilExpiry,
      netAvailableUnits,
    };
  }
  if (daysUntilExpiry <= 90) {
    return {
      status: "NEAR_EXPIRY_90",
      label: "Expires <= 90d",
      isSellable: true,
      daysUntilExpiry,
      netAvailableUnits,
    };
  }

  return {
    status: "ELIGIBLE",
    label: "Eligible FEFO",
    isSellable: true,
    daysUntilExpiry,
    netAvailableUnits,
  };
}

/**
 * Uses the exact same checkout FEFO availability rules (`isActive && !isQuarantined && !isRecalled && expiryDate > now`)
 * so pharmacist inventory dashboards never disagree with checkout availability.
 */
export function computePharmacistMedicineStock(
  batches: ReadonlyArray<{
    quantityAvailable: number;
    quantityReserved: number;
    isActive: boolean;
    isQuarantined: boolean;
    isRecalled: boolean;
    expiryDate: Date;
  }>,
  now: Date = new Date(),
  lowStockThreshold: number = PHARMACY_LOW_STOCK_THRESHOLD
) {
  const eligibleBatches = batches.filter(
    (b) => b.isActive && !b.isQuarantined && !b.isRecalled && b.expiryDate.getTime() > now.getTime()
  );
  const summary = computeAvailableInventory(eligibleBatches, now);
  const onHandTotal = batches.reduce((sum, b) => sum + Math.max(0, b.quantityAvailable), 0);
  const reservedTotal = batches.reduce((sum, b) => sum + Math.max(0, b.quantityReserved), 0);

  return {
    ...summary,
    onHandTotal,
    reservedTotal,
    isOutOfStock: summary.availableUnits <= 0,
    isLowStock: summary.availableUnits > 0 && summary.availableUnits <= lowStockThreshold,
  };
}
