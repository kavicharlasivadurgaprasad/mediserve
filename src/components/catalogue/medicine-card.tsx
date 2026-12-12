"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { Check, Heart, Minus, Plus, ShieldAlert, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MedicinePackVisual } from "@/components/visuals/medicine-pack-visual";
import { getCategoryTheme } from "@/lib/category-theme";
import { cn, formatPaiseToINR } from "@/lib/utils";
import { useCartStore } from "@/stores/cart-store";
import type { Medicine } from "@/types";

interface MedicineCardProps {
  medicine: Medicine;
  index?: number;
}

function MedicineCardInner({ medicine, index = 0 }: MedicineCardProps) {
  const prefersReduced = useReducedMotion();
  const [justAdded, setJustAdded] = React.useState(false);
  const items = useCartStore((s) => s.items);
  const wishlistIds = useCartStore((s) => s.wishlistIds);
  const pendingIds = useCartStore((s) => s.pendingIds);
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const toggleWishlist = useCartStore((s) => s.toggleWishlist);

  const cartEntry = items.find((i) => i.medicine.id === medicine.id);
  const qty = cartEntry?.quantity ?? 0;
  const wishlisted = wishlistIds.includes(medicine.id);
  const isBusy = Boolean(pendingIds[medicine.id]);
  const outOfStock = !medicine.inStock || medicine.availableUnits <= 0;
  const lowStock = !outOfStock && medicine.availableUnits <= 6;
  const theme = getCategoryTheme(medicine.categorySlug);

  const handleAdd = async () => {
    const res = await addItem(medicine, 1);
    if (!res.added) {
      toast.error("Unable to update cart", { description: res.reason });
      return;
    }
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1100);
    toast.success(`Added ${medicine.name} to cart`, {
      description: medicine.requiresPrescription
        ? "Pharmacist prescription review will be required prior to checkout payment."
        : `${medicine.packSize} · ${formatPaiseToINR(medicine.pricePaise)}`,
    });
  };

  const handleStep = async (nextQty: number) => {
    const res = await updateQuantity(medicine.id, nextQty);
    if (!res.ok && res.reason) {
      toast.error("Unable to update cart", { description: res.reason });
    }
  };

  const handleWishlist = async () => {
    const res = await toggleWishlist(medicine.id, medicine);
    if (!res.ok) {
      toast.error("Unable to update wishlist", { description: res.reason });
      return;
    }
    toast(res.saved ? `Saved ${medicine.name}` : `Removed ${medicine.name} from wishlist`, {
      description: res.saved ? "Available anytime from your Saved Wishlist." : undefined,
    });
  };

  return (
    <motion.article
      initial={prefersReduced ? false : { opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      whileHover={prefersReduced ? undefined : { y: -4 }}
      transition={{
        duration: 0.35,
        delay: Math.min(index * 0.035, 0.24),
        ease: [0.22, 1, 0.36, 1],
      }}
      data-testid={`medicine-card-${medicine.slug}`}
      className={cn(
        "group relative flex h-full flex-col justify-between overflow-hidden rounded-3xl border border-[#DCE6F2] bg-white p-3 shadow-xs transition-shadow duration-300 hover:border-[#7DD3FC]/90 hover:shadow-[0_20px_44px_-22px_rgba(20,36,61,0.22)]",
        outOfStock && "bg-slate-50/75"
      )}
    >
      {/* Visual Studio Stage (~50% of card height) */}
      <div>
        <div className="relative">
          <Link
            href={`/medicines/${medicine.slug}`}
            aria-label={`Inspect ${medicine.name}`}
            className="block rounded-2xl focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
          >
            <MedicinePackVisual
              form={medicine.form}
              requiresPrescription={medicine.requiresPrescription}
              categorySlug={medicine.categorySlug}
              imageUrl={medicine.imageUrl}
              altText={medicine.images?.[0]?.altText ?? `${medicine.name} product packaging`}
              variant="card"
              className={cn(outOfStock && "opacity-75 grayscale-[20%]")}
            />
          </Link>

          {/* Overlay Top Badges: Rx / OTC + Wishlist Heart */}
          <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-2">
            <div className="pointer-events-auto">
              {medicine.requiresPrescription ? (
                <Badge
                  variant="rx"
                  className="bg-amber-50/95 shadow-xs backdrop-blur-xs"
                  aria-label="Prescription required"
                >
                  <ShieldAlert className="h-3 w-3" />
                  Rx Required
                </Badge>
              ) : (
                <Badge
                  variant="otc"
                  className="bg-white/90 text-[#0F766E] shadow-xs backdrop-blur-xs"
                >
                  OTC Safe
                </Badge>
              )}
            </div>

            <motion.button
              type="button"
              disabled={isBusy}
              whileHover={prefersReduced ? undefined : { scale: 1.1 }}
              whileTap={prefersReduced ? undefined : { scale: 0.84 }}
              onClick={handleWishlist}
              aria-label={
                wishlisted
                  ? `Remove ${medicine.name} from wishlist`
                  : `Save ${medicine.name} to wishlist`
              }
              aria-pressed={wishlisted}
              className={cn(
                "pointer-events-auto inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border shadow-xs backdrop-blur-sm transition-colors focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none disabled:opacity-50",
                wishlisted
                  ? "border-rose-200 bg-rose-50/95 text-rose-500"
                  : "border-white/70 bg-white/85 text-slate-500 hover:border-rose-200 hover:text-rose-500"
              )}
            >
              <Heart
                className={cn("h-4 w-4 transition-all", wishlisted && "scale-110 fill-rose-500")}
              />
            </motion.button>
          </div>

          {/* Bottom-right stock indicator */}
          {(outOfStock || lowStock) && (
            <div className="pointer-events-none absolute right-2.5 bottom-2.5">
              {outOfStock ? (
                <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50/95 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 shadow-xs">
                  Out of Stock
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50/95 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 shadow-xs">
                  Only {medicine.availableUnits} left
                </span>
              )}
            </div>
          )}
        </div>

        {/* Product Details Block */}
        <div className="px-2 pt-3.5 pb-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                "inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase",
                theme.accentBg,
                theme.accentText
              )}
            >
              {medicine.categoryName}
            </span>
            <span className="font-mono text-[10px] font-medium text-slate-400">
              {medicine.nearestExpiryLabel}
            </span>
          </div>

          <Link
            href={`/medicines/${medicine.slug}`}
            className="mt-2 block focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
          >
            <h3 className="font-display line-clamp-1 text-base font-bold text-[#0F172A] transition-colors group-hover:text-[#2563EB]">
              {medicine.name}
            </h3>
          </Link>

          <p className="mt-0.5 line-clamp-1 text-xs font-medium text-slate-600">
            {medicine.genericName} · {medicine.strength}
          </p>
          <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
            {medicine.packSize} · {medicine.manufacturer}
          </p>
        </div>
      </div>

      {/* Footer Price + Action */}
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 px-2 pt-3 pb-1">
        <div>
          <span className="font-display text-lg font-bold tracking-tight text-[#0F172A] tabular-nums">
            {formatPaiseToINR(medicine.pricePaise)}
          </span>
          <p className="text-[10px] font-medium text-slate-500">
            {outOfStock ? "Currently unavailable" : "Inclusive of unit pack"}
          </p>
        </div>

        {outOfStock ? (
          <Button
            type="button"
            disabled
            className="h-11 rounded-xl px-3.5 text-xs font-semibold disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
          >
            Out of Stock
          </Button>
        ) : qty === 0 ? (
          <motion.div whileTap={prefersReduced ? undefined : { scale: 0.95 }} className="shrink-0">
            <Button
              type="button"
              onClick={handleAdd}
              disabled={isBusy}
              className={cn(
                "h-11 cursor-pointer gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors",
                justAdded && "bg-[#15803D] hover:bg-[#15803D]"
              )}
            >
              {justAdded ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Added</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>Add to Cart</span>
                </>
              )}
            </Button>
          </motion.div>
        ) : (
          <div className="flex h-11 items-center gap-1 rounded-xl border border-[#7DD3FC]/70 bg-[#DFF4FF]/45 px-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleStep(qty - 1)}
              aria-label={`Decrease ${medicine.name} quantity`}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-[#14243D] shadow-2xs transition-colors hover:bg-[#EEF4F8] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none disabled:opacity-40"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-6 text-center text-xs font-bold text-[#0F172A] tabular-nums">
              {qty}
            </span>
            <button
              type="button"
              disabled={isBusy || qty >= medicine.availableUnits}
              onClick={() => void handleStep(qty + 1)}
              aria-label={`Increase ${medicine.name} quantity`}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-[#2563EB] text-white shadow-2xs transition-colors hover:bg-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </motion.article>
  );
}

export const MedicineCard = React.memo(MedicineCardInner);

export function MedicineCardSkeleton() {
  return (
    <div className="rounded-3xl border border-[#DCE6F2] bg-white p-3.5" aria-busy="true">
      <Skeleton className="h-48 w-full rounded-2xl bg-[#EEF4F8] sm:h-52" />
      <Skeleton className="mt-4 h-4 w-24 bg-[#EEF4F8]" />
      <Skeleton className="mt-2 h-5 w-40 bg-[#EEF4F8]" />
      <Skeleton className="mt-5 h-11 w-full rounded-xl bg-[#EEF4F8]" />
    </div>
  );
}
