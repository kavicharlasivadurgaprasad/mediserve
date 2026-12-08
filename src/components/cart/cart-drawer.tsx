"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Minus, Plus, ShieldAlert, ShoppingBag, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatPaiseToINR } from "@/lib/utils";
import { useCartStore } from "@/stores/cart-store";

const FREE_DELIVERY_THRESHOLD_PAISE = 49900;
const DELIVERY_FEE_PAISE = 4900;

export function CartDrawer() {
  const prefersReduced = useReducedMotion();
  const items = useCartStore((s) => s.items);
  const isOpen = useCartStore((s) => s.isDrawerOpen);
  const setDrawerOpen = useCartStore((s) => s.setDrawerOpen);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const clearCart = useCartStore((s) => s.clearCart);

  const subtotalPaise = items.reduce(
    (sum, item) => sum + item.medicine.pricePaise * item.quantity,
    0
  );
  const hasRxItems = items.some((item) => item.medicine.requiresPrescription);
  const deliveryFeePaise =
    items.length === 0 || subtotalPaise >= FREE_DELIVERY_THRESHOLD_PAISE ? 0 : DELIVERY_FEE_PAISE;
  const totalPaise = subtotalPaise + deliveryFeePaise;
  const progressRatio = Math.min(
    100,
    Math.round((subtotalPaise / FREE_DELIVERY_THRESHOLD_PAISE) * 100)
  );

  return (
    <Sheet open={isOpen} onOpenChange={setDrawerOpen}>
      <SheetContent side="right" className="flex flex-col p-0">
        <SheetHeader>
          <div className="flex items-center gap-2.5 pr-8">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#DFF4FF] text-[#2563EB]">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <SheetTitle>Your Care Cart</SheetTitle>
              <SheetDescription>
                {items.length === 0
                  ? "No medicines added yet"
                  : `${items.reduce((acc, i) => acc + i.quantity, 0)} item(s) · Saved locally in preview`}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto bg-[#F8FAFC] px-6 py-5">
          {items.length === 0 ? (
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
                type="button"
                variant="secondary"
                className="mt-5"
                onClick={() => setDrawerOpen(false)}
              >
                Browse Medicines
              </Button>
            </motion.div>
          ) : (
            <div className="space-y-4">
              {/* Free delivery progress bar */}
              <div className="rounded-2xl border border-[#DCE6F2] bg-white p-3.5">
                <div className="flex items-center justify-between text-xs font-medium text-[#14243D]">
                  <span>
                    {deliveryFeePaise === 0
                      ? "Free doorstep delivery unlocked"
                      : `Add ${formatPaiseToINR(FREE_DELIVERY_THRESHOLD_PAISE - subtotalPaise)} more for free delivery`}
                  </span>
                  <span className="font-mono text-[#2563EB] tabular-nums">{progressRatio}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EEF4F8]">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#7DD3FC]"
                    initial={false}
                    animate={{ width: `${progressRatio}%` }}
                    transition={{ duration: 0.35, ease: "easeOut" }}
                  />
                </div>
              </div>

              {hasRxItems && (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/85 p-3.5 text-xs text-amber-950">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <p className="leading-relaxed">
                    <strong>Prescription Notice:</strong> Licensed pharmacist review is required
                    before payment for prescription-marked items.
                  </p>
                </div>
              )}

              <AnimatePresence initial={false}>
                {items.map(({ medicine, quantity }) => (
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
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="font-display text-sm font-semibold text-[#0F172A]">
                            {medicine.name}
                          </h4>
                          {medicine.requiresPrescription && (
                            <Badge variant="rx" className="px-2 py-0 text-[10px]">
                              Rx
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {medicine.strength} · {medicine.packSize}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${medicine.name} from cart`}
                        onClick={() => removeItem(medicine.id)}
                        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <div className="inline-flex items-center gap-1 rounded-xl border border-[#DCE6F2] bg-[#EEF4F8] p-1">
                        <button
                          type="button"
                          aria-label={`Decrease ${medicine.name} quantity`}
                          onClick={() => updateQuantity(medicine.id, quantity - 1)}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] hover:bg-[#DFF4FF]"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-semibold text-[#0F172A] tabular-nums">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${medicine.name} quantity`}
                          onClick={() => updateQuantity(medicine.id, quantity + 1)}
                          disabled={quantity >= medicine.availableUnits}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] hover:bg-[#DFF4FF] disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <span className="font-display text-sm font-bold text-[#0F172A] tabular-nums">
                        {formatPaiseToINR(medicine.pricePaise * quantity)}
                      </span>
                    </div>
                  </motion.div>
                ))}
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
                  {formatPaiseToINR(subtotalPaise)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Delivery</span>
                <span className="font-medium text-[#2563EB] tabular-nums">
                  {deliveryFeePaise === 0 ? "Free" : formatPaiseToINR(deliveryFeePaise)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2.5 text-base font-bold text-[#0F172A]">
                <span>Estimated Total</span>
                <span className="font-display tabular-nums">{formatPaiseToINR(totalPaise)}</span>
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
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="flex-1 text-slate-500"
                  onClick={clearCart}
                >
                  Clear Cart
                </Button>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
