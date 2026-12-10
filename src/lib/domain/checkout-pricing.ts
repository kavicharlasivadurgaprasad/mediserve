import { DomainError } from "@/lib/domain/errors";
import { FREE_DELIVERY_THRESHOLD_PAISE, STANDARD_DELIVERY_FEE_PAISE } from "@/lib/domain/pricing";

export interface CheckoutPricingInputItem {
  medicineId: string;
  quantity: number;
  unitPricePaise: number;
}

export interface CheckoutPricingLineItem extends CheckoutPricingInputItem {
  lineTotalPaise: number;
}

export interface ServerCheckoutPricing {
  currency: "INR";
  subtotalPaise: number;
  deliveryFeePaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  freeDeliveryThresholdPaise: number;
  lineItems: CheckoutPricingLineItem[];
}

/**
 * Computes server-authoritative checkout pricing strictly in integer paise.
 * Synthetic tax policy: catalog medicine prices are inclusive of applicable GST (`taxPaise = 0`).
 * Promotional discounts are not applied (`discountPaise = 0`).
 */
export function calculateServerCheckoutPricing(
  items: ReadonlyArray<CheckoutPricingInputItem>
): ServerCheckoutPricing {
  if (items.length === 0) {
    throw new DomainError("CART_EMPTY", "Cannot calculate pricing for an empty cart.", 400);
  }

  const lineItems: CheckoutPricingLineItem[] = items.map((item) => {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new DomainError("INVALID_QUANTITY", "Quantity must be a positive integer.", 400);
    }
    if (!Number.isInteger(item.unitPricePaise) || item.unitPricePaise <= 0) {
      throw new DomainError(
        "INVALID_PRICE",
        "Medicine unit price must be positive integer paise.",
        400
      );
    }

    return {
      medicineId: item.medicineId,
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      lineTotalPaise: item.quantity * item.unitPricePaise,
    };
  });

  const subtotalPaise = lineItems.reduce((sum, item) => sum + item.lineTotalPaise, 0);
  const deliveryFeePaise =
    subtotalPaise >= FREE_DELIVERY_THRESHOLD_PAISE ? 0 : STANDARD_DELIVERY_FEE_PAISE;
  const discountPaise = 0;
  const taxPaise = 0;
  const totalPaise = subtotalPaise + deliveryFeePaise + taxPaise - discountPaise;

  return {
    currency: "INR",
    subtotalPaise,
    deliveryFeePaise,
    discountPaise,
    taxPaise,
    totalPaise,
    freeDeliveryThresholdPaise: FREE_DELIVERY_THRESHOLD_PAISE,
    lineItems,
  };
}
