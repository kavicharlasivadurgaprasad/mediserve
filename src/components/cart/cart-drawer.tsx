"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Minus, Plus, ShieldAlert, ShoppingBag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MedicinePackVisual } from "@/components/visuals/medicine-pack-visual";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPaiseToINR } from "@/lib/utils";
import { useCartStore } from "@/stores/cart-store";

export function CartDrawer() {
  const prefersReduced = useReducedMotion();
  const items = useCartStore((s) => s.items);
  const cartTotals = useCartStore((s) => s.cartTotals);
  const isOpen = useCartStore((s) => s.isDrawerOpen);
  const isLoadingCart = useCartStore((s) => s.isLoadingCart);
  const cartError = useCartStore((s) => s.cartError);
  const pendingIds = useCartStore((s) => s.pendingIds);
  const setDrawerOpen = useCartStore((s) => s.setDrawerOpen);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const clearCart = useCartStore((s) => s.clearCart);
  const refreshCart = useCartStore((s) => s.refreshCart);

  const [confirmClear, setConfirmClear] = React.useState(false);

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

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) setConfirmClear(false);
        setDrawerOpen(open);
      }}
    >
      <SheetContent side="right" className="flex flex-col p-0">
        <SheetHeader>
          <div className="flex items-center gap-2.5 pr-8">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#DFF4FF] text-[#2563EB]">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <SheetTitle>Your Care Cart</SheetTitle>
              <SheetDescription>
                {cartTotals.itemCount === 0
                  ? "No medicines added yet"
                  : `${cartTotals.itemCount} item(s) · Synced with your account`}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto bg-[#F8FAFC] px-6 py-5">
          {cartError ? (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center"
            >
              <AlertTriangle className="mx-auto h-6 w-6 text-rose-600" />
              <p className="mt-2 text-sm font-semibold text-[#0F172A]">{cartError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => void refreshCart()}
              >
                Retry
              </Button>
            </div>
          ) : isLoadingCart && items.length === 0 ? (
            <div className="space-y-3" aria-busy="true">
              <Skeleton className="h-16 w-full rounded-2xl bg-[#EEF4F8]" />
              <Skeleton className="h-28 w-full rounded-2xl bg-[#EEF4F8]" />
              <Skeleton className="h-28 w-full rounded-2xl bg-[#EEF4F8]" />
            </div>
          ) : items.length === 0 ? (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex h-full min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#DCE6F2] bg-[#EEF4F8]/70 px-6 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <h3 className="font-display mt-4 text-base font-semibold text-[#0F172A]">
                Your care cart is empty
              </h3>
              <p className="mt-1.5 max-w-xs text-sm text-slate-500">
                Add everyday wellness items or prescription medicines to build your order.
              </p>
              <Button
                asChild
                variant="secondary"
                className="mt-5"
                onClick={() => setDrawerOpen(false)}
              >
                <Link href="/medicines">Browse Medicines</Link>
              </Button>
            </motion.div>
          ) : (
            <div className="space-y-4">
              {/* Free delivery progress bar */}
              <div className="rounded-2xl border border-[#DCE6F2] bg-white p-3.5">
                <div className="flex items-center justify-between text-xs font-medium text-[#14243D]">
                  <span>
                    {cartTotals.deliveryFeePaise === 0
                      ? "Free doorstep delivery unlocked"
                      : `Add ${formatPaiseToINR(cartTotals.amountToFreeDeliveryPaise)} more for free delivery`}
                  </span>
                  <span className="font-mono text-[#2563EB] tabular-nums">
                    {cartTotals.freeDeliveryProgressPercent}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EEF4F8]">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#7DD3FC]"
                    initial={false}
                    animate={{ width: `${cartTotals.freeDeliveryProgressPercent}%` }}
                    transition={{ duration: 0.35, ease: "easeOut" }}
                  />
                </div>
              </div>

              {cartTotals.hasRxItems && (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/85 p-3.5 text-xs text-amber-950">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <p className="leading-relaxed">
                    <strong>Prescription Notice:</strong> Licensed pharmacist review is required
                    before payment for prescription-marked items.
                  </p>
                </div>
              )}

              {cartTotals.hasUnavailableItems && (
                <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs text-rose-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <p className="leading-relaxed">
                    One or more items are out of stock or exceed current valid batch stock. Adjust
                    or remove unavailable items in your cart.
                  </p>
                </div>
              )}

              <AnimatePresence initial={false}>
                {items.map((entry) => {
                  const { medicine, quantity } = entry;
                  const busy = Boolean(pendingIds[medicine.id]);
                  return (
                    <motion.div
                      key={medicine.id}
                      layout={!prefersReduced}
                      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? undefined : { opacity: 0, x: 24 }}
                      transition={{ duration: 0.2 }}
                      className="rounded-2xl border border-[#DCE6F2] bg-white p-4 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <Link
                            href={`/medicines/${medicine.slug}`}
                            onClick={() => setDrawerOpen(false)}
                            className="shrink-0"
                          >
                            <MedicinePackVisual
                              variant="thumb"
                              categorySlug={medicine.categorySlug}
                              imageUrl={medicine.imageUrl}
                              altText={medicine.name}
                            />
                          </Link>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                href={`/medicines/${medicine.slug}`}
                                onClick={() => setDrawerOpen(false)}
                                className="font-display text-sm font-semibold text-[#0F172A] hover:text-[#2563EB]"
                              >
                                {medicine.name}
                              </Link>
                              {medicine.requiresPrescription && (
                                <Badge variant="rx" className="px-2 py-0 text-[10px]">
                                  Rx
                                </Badge>
                              )}
                              {entry.isUnavailable && (
                                <Badge
                                  variant="rx"
                                  className="border-rose-200 bg-rose-50 px-2 py-0 text-[10px] text-rose-700"
                                >
                                  Out of Stock
                                </Badge>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {medicine.strength} · {medicine.packSize} ·{" "}
                              <span className="tabular-nums">
                                {formatPaiseToINR(entry.currentUnitPricePaise)}
                              </span>{" "}
                              each
                            </p>
                            {entry.priceChanged && (
                              <p className="mt-1 text-[11px] font-medium text-amber-700 tabular-nums">
                                Price updated from {formatPaiseToINR(entry.unitPricePaiseAtAdd)} to{" "}
                                {formatPaiseToINR(entry.currentUnitPricePaise)}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Remove ${medicine.name} from cart`}
                          onClick={() => void handleRemove(medicine.id, medicine.name)}
                          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-3 flex items-center justify-between">
                        <div className="inline-flex items-center gap-1 rounded-xl border border-[#DCE6F2] bg-[#EEF4F8] p-1">
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Decrease ${medicine.name} quantity`}
                            onClick={() => void handleQty(medicine.id, quantity - 1)}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] hover:bg-[#DFF4FF] disabled:opacity-40"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-semibold text-[#0F172A] tabular-nums">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase ${medicine.name} quantity`}
                            onClick={() => void handleQty(medicine.id, quantity + 1)}
                            disabled={
                              busy || entry.isUnavailable || quantity >= medicine.availableUnits
                            }
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] hover:bg-[#DFF4FF] disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <span className="font-display text-sm font-bold text-[#0F172A] tabular-nums">
                          {formatPaiseToINR(entry.lineTotalPaise)}
                        </span>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-[#DCE6F2] bg-white px-6 py-5">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-medium text-[#0F172A] tabular-nums">
                  {formatPaiseToINR(cartTotals.subtotalPaise)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Estimated Delivery</span>
                <span className="font-medium text-[#2563EB] tabular-nums">
                  {cartTotals.deliveryFeePaise === 0
                    ? "Free"
                    : formatPaiseToINR(cartTotals.deliveryFeePaise)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2.5 text-base font-bold text-[#0F172A]">
                <span>Estimated Total</span>
                <span className="font-display tabular-nums">
                  {formatPaiseToINR(cartTotals.totalPaise)}
                </span>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <Button asChild size="lg" className="w-full" onClick={() => setDrawerOpen(false)}>
                <Link href="/checkout">Proceed to Checkout Review</Link>
              </Button>
              <div className="flex gap-2">
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => setDrawerOpen(false)}
                >
                  <Link href="/cart">Full Cart View</Link>
                </Button>
                {confirmClear ? (
                  <div className="flex flex-1 gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleClear()}
                      className="flex-1 border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    >
                      Confirm
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmClear(false)}
                      className="px-2 text-slate-500"
                    >
                      Keep
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="flex-1 text-slate-500"
                    onClick={() => setConfirmClear(true)}
                  >
                    Clear Cart
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
