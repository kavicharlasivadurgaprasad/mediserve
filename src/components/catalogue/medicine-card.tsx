"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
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
  const pendingIds = useCartStore((s) => s.pendingIds);
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const toggleWishlist = useCartStore((s) => s.toggleWishlist);

  const isPending = Boolean(pendingIds[medicine.id]);
  const cartEntry = hasHydrated
    ? items.find((item) => item.medicine.id === medicine.id)
    : undefined;
  const isWishlisted = hasHydrated ? wishlistIds.includes(medicine.id) : false;
  const discount = calculateDiscountPercent(medicine.mrpPaise, medicine.pricePaise);

  const handleAdd = async () => {
    const result = await addItem(medicine, 1);
    if (result.added) {
      toast.success(`Added ${medicine.name} to cart`, {
        description: medicine.requiresPrescription
          ? "Prescription verification will be required prior to payment."
          : `${medicine.packSize} · ${formatPaiseToINR(medicine.pricePaise)}`,
      });
    } else {
      toast.error("Cannot add item", { description: result.reason });
    }
  };

  const handleWishlist = async () => {
    const result = await toggleWishlist(medicine.id, medicine);
    if (result.ok) {
      toast(
        result.saved
          ? `Saved ${medicine.name} to wishlist`
          : `Removed ${medicine.name} from wishlist`
      );
    } else {
      toast.error("Wishlist update failed", { description: result.reason });
    }
  };

  const handleStepperChange = async (nextQty: number) => {
    const result = await updateQuantity(medicine.id, nextQty);
    if (!result.ok && result.reason) {
      toast.error("Cannot update quantity", { description: result.reason });
    }
  };

  return (
    <motion.article
      whileHover={prefersReduced ? undefined : { y: -5, rotateX: 1.4, rotateY: -1.4 }}
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      style={{ transformPerspective: 900 }}
      className={cn(
        "group flex h-full flex-col justify-between rounded-2xl border border-[#DCE6F2] bg-white p-4 shadow-[0_2px_8px_rgba(15,23,42,0.04)] transition-shadow duration-200 hover:border-[#7DD3FC] hover:shadow-[0_18px_36px_-14px_rgba(37,99,235,0.2)] sm:p-5",
        className
      )}
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          {medicine.requiresPrescription ? (
            <Badge variant="rx" title="Requires pharmacist prescription verification">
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
              whileHover={prefersReduced ? undefined : { scale: 1.1 }}
              whileTap={prefersReduced ? undefined : { scale: 0.82 }}
              onClick={handleWishlist}
              aria-label={
                isWishlisted
                  ? `Remove ${medicine.name} from wishlist`
                  : `Save ${medicine.name} to wishlist`
              }
              aria-pressed={isWishlisted}
              className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none ${
                isWishlisted
                  ? "border-rose-200 bg-rose-50 text-rose-600"
                  : "border-slate-200 bg-[#F8FAFC] text-slate-400 hover:border-rose-200 hover:text-rose-500"
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${isWishlisted ? "fill-rose-500" : ""}`} />
            </motion.button>
          </div>
        </div>

        <Link
          href={`/medicines/${medicine.slug}`}
          prefetch={false}
          className="block rounded-xl focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
        >
          <MedicinePackVisual
            form={medicine.form}
            requiresPrescription={medicine.requiresPrescription}
            imageUrl={medicine.imageUrl}
            altText={medicine.images?.[0]?.altText ?? medicine.name}
          />
        </Link>

        <div className="mt-4">
          <p className="text-[11px] font-semibold tracking-wider text-[#2563EB] uppercase">
            {medicine.categoryName}
          </p>
          <Link
            href={`/medicines/${medicine.slug}`}
            prefetch={false}
            className="mt-1 block rounded-md focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
          >
            <h3 className="font-display text-base leading-snug font-semibold text-[#0F172A] transition-colors group-hover:text-[#2563EB]">
              {medicine.name}
            </h3>
          </Link>
          <p className="mt-0.5 text-xs font-medium text-slate-600">
            {medicine.genericName} · {medicine.strength}
          </p>
          <p className="mt-1 text-xs text-slate-500">{medicine.packSize}</p>
        </div>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-lg font-bold text-[#0F172A] tabular-nums">
              {formatPaiseToINR(medicine.pricePaise)}
            </span>
            {discount > 0 && (
              <span className="text-xs text-slate-400 tabular-nums line-through">
                {formatPaiseToINR(medicine.mrpPaise)}
              </span>
            )}
          </div>
          {discount > 0 && (
            <span className="rounded-full bg-[#DFF4FF] px-2 py-0.5 text-[11px] font-semibold text-[#14243D] tabular-nums">
              {discount}% off
            </span>
          )}
        </div>

        <div className="mt-3">
          <AnimatePresence mode="wait" initial={false}>
            {cartEntry ? (
              <motion.div
                key="stepper"
                initial={prefersReduced ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={prefersReduced ? undefined : { opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.16 }}
                className="flex h-11 items-center justify-between rounded-xl border border-[#7DD3FC]/70 bg-[#EEF4F8] px-2"
              >
                <button
                  type="button"
                  aria-label={`Decrease quantity of ${medicine.name}`}
                  onClick={() => void handleStepperChange(cartEntry.quantity - 1)}
                  disabled={isPending}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] shadow-xs transition-colors hover:bg-[#DFF4FF] hover:text-[#2563EB] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none disabled:opacity-50"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#14243D] tabular-nums">
                  <Check className="h-3.5 w-3.5 text-[#2563EB]" />
                  {cartEntry.quantity} in cart
                </span>
                <button
                  type="button"
                  aria-label={`Increase quantity of ${medicine.name}`}
                  onClick={() => void handleStepperChange(cartEntry.quantity + 1)}
                  disabled={isPending || cartEntry.quantity >= medicine.availableUnits}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] shadow-xs transition-colors hover:bg-[#DFF4FF] hover:text-[#2563EB] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="add-btn"
                initial={prefersReduced ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={prefersReduced ? undefined : { opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.16 }}
              >
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleAdd()}
                  disabled={isPending || !medicine.inStock || medicine.availableUnits <= 0}
                  className="h-11 w-full justify-center border-[#DCE6F2] font-semibold hover:border-[#2563EB] hover:bg-[#2563EB] hover:text-white disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-500 disabled:opacity-100 disabled:hover:border-slate-200 disabled:hover:bg-slate-100 disabled:hover:text-slate-500"
                >
                  <ShoppingBag className="h-4 w-4" />
                  <span>{medicine.inStock ? "Add to Cart" : "Out of Stock"}</span>
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.article>
  );
}

export function MedicineCardSkeleton() {
  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-[#DCE6F2] bg-white p-5">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <Skeleton className="h-5 w-20 rounded-full bg-[#EEF4F8]" />
          <Skeleton className="h-8 w-8 rounded-full bg-[#EEF4F8]" />
        </div>
        <Skeleton className="h-36 w-full rounded-xl bg-[#EEF4F8]" />
        <Skeleton className="mt-4 h-3 w-24 bg-[#EEF4F8]" />
        <Skeleton className="mt-2 h-5 w-4/5 bg-[#EEF4F8]" />
        <Skeleton className="mt-1.5 h-3.5 w-3/5 bg-[#EEF4F8]" />
      </div>
      <div className="mt-5 border-t border-slate-100 pt-4">
        <Skeleton className="h-6 w-20 bg-[#EEF4F8]" />
        <Skeleton className="mt-3 h-11 w-full rounded-xl bg-[#EEF4F8]" />
      </div>
    </div>
  );
}
