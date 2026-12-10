"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Info, MapPin, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPaiseToINR } from "@/lib/utils";
import { useCartStore } from "@/stores/cart-store";
import type { CartPrescriptionEligibility, CartSnapshot, CustomerAddress } from "@/types";

export function CheckoutView({
  initialCart,
  defaultAddress,
  initialEligibility,
}: {
  initialCart: CartSnapshot;
  defaultAddress: CustomerAddress | null;
  initialEligibility: CartPrescriptionEligibility;
}) {
  const applyCartSnapshot = useCartStore((s) => s.applyCartSnapshot);
  const items = useCartStore((s) => s.items);
  const cartTotals = useCartStore((s) => s.cartTotals);
  const [eligibility, setEligibility] =
    React.useState<CartPrescriptionEligibility>(initialEligibility);

  React.useEffect(() => {
    applyCartSnapshot(initialCart);
  }, [initialCart, applyCartSnapshot]);

  const sig = items.map((i) => `${i.medicineId}:${i.quantity}`).join(",");
  React.useEffect(() => {
    if (items.length === 0) return;
    let active = true;
    const controller = new AbortController();
    fetch("/api/cart/eligibility", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { eligibility?: CartPrescriptionEligibility } | null) => {
        if (active && data?.eligibility) setEligibility(data.eligibility);
      })
      .catch(() => {});
    return () => {
      active = false;
      controller.abort();
    };
  }, [sig, items.length]);

  const activeItems =
    items.length > 0 || initialCart.items.length === 0 ? items : initialCart.items;
  const subtotal = items.length > 0 ? cartTotals.subtotalPaise : initialCart.subtotalPaise;
  const deliveryFee = items.length > 0 ? cartTotals.deliveryFeePaise : initialCart.deliveryFeePaise;
  const total = items.length > 0 ? cartTotals.totalPaise : initialCart.totalPaise;
  const hasRx = items.length > 0 ? cartTotals.hasRxItems : initialCart.hasRxItems;

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="space-y-5 lg:col-span-7">
        {/* Server-Verified Prescription Gate Status */}
        <div
          data-testid="checkout-eligibility-gate"
          className={`flex items-start gap-3 rounded-2xl border p-5 text-sm ${
            !hasRx
              ? "border-[#7DD3FC]/60 bg-[#DFF4FF]/65 text-[#14243D]"
              : eligibility.eligibleForCheckout
                ? "border-emerald-200 bg-emerald-50/90 text-emerald-950"
                : "border-amber-200 bg-amber-50/90 text-amber-950"
          }`}
        >
          {!hasRx ? (
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#2563EB]" />
          ) : eligibility.eligibleForCheckout ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          ) : (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          )}
          <div>
            <p className="font-display font-semibold">
              {!hasRx
                ? "Over-the-Counter Order Eligible"
                : eligibility.eligibleForCheckout
                  ? "Pharmacist Prescription Approval Verified"
                  : "Pharmacist Prescription Verification Required Before Payment"}
            </p>
            <p className="mt-1 text-xs leading-relaxed">{eligibility.summaryMessage}</p>
            {eligibility.rxItemsStatus.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs">
                {eligibility.rxItemsStatus.map((row) => (
                  <li key={row.medicineId}>
                    <strong>{row.medicineName}</strong> ({row.requestedQuantity} requested):{" "}
                    {row.reason}
                  </li>
                ))}
              </ul>
            )}
            {hasRx && !eligibility.eligibleForCheckout && (
              <Button asChild size="sm" variant="outline" className="mt-3 bg-white">
                <Link href="/prescriptions">Review / Upload Prescription</Link>
              </Button>
            )}
          </div>
        </div>

        {/* Saved Default Delivery Address Summary */}
        <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Delivery Destination
            </h2>
            <Link
              href="/profile/addresses"
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Manage Addresses
            </Link>
          </div>
          {defaultAddress ? (
            <div className="mt-3 flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF4F8] text-[#2563EB]">
                <MapPin className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#0F172A]">
                    {defaultAddress.recipientName}
                  </span>
                  <Badge variant="sapphire">{defaultAddress.label}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {defaultAddress.line1}
                  {defaultAddress.line2 ? `, ${defaultAddress.line2}` : ""}, {defaultAddress.city},{" "}
                  {defaultAddress.state} – {defaultAddress.postalCode}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{defaultAddress.phone}</p>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">
              No saved delivery address selected yet.{" "}
              <Link href="/profile/addresses" className="font-semibold text-[#2563EB] underline">
                Add a delivery address
              </Link>{" "}
              before placing an order.
            </p>
          )}
        </div>

        {/* Upcoming Checkout Notice */}
        <div className="flex items-start gap-3 rounded-2xl border border-[#DCE6F2] bg-white p-5 text-xs text-slate-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
          <p className="leading-relaxed">
            <strong>Upcoming Checkout Milestone:</strong> Transactional FEFO inventory reservation,
            prescription review gating, and Razorpay Test Mode payment processing arrive in the next
            backend milestones. No order is charged here.
          </p>
        </div>
      </div>

      <aside className="h-fit rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs lg:col-span-5">
        <h2 className="font-display text-lg font-bold text-[#0F172A]">Checkout Summary</h2>

        {activeItems.length === 0 ? (
          <div className="mt-4 text-sm text-slate-500">
            No items in cart yet.{" "}
            <Link href="/medicines" className="font-semibold text-[#2563EB] hover:underline">
              Browse medicines
            </Link>
          </div>
        ) : (
          <>
            <ul className="mt-4 space-y-2.5 border-b border-slate-100 pb-4 text-xs">
              {activeItems.map((entry) => (
                <li key={entry.medicineId} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-medium text-[#0F172A]">
                      {entry.medicine.name} × {entry.quantity}
                    </span>
                    {entry.medicine.requiresPrescription && (
                      <Badge variant="rx" className="ml-2 px-1.5 py-0 text-[10px]">
                        Rx
                      </Badge>
                    )}
                  </div>
                  <span className="font-semibold text-[#0F172A] tabular-nums">
                    {formatPaiseToINR(entry.lineTotalPaise)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Subtotal</dt>
                <dd className="tabular-nums">{formatPaiseToINR(subtotal)}</dd>
              </div>
              <div className="flex justify-between text-slate-600">
                <dt>Delivery</dt>
                <dd className="tabular-nums">
                  {deliveryFee === 0 ? "Free" : formatPaiseToINR(deliveryFee)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2.5 text-base font-bold text-[#0F172A]">
                <dt>Total</dt>
                <dd className="font-display tabular-nums">{formatPaiseToINR(total)}</dd>
              </div>
            </dl>

            <Button
              type="button"
              size="lg"
              disabled={!eligibility.eligibleForCheckout}
              className="mt-6 w-full disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
              onClick={() =>
                toast.info("Eligibility Confirmed — Payments Next Milestone", {
                  description: hasRx
                    ? "Your pharmacist approval passed server verification. FEFO inventory reservation and Razorpay Test Mode arrive in the next milestone."
                    : "OTC order passed eligibility checks. FEFO inventory reservation and Razorpay Test Mode arrive in the next milestone.",
                })
              }
            >
              {!eligibility.eligibleForCheckout
                ? "Blocked Until Prescription Approval"
                : hasRx
                  ? "Prescription Verified (Payments Next Milestone)"
                  : "Eligible for Payment (Next Milestone)"}
            </Button>
          </>
        )}
      </aside>
    </div>
  );
}
