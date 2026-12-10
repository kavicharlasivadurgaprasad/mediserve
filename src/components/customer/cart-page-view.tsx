"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Info,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MedicinePackVisual } from "@/components/visuals/medicine-pack-visual";
import { formatPaiseToINR } from "@/lib/utils";
import { useCartStore } from "@/stores/cart-store";
import type { CartPrescriptionEligibility, CartSnapshot } from "@/types";

export function CartPageView({
  initialCart,
  initialEligibility,
}: {
  initialCart: CartSnapshot;
  initialEligibility: CartPrescriptionEligibility;
}) {
  const prefersReduced = useReducedMotion();
  const applyCartSnapshot = useCartStore((s) => s.applyCartSnapshot);
  const cartId = useCartStore((s) => s.cartId);
  const items = useCartStore((s) => s.items);
  const cartTotals = useCartStore((s) => s.cartTotals);
  const hasPriceChanges = useCartStore((s) => s.hasPriceChanges);
  const isLoadingCart = useCartStore((s) => s.isLoadingCart);
  const cartError = useCartStore((s) => s.cartError);
  const pendingIds = useCartStore((s) => s.pendingIds);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const clearCart = useCartStore((s) => s.clearCart);
  const refreshCart = useCartStore((s) => s.refreshCart);

  const initialSignature = React.useMemo(
    () => initialCart.items.map((i) => `${i.medicineId}:${i.quantity}`).join(","),
    [initialCart.items]
  );
  const [eligibility, setEligibility] =
    React.useState<CartPrescriptionEligibility>(initialEligibility);
  const [confirmClear, setConfirmClear] = React.useState(false);

  React.useEffect(() => {
    applyCartSnapshot(initialCart);
  }, [initialCart, applyCartSnapshot]);

  const propSynced = cartId === initialCart.cartId;
  const activeItems = propSynced ? items : initialCart.items;
  const activeTotals = propSynced ? cartTotals : initialCart;
  const activePriceChanges = propSynced ? hasPriceChanges : initialCart.hasPriceChanges;
  const activeSignature = activeItems.map((i) => `${i.medicineId}:${i.quantity}`).join(",");
  const isMutatingCart = Object.values(pendingIds).some(Boolean);
  const lastVerifiedSignatureRef = React.useRef(initialSignature);

  React.useEffect(() => {
    if (isMutatingCart) return;
    if (activeSignature === lastVerifiedSignatureRef.current) return;

    let active = true;
    const controller = new AbortController();
    fetch("/api/cart/eligibility", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { eligibility?: CartPrescriptionEligibility } | null) => {
        if (active && data?.eligibility) {
          lastVerifiedSignatureRef.current = activeSignature;
          setEligibility(data.eligibility);
        }
      })
      .catch(() => {
        // Retain prior eligibility banner on transient abort
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [isMutatingCart, activeSignature]);

  const handleQty = async (medicineId: string, nextQty: number) => {
    const res = await updateQuantity(medicineId, nextQty);
    if (!res.ok && res.reason) {
      toast.error("Cannot update quantity", { description: res.reason });
    }
  };

  const handleRemove = async (medicineId: string, name: string) => {
    const res = await removeItem(medicineId);
    if (res.ok) {
      toast(`Removed ${name} from cart`);
    } else if (res.reason) {
      toast.error("Failed to remove item", { description: res.reason });
    }
  };

  const handleClear = async () => {
    const res = await clearCart();
    setConfirmClear(false);
    if (res.ok) {
      toast("Your care cart was cleared");
    } else if (res.reason) {
      toast.error("Failed to clear cart", { description: res.reason });
    }
  };

  if (cartError) {
    return (
      <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-10 text-center">
        <AlertTriangle className="mx-auto h-8 w-8 text-rose-600" />
        <h2 className="font-display mt-3 text-lg font-bold text-[#0F172A]">
          Unable to load your cart
        </h2>
        <p className="mt-1 text-sm text-slate-600">{cartError}</p>
        <Button type="button" variant="outline" className="mt-4" onClick={() => void refreshCart()}>
          Try Again
        </Button>
      </div>
    );
  }

  if (propSynced && isLoadingCart && activeItems.length === 0 && initialCart.items.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12" aria-busy="true">
        <div className="space-y-4 lg:col-span-8">
          <Skeleton className="h-32 w-full rounded-2xl bg-white" />
          <Skeleton className="h-32 w-full rounded-2xl bg-white" />
        </div>
        <Skeleton className="h-72 w-full rounded-3xl bg-white lg:col-span-4" />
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
          <ShoppingBag className="h-7 w-7" />
        </div>
        <h2 className="font-display mt-4 text-xl font-bold text-[#0F172A]">
          Your care cart is currently empty
        </h2>
        <p className="mt-2 max-w-md text-sm text-slate-500">
          Browse healthcare essentials or search for prescription formulations to save items across
          your sessions.
        </p>
        <Button asChild className="mt-6 h-11 px-6">
          <Link href="/medicines">Continue Shopping</Link>
        </Button>
      </motion.div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-8">
        {activeTotals.hasRxItems && (
          <div
            data-testid="cart-rx-eligibility-banner"
            className={`flex flex-col gap-3 rounded-2xl border p-4 text-xs sm:flex-row sm:items-start sm:justify-between ${
              eligibility.eligibleForCheckout
                ? "border-emerald-200 bg-emerald-50/90 text-emerald-950"
                : "border-amber-200 bg-amber-50/90 text-amber-950"
            }`}
          >
            <div className="flex items-start gap-3">
              {eligibility.eligibleForCheckout ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              ) : (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              )}
              <div>
                <p className="font-semibold">{eligibility.summaryMessage}</p>
                {eligibility.rxItemsStatus.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {eligibility.rxItemsStatus.map((row) => (
                      <li key={row.medicineId} className="text-[11px]">
                        <strong>{row.medicineName}</strong> (qty {row.requestedQuantity}):{" "}
                        {row.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {!eligibility.eligibleForCheckout && (
              <Button asChild size="sm" variant="outline" className="shrink-0 bg-white">
                <Link href="/prescriptions">
                  <FileUp className="h-3.5 w-3.5" />
                  <span>Upload / Check Rx</span>
                </Link>
              </Button>
            )}
          </div>
        )}

        {activeTotals.hasUnavailableItems && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 p-4 text-xs text-rose-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <p>
              Some items in your cart are currently out of stock or exceed valid non-expired batch
              quantities. Please update quantities or remove unavailable items before checkout.
            </p>
          </div>
        )}

        {activePriceChanges && (
          <div className="flex items-start gap-3 rounded-2xl border border-[#7DD3FC] bg-[#DFF4FF]/60 p-4 text-xs text-[#14243D]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
            <p>
              One or more item prices changed since they were added. Your order summary below
              reflects current PostgreSQL catalogue pricing.
            </p>
          </div>
        )}

        <AnimatePresence initial={false}>
          {activeItems.map((entry) => {
            const { medicine, quantity } = entry;
            const busy = Boolean(pendingIds[medicine.id]);

            return (
              <motion.article
                key={medicine.id}
                layout={!prefersReduced}
                initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, x: 24 }}
                transition={{ duration: 0.2 }}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#DCE6F2] bg-white p-5 shadow-xs sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-4">
                  <Link
                    href={`/medicines/${medicine.slug}`}
                    className="shrink-0 overflow-hidden rounded-xl border border-[#DCE6F2]"
                  >
                    <MedicinePackVisual
                      variant="thumb"
                      categorySlug={medicine.categorySlug}
                      imageUrl={medicine.imageUrl}
                      altText={medicine.name}
                      className="h-20 w-20"
                    />
                  </Link>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/medicines/${medicine.slug}`}
                        className="font-display text-base font-semibold text-[#0F172A] hover:text-[#2563EB]"
                      >
                        {medicine.name}
                      </Link>
                      {medicine.requiresPrescription ? (
                        <Badge variant="rx">Rx Required</Badge>
                      ) : (
                        <Badge variant="otc">OTC Safe</Badge>
                      )}
                      {entry.isUnavailable && (
                        <Badge variant="rx" className="border-rose-200 bg-rose-50 text-rose-700">
                          Out of Stock
                        </Badge>
                      )}
                      {entry.exceedsAvailableStock && (
                        <Badge variant="rx" className="border-amber-200 bg-amber-50 text-amber-800">
                          Only {medicine.availableUnits} available
                        </Badge>
                      )}
                    </div>

                    <p className="mt-1 text-xs text-slate-500">
                      {medicine.genericName} · {medicine.strength} · {medicine.packSize}
                    </p>
                    <p className="mt-1 text-xs font-medium text-slate-700 tabular-nums">
                      Unit price: {formatPaiseToINR(entry.currentUnitPricePaise)}
                    </p>
                    {entry.priceChanged && (
                      <p className="mt-1 text-xs font-semibold text-amber-700 tabular-nums">
                        Price updated from {formatPaiseToINR(entry.unitPricePaiseAtAdd)} to{" "}
                        {formatPaiseToINR(entry.currentUnitPricePaise)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="inline-flex items-center gap-1 rounded-xl border border-[#DCE6F2] bg-[#EEF4F8] p-1">
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Decrease ${medicine.name}`}
                      onClick={() => void handleQty(medicine.id, quantity - 1)}
                      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] transition-colors hover:bg-[#DFF4FF] disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center text-xs font-semibold text-[#0F172A] tabular-nums">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase ${medicine.name}`}
                      onClick={() => void handleQty(medicine.id, quantity + 1)}
                      disabled={busy || entry.isUnavailable || quantity >= medicine.availableUnits}
                      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] transition-colors hover:bg-[#DFF4FF] disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <span className="font-display min-w-[74px] text-right text-base font-bold text-[#0F172A] tabular-nums">
                    {formatPaiseToINR(entry.lineTotalPaise)}
                  </span>

                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Remove ${medicine.name}`}
                    onClick={() => void handleRemove(medicine.id, medicine.name)}
                    className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>

        <div className="pt-2">
          <Link
            href="/medicines"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#2563EB] hover:underline"
          >
            Continue Shopping in Catalogue
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <aside className="h-fit rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs lg:col-span-4">
        <h2 className="font-display text-lg font-bold text-[#0F172A]">Order Summary</h2>
        <p className="mt-1 text-xs text-slate-500">
          Authoritative pricing computed on the server from PostgreSQL.
        </p>

        <dl className="mt-5 space-y-2.5 text-sm">
          <div className="flex justify-between text-slate-600">
            <dt>Items ({activeTotals.itemCount})</dt>
            <dd className="font-semibold text-[#0F172A] tabular-nums">
              {formatPaiseToINR(activeTotals.subtotalPaise)}
            </dd>
          </div>
          <div className="flex justify-between text-slate-600">
            <dt>Estimated Delivery</dt>
            <dd className="font-semibold text-[#2563EB] tabular-nums">
              {activeTotals.deliveryFeePaise === 0
                ? "Free"
                : formatPaiseToINR(activeTotals.deliveryFeePaise)}
            </dd>
          </div>
          <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-bold text-[#0F172A]">
            <dt>Estimated Total</dt>
            <dd className="font-display tabular-nums">
              {formatPaiseToINR(activeTotals.totalPaise)}
            </dd>
          </div>
        </dl>

        <div className="mt-6 space-y-2.5">
          {activeTotals.hasUnavailableItems ? (
            <Button type="button" disabled size="lg" className="w-full">
              Resolve Unavailable Items First
            </Button>
          ) : !eligibility.eligibleForCheckout && eligibility.requiresPrescription ? (
            <div className="space-y-2">
              <Button type="button" disabled size="lg" className="w-full">
                Pharmacist Approval Required
              </Button>
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link href="/prescriptions">
                  <FileUp className="h-3.5 w-3.5" />
                  Manage Prescription Status
                </Link>
              </Button>
            </div>
          ) : (
            <Button asChild className="w-full" size="lg">
              <Link href="/checkout">
                Continue to Checkout Review
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          )}

          {confirmClear ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/75 p-3 text-center">
              <p className="text-xs font-semibold text-rose-950">
                Clear all items from your saved cart?
              </p>
              <div className="mt-2.5 flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleClear()}
                  className="flex-1 border-rose-200 bg-white text-rose-700 hover:bg-rose-100"
                >
                  Confirm Clear
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmClear(false)}
                  className="flex-1"
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              className="w-full text-slate-500"
              onClick={() => setConfirmClear(true)}
            >
              Clear Cart
            </Button>
          )}
        </div>
      </aside>
    </div>
  );
}
