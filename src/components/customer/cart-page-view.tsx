"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Minus, Plus, ShieldAlert, ShoppingBag, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPaiseToINR } from "@/lib/utils";
import { useCartStore } from "@/stores/cart-store";

const FREE_DELIVERY_THRESHOLD_PAISE = 49900;
const DELIVERY_FEE_PAISE = 4900;

export function CartPageView() {
  const items = useCartStore((s) => s.items);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const clearCart = useCartStore((s) => s.clearCart);

  const subtotalPaise = items.reduce((sum, i) => sum + i.medicine.pricePaise * i.quantity, 0);
  const hasRx = items.some((i) => i.medicine.requiresPrescription);
  const deliveryFee =
    items.length === 0 || subtotalPaise >= FREE_DELIVERY_THRESHOLD_PAISE ? 0 : DELIVERY_FEE_PAISE;
  const total = subtotalPaise + deliveryFee;

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white px-6 py-16 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
          <ShoppingBag className="h-7 w-7" />
        </div>
        <h2 className="font-display mt-4 text-xl font-bold text-[#0F172A]">
          Your care cart is currently empty
        </h2>
        <p className="mt-2 max-w-md text-sm text-slate-500">
          Browse healthcare essentials or search for prescription formulations to add items.
        </p>
        <Button asChild className="mt-6">
          <Link href="/medicines">Explore Medicines</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-8">
        {hasRx && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-xs text-amber-950">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p>
              Prescription medicines are included in your cart. Pharmacist review is required before
              payment can proceed.
            </p>
          </div>
        )}

        {items.map(({ medicine, quantity }) => (
          <div
            key={medicine.id}
            className="flex flex-col justify-between gap-4 rounded-2xl border border-[#DCE6F2] bg-white p-5 sm:flex-row sm:items-center"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/medicines/${medicine.slug}`}
                  className="font-display text-base font-semibold text-[#0F172A] hover:text-[#2563EB]"
                >
                  {medicine.name}
                </Link>
                {medicine.requiresPrescription && <Badge variant="rx">Rx Required</Badge>}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {medicine.genericName} · {medicine.strength} · {medicine.packSize}
              </p>
            </div>

            <div className="flex items-center justify-between gap-5 sm:justify-end">
              <div className="inline-flex items-center gap-1 rounded-xl border border-[#DCE6F2] bg-[#EEF4F8] p-1">
                <button
                  type="button"
                  aria-label={`Decrease ${medicine.name}`}
                  onClick={() => updateQuantity(medicine.id, quantity - 1)}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-8 text-center text-xs font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label={`Increase ${medicine.name}`}
                  onClick={() => updateQuantity(medicine.id, quantity + 1)}
                  disabled={quantity >= medicine.availableUnits}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white text-[#0F172A] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <span className="font-display min-w-[70px] text-right text-base font-bold text-[#0F172A] tabular-nums">
                {formatPaiseToINR(medicine.pricePaise * quantity)}
              </span>

              <button
                type="button"
                aria-label={`Remove ${medicine.name}`}
                onClick={() => removeItem(medicine.id)}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <aside className="h-fit rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs lg:col-span-4">
        <h2 className="font-display text-lg font-bold text-[#0F172A]">Order Summary</h2>
        <dl className="mt-4 space-y-2.5 text-sm">
          <div className="flex justify-between text-slate-600">
            <dt>Items Subtotal</dt>
            <dd className="font-semibold text-[#0F172A] tabular-nums">
              {formatPaiseToINR(subtotalPaise)}
            </dd>
          </div>
          <div className="flex justify-between text-slate-600">
            <dt>Estimated Delivery</dt>
            <dd className="font-semibold text-[#2563EB] tabular-nums">
              {deliveryFee === 0 ? "Free" : formatPaiseToINR(deliveryFee)}
            </dd>
          </div>
          <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-bold text-[#0F172A]">
            <dt>Estimated Total</dt>
            <dd className="font-display tabular-nums">{formatPaiseToINR(total)}</dd>
          </div>
        </dl>

        <div className="mt-6 space-y-2.5">
          <Button asChild className="w-full" size="lg">
            <Link href="/checkout">
              Continue to Checkout Review
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button type="button" variant="ghost" className="w-full" onClick={clearCart}>
            Clear Cart
          </Button>
        </div>
      </aside>
    </div>
  );
}
