"use client";

import Image from "next/image";
import Link from "next/link";
import { motion, MotionConfig } from "motion/react";
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  FileCheck2,
  Info,
  MapPin,
  Package,
  Truck,
} from "lucide-react";
import {
  formatPaymentMethodLabel,
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/orders/order-status-badge";
import { formatPaiseToINR } from "@/lib/utils";
import type { OrderDetailView } from "@/types/orders";

export function OrderConfirmationView({ order }: { order: OrderDetailView }) {
  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-6">
        {/* Hero Sapphire Confirmation Banner */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32 }}
          className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#080D19] via-[#14243D] to-[#1D3B6E] p-6 text-white shadow-lg sm:p-8"
          data-testid="order-confirmation-hero"
        >
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex items-start gap-4">
              <motion.div
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 260, damping: 20, delay: 0.08 }}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
              >
                <CheckCircle2 className="h-8 w-8" />
              </motion.div>
              <div>
                <p className="text-xs font-semibold tracking-widest text-sky-300 uppercase">
                  Order Confirmed
                </p>
                <h2 className="font-display mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                  Thank you! Your order is confirmed.
                </h2>
                <p className="mt-2 text-sm text-slate-200">
                  Order reference{" "}
                  <span
                    className="rounded-lg bg-white/10 px-2.5 py-0.5 font-mono font-semibold text-white"
                    data-testid="confirmed-order-number"
                  >
                    {order.orderNumber}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <OrderStatusBadge status={order.status} />
              {order.payment && <PaymentStatusBadge status={order.payment.status} />}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href={`/orders/${encodeURIComponent(order.id)}`}
              data-testid="track-confirmed-order-link"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8]"
            >
              <Truck className="h-4 w-4" />
              Track Order
            </Link>
            <Link
              href="/medicines"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/25 bg-white/10 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              Continue Shopping
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </motion.section>

        {/* Academic Test Notice */}
        <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50/80 px-4 py-3.5 text-xs text-slate-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
          <p>
            <strong>Academic Synthetic Test Order:</strong> This confirmation uses synthetic
            pharmacy catalogue data and simulated Cash on Delivery status tracking. No real
            medicines or commercial payments are processed.
          </p>
        </div>

        {/* Summary Cards Grid */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
              <div className="flex items-center gap-2.5">
                <Package className="h-5 w-5 text-[#2563EB]" />
                <h3 className="text-lg font-bold text-[#0F172A]">Ordered Medicines</h3>
              </div>
              <div className="mt-4 divide-y divide-slate-100">
                {order.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-4 py-4">
                    <div className="flex items-center gap-3.5">
                      <Image
                        src={item.imageUrl}
                        alt={item.medicineName}
                        width={56}
                        height={56}
                        className="h-14 w-14 shrink-0 rounded-2xl border border-slate-100 bg-slate-50 object-cover"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-[#0F172A]">{item.medicineName}</p>
                          {item.requiresPrescription && (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                              Rx Approved
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {item.packSize} &middot; Qty{" "}
                          <span className="font-semibold text-slate-700 tabular-nums">
                            {item.quantity}
                          </span>{" "}
                          &times;{" "}
                          <span className="tabular-nums">
                            {formatPaiseToINR(item.unitPricePaise)}
                          </span>
                        </p>
                      </div>
                    </div>
                    <p className="text-sm font-bold text-[#0F172A] tabular-nums">
                      {formatPaiseToINR(item.lineTotalPaise)}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {order.requiresPrescription && (
              <div className="rounded-3xl border border-emerald-200 bg-emerald-50/50 p-5 text-xs text-emerald-950">
                <div className="flex items-center gap-2 font-bold">
                  <FileCheck2 className="h-4 w-4 text-emerald-700" />
                  Prescription Clearance Recorded
                </div>
                <p className="mt-1 text-emerald-800">
                  Verified prescription(s):{" "}
                  {order.prescriptions.map((r) => r.referenceCode).join(", ") || "Approved Rx"}
                </p>
              </div>
            )}
          </div>

          <aside className="space-y-6 lg:col-span-4">
            {/* COD Payment Card */}
            <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
              <div className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
                <Banknote className="h-5 w-5 text-[#2563EB]" />
                <h3>Payment Summary</h3>
              </div>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <dt>Method</dt>
                  <dd className="font-semibold text-[#0F172A]">
                    {formatPaymentMethodLabel(order.payment?.method ?? "CASH_ON_DELIVERY")}
                  </dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>Status</dt>
                  <dd
                    className="font-semibold text-amber-700"
                    data-testid="confirmed-payment-status"
                  >
                    {order.payment?.status ?? "PENDING"}
                  </dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>Subtotal</dt>
                  <dd className="tabular-nums">{formatPaiseToINR(order.pricing.subtotalPaise)}</dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>Delivery</dt>
                  <dd className="tabular-nums">
                    {order.pricing.deliveryFeePaise === 0
                      ? "FREE"
                      : formatPaiseToINR(order.pricing.deliveryFeePaise)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-[#0F172A]">
                  <dt>Cash Due on Delivery</dt>
                  <dd className="tabular-nums" data-testid="confirmed-order-total">
                    {formatPaiseToINR(order.pricing.totalPaise)}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Delivery Address Snapshot */}
            <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
              <div className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
                <MapPin className="h-5 w-5 text-[#2563EB]" />
                <h3>Delivery Address</h3>
              </div>
              <div className="mt-3 text-xs leading-relaxed text-slate-600">
                <p className="font-bold text-[#0F172A]">
                  {order.addressSnapshot.label} &mdash; {order.addressSnapshot.recipientName}
                </p>
                <p className="mt-1">{order.addressSnapshot.line1}</p>
                {order.addressSnapshot.line2 && <p>{order.addressSnapshot.line2}</p>}
                <p>
                  {order.addressSnapshot.city}, {order.addressSnapshot.state} &ndash;{" "}
                  {order.addressSnapshot.postalCode}
                </p>
                <p className="mt-1 font-medium text-slate-800">{order.addressSnapshot.phone}</p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </MotionConfig>
  );
}
