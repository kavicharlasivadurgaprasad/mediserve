"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Heart, ShoppingBag, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MedicinePackVisual } from "@/components/visuals/medicine-pack-visual";
import { calculateDiscountPercent, formatPaiseToINR } from "@/lib/utils";
import { useCartStore } from "@/stores/cart-store";
import type { WishlistItemView } from "@/types";

export function WishlistPageView({ initialWishlist }: { initialWishlist: WishlistItemView[] }) {
  const prefersReduced = useReducedMotion();
  const applyWishlistItems = useCartStore((s) => s.applyWishlistItems);
  const wishlistItems = useCartStore((s) => s.wishlistItems);
  const wishlistSynced = useCartStore((s) => s.wishlistSynced);
  const isLoadingWishlist = useCartStore((s) => s.isLoadingWishlist);
  const wishlistError = useCartStore((s) => s.wishlistError);
  const pendingIds = useCartStore((s) => s.pendingIds);
  const removeFromWishlist = useCartStore((s) => s.removeFromWishlist);
  const moveWishlistToCart = useCartStore((s) => s.moveWishlistToCart);
  const refreshWishlist = useCartStore((s) => s.refreshWishlist);

  React.useEffect(() => {
    applyWishlistItems(initialWishlist);
  }, [initialWishlist, applyWishlistItems]);

  const propSynced = wishlistSynced;
  const activeItems = propSynced ? wishlistItems : initialWishlist;

  const handleRemove = async (medicineId: string, name: string) => {
    const res = await removeFromWishlist(medicineId);
    if (res.ok) {
      toast(`Removed ${name} from wishlist`);
    } else if (res.reason) {
      toast.error("Unable to remove item", { description: res.reason });
    }
  };

  const handleMoveToCart = async (medicineId: string, name: string) => {
    const res = await moveWishlistToCart(medicineId);
    if (res.ok) {
      toast.success(`Moved ${name} to your cart`);
    } else if (res.reason) {
      toast.error("Cannot move to cart", { description: res.reason });
    }
  };

  if (wishlistError) {
    return (
      <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-10 text-center">
        <AlertTriangle className="mx-auto h-8 w-8 text-rose-600" />
        <h2 className="font-display mt-3 text-lg font-bold text-[#0F172A]">
          Unable to load your wishlist
        </h2>
        <p className="mt-1 text-sm text-slate-600">{wishlistError}</p>
        <Button
          type="button"
          variant="outline"
          className="mt-4"
          onClick={() => void refreshWishlist()}
        >
          Try Again
        </Button>
      </div>
    );
  }

  if (propSynced && isLoadingWishlist && activeItems.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
        {Array.from({ length: 4 }).map((_, idx) => (
          <Skeleton key={idx} className="h-80 w-full rounded-2xl bg-white" />
        ))}
      </div>
    );
  }

  if (activeItems.length === 0) {
    return (
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white px-6 py-16 text-center"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
          <Heart className="h-7 w-7" />
        </div>
        <h2 className="font-display mt-4 text-xl font-bold text-[#0F172A]">
          No saved medicines yet
        </h2>
        <p className="mt-2 max-w-md text-sm text-slate-500">
          Tap the heart icon on any medicine card to keep monthly refills handy across all your
          devices.
        </p>
        <Button asChild className="mt-6 h-11 px-6">
          <Link href="/medicines">Browse Medicines</Link>
        </Button>
      </motion.div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      <AnimatePresence initial={false}>
        {activeItems.map((entry) => {
          const { medicine, isUnavailable } = entry;
          const busy = Boolean(pendingIds[medicine.id]);
          const discount = calculateDiscountPercent(medicine.mrpPaise, medicine.pricePaise);

          return (
            <motion.article
              key={entry.id}
              layout={!prefersReduced}
              initial={prefersReduced ? false : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={prefersReduced ? undefined : { opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.2 }}
              className="group flex h-full flex-col justify-between rounded-2xl border border-[#DCE6F2] bg-white p-5 shadow-xs"
            >
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  {medicine.requiresPrescription ? (
                    <Badge variant="rx">
                      <ShieldAlert className="h-3 w-3" />
                      Rx Required
                    </Badge>
                  ) : (
                    <Badge variant="otc">OTC Safe</Badge>
                  )}

                  <motion.button
                    type="button"
                    disabled={busy}
                    whileHover={prefersReduced ? undefined : { scale: 1.08 }}
                    whileTap={prefersReduced ? undefined : { scale: 0.85 }}
                    aria-label={`Remove ${medicine.name} from wishlist`}
                    onClick={() => void handleRemove(medicine.id, medicine.name)}
                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600 transition-colors hover:bg-rose-100 disabled:opacity-40"
                  >
                    <Heart className="h-4 w-4 fill-rose-500" />
                  </motion.button>
                </div>

                <Link href={`/medicines/${medicine.slug}`} className="block rounded-xl">
                  <MedicinePackVisual
                    form={medicine.form}
                    requiresPrescription={medicine.requiresPrescription}
                    imageUrl={medicine.imageUrl}
                    altText={medicine.images?.[0]?.altText ?? medicine.name}
                  />
                </Link>

                <div className="mt-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold tracking-wider text-[#2563EB] uppercase">
                      {medicine.categoryName}
                    </p>
                    {isUnavailable && (
                      <span className="text-[11px] font-semibold text-rose-600">Out of Stock</span>
                    )}
                  </div>
                  <Link href={`/medicines/${medicine.slug}`} className="mt-1 block">
                    <h3 className="font-display text-base font-semibold text-[#0F172A] hover:text-[#2563EB]">
                      {medicine.name}
                    </h3>
                  </Link>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {medicine.genericName} · {medicine.strength}
                  </p>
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
                  <span className="font-mono text-[11px] text-slate-500">
                    {medicine.nearestExpiryLabel}
                  </span>
                </div>

                <div className="mt-3 flex gap-2">
                  <Button
                    type="button"
                    disabled={busy || isUnavailable}
                    onClick={() => void handleMoveToCart(medicine.id, medicine.name)}
                    className="h-11 flex-1 justify-center text-xs font-semibold disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <ShoppingBag className="h-4 w-4" />
                    <span>{isUnavailable ? "Out of Stock" : "Move to Cart"}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    aria-label={`Delete ${medicine.name} from wishlist`}
                    onClick={() => void handleRemove(medicine.id, medicine.name)}
                    className="h-11 w-11 shrink-0 border-[#DCE6F2] p-0 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </motion.article>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
