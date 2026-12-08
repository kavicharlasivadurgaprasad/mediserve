"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, Heart, Minus, Plus, ShieldAlert, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MedicinePackVisual } from "@/components/visuals/medicine-pack-visual";
import { calculateDiscountPercent, cn, formatPaiseToINR } from "@/lib/utils";
import { useCartStore } from "@/stores/cart-store";
import type { Medicine } from "@/types";

interface MedicineCardProps {
  medicine: Medicine;
  className?: string;
}

export function MedicineCard({ medicine, className }: MedicineCardProps) {
  const prefersReduced = useReducedMotion();
  const items = useCartStore((s) => s.items);
  const wishlistIds = useCartStore((s) => s.wishlistIds);
  const hasHydrated = useCartStore((s) => s.hasHydrated);
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const toggleWishlist = useCartStore((s) => s.toggleWishlist);

  const cartEntry = hasHydrated
    ? items.find((item) => item.medicine.id === medicine.id)
    : undefined;
  const isWishlisted = hasHydrated ? wishlistIds.includes(medicine.id) : false;
  const discount = calculateDiscountPercent(medicine.mrpPaise, medicine.pricePaise);

  const handleAdd = () => {
    const result = addItem(medicine, 1);
    if (result.added) {
      toast.success(`Added ${medicine.name} to cart`, {
        description: medicine.requiresPrescription
          ? "Note: Pharmacist Rx approval required before payment in full-stack mode."
          : `${medicine.packSize} · ${formatPaiseToINR(medicine.pricePaise)}`,
      });
    } else {
      toast.error("Cannot add item", { description: result.reason });
    }
  };

  const handleWishlist = () => {
    const saved = toggleWishlist(medicine.id);
    toast(saved ? `Saved ${medicine.name} to wishlist` : `Removed ${medicine.name} from wishlist`);
  };

  return (
    <article
      className={cn(
        "group flex h-full flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 hover:border-emerald-300/90 hover:shadow-[0_12px_28px_-10px_rgba(5,150,105,0.14)] sm:p-5",
        className
      )}
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          {medicine.requiresPrescription ? (
            <Badge variant="rx" title="Requires licensed pharmacist prescription approval">
              <ShieldAlert className="h-3 w-3" />
              Rx Required
            </Badge>
          ) : (
            <Badge variant="otc">OTC Safe</Badge>
          )}
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-medium text-slate-500">
              {medicine.nearestExpiryLabel}
            </span>
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.85 }}
              onClick={handleWishlist}
              aria-label={
                isWishlisted
                  ? `Remove ${medicine.name} from wishlist`
                  : `Save ${medicine.name} to wishlist`
              }
              aria-pressed={isWishlisted}
              className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none ${
                isWishlisted
                  ? "border-rose-200 bg-rose-50 text-rose-600"
                  : "border-slate-200 bg-[#F8FAF9] text-slate-400 hover:border-rose-200 hover:text-rose-500"
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${isWishlisted ? "fill-rose-500" : ""}`} />
            </motion.button>
          </div>
        </div>

        <MedicinePackVisual
          form={medicine.form}
          requiresPrescription={medicine.requiresPrescription}
        />

        <div className="mt-4">
          <p className="text-[11px] font-semibold tracking-wider text-emerald-700 uppercase">
            {medicine.categoryName}
          </p>
          <h3 className="font-display mt-1 text-base leading-snug font-semibold text-slate-900">
            {medicine.name}
          </h3>
          <p className="mt-0.5 text-xs font-medium text-slate-600">
            {medicine.genericName} · {medicine.strength}
          </p>
          <p className="mt-1 text-xs text-slate-500">{medicine.packSize}</p>
        </div>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-lg font-bold text-slate-900 tabular-nums">
              {formatPaiseToINR(medicine.pricePaise)}
            </span>
            {discount > 0 && (
              <span className="text-xs text-slate-400 tabular-nums line-through">
                {formatPaiseToINR(medicine.mrpPaise)}
              </span>
            )}
          </div>
          {discount > 0 && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums">
              {discount}% off
            </span>
          )}
        </div>

        <div className="mt-3">
          {cartEntry ? (
            <div className="flex h-11 items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-2">
              <button
                type="button"
                aria-label={`Decrease quantity of ${medicine.name}`}
                onClick={() => updateQuantity(medicine.id, cartEntry.quantity - 1)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-slate-700 shadow-xs transition-colors hover:bg-emerald-100 hover:text-emerald-900 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 tabular-nums">
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                {cartEntry.quantity} in cart
              </span>
              <button
                type="button"
                aria-label={`Increase quantity of ${medicine.name}`}
                onClick={() => updateQuantity(medicine.id, cartEntry.quantity + 1)}
                disabled={cartEntry.quantity >= medicine.availableUnits}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-slate-700 shadow-xs transition-colors hover:bg-emerald-100 hover:text-emerald-900 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Button
              type="button"
              onClick={handleAdd}
              className="w-full"
              size="default"
              aria-label={`Add ${medicine.name} to cart`}
            >
              <ShoppingBag className="h-4 w-4" />
              Add to Cart
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

export function MedicineCardSkeleton() {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5">
      <div>
        <div className="mb-3 flex justify-between">
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-4 w-16" />
        </div>
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="mt-4 h-3 w-24" />
        <Skeleton className="mt-2 h-5 w-3/4" />
        <Skeleton className="mt-1.5 h-4 w-1/2" />
      </div>
      <div className="mt-5 border-t border-slate-100 pt-4">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="mt-3 h-11 w-full rounded-xl" />
      </div>
    </div>
  );
}
