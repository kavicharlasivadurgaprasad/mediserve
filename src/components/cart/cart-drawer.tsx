"use client";

import * as React from "react";
import { Minus, Plus, ShieldAlert, ShoppingBag, Trash2 } from "lucide-react";
import { toast } from "sonner";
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

  const handleDemoCheckout = () => {
    toast.info("Frontend Preview Mode", {
      description: hasRxItems
        ? "Rx items detected. In full-stack milestones, checkout enforces Pharmacist Rx approval before Razorpay test payment."
        : "Cart state works locally. Full checkout, PostgreSQL inventory locking & Razorpay Test Mode arrive in Backend milestones.",
    });
  };

  return (
    <Sheet open={isOpen} onOpenChange={setDrawerOpen}>
      <SheetContent side="right" className="flex flex-col p-0">
        <SheetHeader>
          <div className="flex items-center gap-2.5 pr-8">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <SheetTitle>Your Care Cart</SheetTitle>
              <SheetDescription>
                {items.length === 0
                  ? "No medicines added yet"
                  : `${items.reduce((acc, i) => acc + i.quantity, 0)} item(s) · Local demo state`}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {items.length === 0 ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-[#F8FAF9] px-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <h3 className="font-display mt-4 text-base font-semibold text-slate-900">
                Your care cart is empty
              </h3>
              <p className="mt-1.5 max-w-xs text-sm text-slate-500">
                Add OTC essentials or prescription medicines from the homepage to inspect live cart
                controls.
              </p>
              <Button
                type="button"
                variant="secondary"
                className="mt-5"
                onClick={() => setDrawerOpen(false)}
              >
                Explore Products
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {hasRxItems && (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <p className="leading-relaxed">
                    <strong>Pharmacist Rx Gate:</strong> Your cart contains prescription
                    medicine(s). Licensed pharmacist approval is required prior to payment.
                  </p>
                </div>
              )}

              {items.map(({ medicine, quantity }) => (
                <div
                  key={medicine.id}
                  className="rounded-2xl border border-slate-200/90 bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="font-display text-sm font-semibold text-slate-900">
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
                      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-[#F8FAF9] p-1">
                      <button
                        type="button"
                        aria-label={`Decrease ${medicine.name} quantity`}
                        onClick={() => updateQuantity(medicine.id, quantity - 1)}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white text-slate-700 hover:bg-emerald-50"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-semibold text-slate-900 tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${medicine.name} quantity`}
                        onClick={() => updateQuantity(medicine.id, quantity + 1)}
                        disabled={quantity >= medicine.availableUnits}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white text-slate-700 hover:bg-emerald-50 disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <span className="font-display text-sm font-bold text-slate-900 tabular-nums">
                      {formatPaiseToINR(medicine.pricePaise * quantity)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-slate-200 bg-[#F8FAF9] px-6 py-5">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-medium text-slate-900 tabular-nums">
                  {formatPaiseToINR(subtotalPaise)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Cold-Chain Delivery</span>
                <span className="font-medium text-emerald-700 tabular-nums">
                  {deliveryFeePaise === 0 ? "Free" : formatPaiseToINR(deliveryFeePaise)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200/80 pt-2.5 text-base font-bold text-slate-900">
                <span>Estimated Total</span>
                <span className="tabular-nums">{formatPaiseToINR(totalPaise)}</span>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <Button type="button" onClick={handleDemoCheckout} className="w-full">
                {hasRxItems ? "Continue to Rx Gate Preview" : "Proceed to Demo Checkout"}
              </Button>
              <button
                type="button"
                onClick={clearCart}
                className="cursor-pointer py-1 text-xs font-medium text-slate-500 underline-offset-4 hover:text-slate-800 hover:underline"
              >
                Clear demo cart
              </button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
