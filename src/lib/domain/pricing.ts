export const FREE_DELIVERY_THRESHOLD_PAISE = 49900;
export const STANDARD_DELIVERY_FEE_PAISE = 4900;
export const MAX_CART_ITEM_QUANTITY = 20;

export interface PriceableCartItem {
  unitPricePaise: number;
  quantity: number;
  availableUnits: number;
  inStock: boolean;
  requiresPrescription: boolean;
}

export interface ComputedCartTotals {
  itemCount: number;
  distinctItemCount: number;
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  freeDeliveryProgressPercent: number;
  amountToFreeDeliveryPaise: number;
  hasRxItems: boolean;
  hasUnavailableItems: boolean;
}

/**
 * Computes authoritative cart totals exclusively in integer paise.
 */
export function computeCartTotals(items: ReadonlyArray<PriceableCartItem>): ComputedCartTotals {
  let itemCount = 0;
  let subtotalPaise = 0;
  let hasRxItems = false;
  let hasUnavailableItems = false;

  for (const item of items) {
    itemCount += item.quantity;
    subtotalPaise += item.unitPricePaise * item.quantity;
    if (item.requiresPrescription) {
      hasRxItems = true;
    }
    if (!item.inStock || item.availableUnits <= 0 || item.quantity > item.availableUnits) {
      hasUnavailableItems = true;
    }
  }

  const distinctItemCount = items.length;
  const deliveryFeePaise =
    distinctItemCount === 0 || subtotalPaise >= FREE_DELIVERY_THRESHOLD_PAISE
      ? 0
      : STANDARD_DELIVERY_FEE_PAISE;
  const totalPaise = subtotalPaise + deliveryFeePaise;
  const freeDeliveryProgressPercent = Math.min(
    100,
    Math.round((subtotalPaise / FREE_DELIVERY_THRESHOLD_PAISE) * 100)
  );
  const amountToFreeDeliveryPaise = Math.max(0, FREE_DELIVERY_THRESHOLD_PAISE - subtotalPaise);

  return {
    itemCount,
    distinctItemCount,
    subtotalPaise,
    deliveryFeePaise,
    totalPaise,
    freeDeliveryProgressPercent,
    amountToFreeDeliveryPaise,
    hasRxItems,
    hasUnavailableItems,
  };
}
