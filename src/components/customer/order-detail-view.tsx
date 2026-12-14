"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { OrderStatus } from "@prisma/client";
import { motion, MotionConfig } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Box,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  Headphones,
  KeyRound,
  MapPin,
  PackageCheck,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { CancelOrderDialog } from "@/components/orders/cancel-order-dialog";
import {
  formatPaymentMethodLabel,
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/orders/order-status-badge";
import { formatDateIN, formatDateTimeIN, formatPaiseToINR, formatTimeIN } from "@/lib/utils";
import type { OrderDetailView } from "@/types/orders";

const TRACKING_MILESTONES: Array<{
  key: string;
  label: string;
  description: string;
  statuses: OrderStatus[];
  icon: typeof CheckCircle2;
}> = [
  {
    key: "CONFIRMED",
    label: "1. Order Confirmed",
    description: "COD order recorded & inventory committed",
    statuses: [OrderStatus.CONFIRMED],
    icon: ClipboardCheck,
  },
  {
    key: "PROCESSING",
    label: "2. Processing",
    description: "Pharmacist verification & order intake",
    statuses: [OrderStatus.PROCESSING],
    icon: CheckCircle2,
  },
  {
    key: "PACKED",
    label: "3. Packed",
    description: "Sealed tamper-evident pharmacy packaging",
    statuses: [OrderStatus.PACKING, OrderStatus.PACKED],
    icon: Box,
  },
  {
    key: "READY_FOR_DISPATCH",
    label: "4. Ready for Dispatch",
    description: "Staged for courier pickup assignment",
    statuses: [OrderStatus.READY_FOR_DISPATCH, OrderStatus.ASSIGNED_FOR_DELIVERY],
    icon: PackageCheck,
  },
  {
    key: "OUT_FOR_DELIVERY",
    label: "5. Out for Delivery",
    description: "Courier dispatched toward your delivery address",
    statuses: [OrderStatus.OUT_FOR_DELIVERY],
    icon: Truck,
  },
  {
    key: "DELIVERED",
    label: "6. Delivered",
    description: "Handed over cleanly at doorstep",
    statuses: [OrderStatus.DELIVERED],
    icon: CheckCircle2,
  },
];

function getStageIndex(status: OrderStatus): number {
  return TRACKING_MILESTONES.findIndex((m) => m.statuses.includes(status));
}

export function OrderDetailViewClient({ initialOrder }: { initialOrder: OrderDetailView }) {
  const [order, setOrder] = useState<OrderDetailView>(initialOrder);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [regeneratingOtp, setRegeneratingOtp] = useState(false);

  const isActiveOrder =
    order.status === OrderStatus.CONFIRMED ||
    order.status === OrderStatus.PROCESSING ||
    order.status === OrderStatus.PACKING ||
    order.status === OrderStatus.PACKED ||
    order.status === OrderStatus.READY_FOR_DISPATCH ||
    order.status === OrderStatus.ASSIGNED_FOR_DELIVERY ||
    order.status === OrderStatus.OUT_FOR_DELIVERY;

  const refreshOrder = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const payload = (await res.json()) as { order?: OrderDetailView };
      if (payload.order) {
        setOrder(payload.order);
      }
    } finally {
      setRefreshing(false);
    }
  }, [order.id]);

  const handleRegenerateOtp = useCallback(async () => {
    setRegeneratingOtp(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/delivery-otp`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        toast.error(data?.error?.message ?? "Unable to regenerate delivery OTP right now.");
        return;
      }
      await refreshOrder();
      toast.success("Fresh 6-digit delivery verification OTP generated.");
    } finally {
      setRegeneratingOtp(false);
    }
  }, [order.id, refreshOrder]);

  // Lightweight visibility-aware periodic status refresh for active orders (paused in hidden tabs)
  useEffect(() => {
    if (!isActiveOrder) return;
    const refreshIfVisible = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        void refreshOrder();
      }
    };
    const interval = window.setInterval(refreshIfVisible, 15_000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [isActiveOrder, refreshOrder]);

  const currentStageIndex = useMemo(() => {
    const idx = getStageIndex(order.status);
    if (idx >= 0) return idx;
    // If cancelled/failed after progression, derive highest milestone reached from actual DB timeline
    let highest = -1;
    for (const ev of order.timeline) {
      const evIdx = getStageIndex(ev.toStatus);
      if (evIdx > highest) highest = evIdx;
    }
    return highest;
  }, [order.status, order.timeline]);

  const timestampForMilestone = useCallback(
    (statuses: OrderStatus[]): string | null => {
      const found = order.timeline.find((ev) => statuses.includes(ev.toStatus));
      return found ? found.createdAt : null;
    },
    [order.timeline]
  );

  const handleConfirmCancel = async (reason: string) => {
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const payload = (await res.json()) as {
        order?: OrderDetailView;
        error?: { message?: string };
      };
      if (!res.ok || !payload.order) {
        setCancelError(payload.error?.message ?? "Unable to cancel this order.");
        return;
      }
      setOrder(payload.order);
      setCancelOpen(false);
      toast.success(`Order ${order.orderNumber} cancelled & committed stock released`);
    } catch {
      setCancelError("Network error while cancelling order.");
    } finally {
      setCancelling(false);
    }
  };

  const isTerminalProblem =
    order.status === OrderStatus.CANCELLED ||
    order.status === OrderStatus.CANCELLED_RX_REJECTED ||
    order.status === OrderStatus.DELIVERY_FAILED ||
    order.status === OrderStatus.RETURNED ||
    order.status === OrderStatus.FULFILLMENT_BLOCKED;

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-6">
        {/* Back + Actions Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/orders"
            className="inline-flex min-h-[44px] items-center gap-2 text-xs font-semibold text-[#2563EB] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Order History
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void refreshOrder()}
              disabled={refreshing}
              data-testid="refresh-order-tracking-btn"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh Status
            </button>

            {order.canCancel && (
              <button
                type="button"
                onClick={() => {
                  setCancelError(null);
                  setCancelOpen(true);
                }}
                data-testid="detail-cancel-order-btn"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <XCircle className="h-3.5 w-3.5" />
                Cancel Order
              </button>
            )}
          </div>
        </div>

        {/* Exception Banner (Cancelled / Delivery Failed / Returned) */}
        {isTerminalProblem && (
          <motion.div
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            data-testid="order-exception-banner"
            className="flex items-start gap-3 rounded-3xl border border-rose-200 bg-rose-50/90 p-5 text-rose-950"
          >
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <p className="text-sm font-bold">
                {order.status === OrderStatus.DELIVERY_FAILED
                  ? "Delivery Attempt Unsuccessful"
                  : order.status === OrderStatus.RETURNED
                    ? "Order Returned to Pharmacy"
                    : order.status === OrderStatus.FULFILLMENT_BLOCKED
                      ? "Fulfillment Temporarily Held"
                      : "Order Cancelled"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-rose-900">
                {order.cancellationReason ??
                  order.fulfillmentBlockedReason ??
                  order.delivery?.failureReason ??
                  "See timestamped audit log below for details."}
              </p>
            </div>
          </motion.div>
        )}

        {/* Animated Real-Database Order Tracking Card */}
        <section
          id="tracking"
          className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs sm:p-8"
          data-testid="order-tracking-timeline"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <p className="font-mono text-xs font-semibold text-[#2563EB]">{order.orderNumber}</p>
              <h2 className="font-display mt-1 text-xl font-bold text-[#0F172A]">
                Live Order &amp; Fulfillment Progress
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Synchronized directly from MediServe order &amp; delivery records.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <OrderStatusBadge status={order.status} />
              {order.payment && <PaymentStatusBadge status={order.payment.status} />}
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            {TRACKING_MILESTONES.map((step, index) => {
              const StepIcon = step.icon;
              const isCompleted = !isTerminalProblem
                ? currentStageIndex >= index
                : currentStageIndex >= index && currentStageIndex >= 0;
              const isCurrent = !isTerminalProblem && currentStageIndex === index;
              const ts = timestampForMilestone(step.statuses);

              return (
                <motion.div
                  key={step.key}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: index * 0.04 }}
                  data-testid={`tracking-step-${step.key}`}
                  data-state={isCurrent ? "current" : isCompleted ? "completed" : "pending"}
                  className={`relative rounded-2xl border p-4 transition-colors ${
                    isCurrent
                      ? "border-[#2563EB] bg-blue-50/75 ring-2 ring-[#2563EB]/20"
                      : isCompleted
                        ? "border-emerald-200 bg-emerald-50/60"
                        : "border-slate-200 bg-slate-50/60 opacity-75"
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                      isCurrent
                        ? "bg-[#2563EB] text-white"
                        : isCompleted
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    <StepIcon className="h-4 w-4" />
                  </div>
                  <p className="mt-3 text-xs font-bold text-[#0F172A]">{step.label}</p>
                  <p className="mt-1 text-[11px] leading-snug text-slate-600">{step.description}</p>
                  <p className="mt-2 font-mono text-[10px] font-medium text-slate-500 tabular-nums">
                    {ts
                      ? formatDateTimeIN(ts, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "Pending"}
                  </p>
                </motion.div>
              );
            })}
          </div>

          {/* Exact Timestamped Event History */}
          {order.timeline.length > 0 && (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                Status Event Log
              </p>
              <ul className="mt-3 space-y-2 text-xs">
                {order.timeline.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 text-slate-700"
                  >
                    <span>
                      <strong className="text-[#0F172A]">{ev.toStatus}</strong>
                      {ev.note ? ` — ${ev.note}` : ""}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatDateTimeIN(ev.createdAt, {
                        dateStyle: "short",
                        timeStyle: "medium",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Detailed Breakdown */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
              <h3 className="text-lg font-bold text-[#0F172A]">
                Ordered Items (Historical Snapshot)
              </h3>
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
                          <Link
                            href={`/medicines/${encodeURIComponent(item.medicineSlug)}`}
                            className="text-sm font-bold text-[#0F172A] hover:text-[#2563EB]"
                          >
                            {item.medicineName}
                          </Link>
                          {item.requiresPrescription && (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                              Rx Approved
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {item.packSize} &middot; Qty{" "}
                          <span className="font-semibold text-slate-800 tabular-nums">
                            {item.quantity}
                          </span>{" "}
                          &times;{" "}
                          <span className="tabular-nums">
                            {formatPaiseToINR(item.unitPricePaise)}
                          </span>
                          {item.batchNumber ? ` · Batch ${item.batchNumber}` : ""}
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
              <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
                <div className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
                  <FileCheck2 className="h-5 w-5 text-[#2563EB]" />
                  <h3>Prescription Clearance Summary</h3>
                </div>
                <div className="mt-3 space-y-2">
                  {order.prescriptions.map((rx) => (
                    <div
                      key={rx.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-950"
                    >
                      <span className="font-bold">{rx.referenceCode}</span>
                      <span>
                        Status: <strong>{rx.status}</strong> &middot; Valid until{" "}
                        {formatDateIN(rx.expiresAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <aside className="space-y-6 lg:col-span-4">
            {order.customerOtp && (
              <div
                className="rounded-3xl border border-[#7DD3FC] bg-gradient-to-br from-[#080D19] to-[#14243D] p-6 text-white shadow-sm"
                data-testid="customer-delivery-otp-card"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-base font-bold">
                    <KeyRound className="h-5 w-5 text-[#7DD3FC]" />
                    <h3>Doorstep Verification OTP</h3>
                  </div>
                  <span className="rounded-full bg-[#2563EB]/30 px-2.5 py-0.5 text-[10px] font-semibold text-[#BAE6FD] uppercase">
                    6-Digit PIN
                  </span>
                </div>

                {order.delivery?.partnerName && (
                  <p className="mt-2 text-xs text-slate-300">
                    Assigned Partner:{" "}
                    <strong className="text-white">{order.delivery.partnerName}</strong>
                  </p>
                )}

                {order.customerOtp.isLocked ? (
                  <div className="mt-4 rounded-2xl border border-rose-400/30 bg-rose-950/50 p-3.5 text-xs text-rose-100">
                    OTP verification is temporarily locked due to repeated invalid attempts
                    {order.customerOtp.lockedUntil
                      ? ` until ${formatTimeIN(order.customerOtp.lockedUntil)}`
                      : ""}
                    .
                  </div>
                ) : order.customerOtp.consumed ? (
                  <div className="mt-4 rounded-2xl border border-emerald-400/30 bg-emerald-950/40 p-3.5 text-xs text-emerald-100">
                    Delivery OTP verified and consumed at handover.
                  </div>
                ) : order.customerOtp.otp ? (
                  <div className="mt-4 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-center">
                    <p className="text-[11px] font-medium tracking-wider text-[#BAE6FD] uppercase">
                      Share Only Upon Delivery Arrival
                    </p>
                    <p
                      className="mt-1 font-mono text-3xl font-extrabold tracking-[0.28em] text-white tabular-nums"
                      data-testid="customer-delivery-otp"
                    >
                      {order.customerOtp.otp}
                    </p>
                    {order.customerOtp.expiresAt && (
                      <p className="mt-1.5 text-[11px] text-slate-300 tabular-nums">
                        Expires{" "}
                        {formatDateTimeIN(order.customerOtp.expiresAt, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-950/40 p-3.5 text-xs text-amber-100">
                    Your delivery OTP expired. Generate a fresh OTP below before handover.
                  </div>
                )}

                {order.customerOtp.canRegenerate && (
                  <button
                    type="button"
                    disabled={regeneratingOtp}
                    onClick={() => void handleRegenerateOtp()}
                    data-testid="regenerate-delivery-otp-btn"
                    className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-50"
                  >
                    <RotateCw className={`h-3.5 w-3.5 ${regeneratingOtp ? "animate-spin" : ""}`} />
                    {regeneratingOtp ? "Generating Fresh OTP..." : "Regenerate OTP"}
                  </button>
                )}
              </div>
            )}

            <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
              <div className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
                <Banknote className="h-5 w-5 text-[#2563EB]" />
                <h3>Payment &amp; Pricing</h3>
              </div>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <dt>Payment Method</dt>
                  <dd className="font-semibold text-[#0F172A]">
                    {formatPaymentMethodLabel(order.payment?.method ?? "CASH_ON_DELIVERY")}
                  </dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>Payment Status</dt>
                  <dd className="font-semibold text-[#0F172A]" data-testid="detail-payment-status">
                    {order.payment?.status ?? "PENDING"}
                  </dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>Subtotal</dt>
                  <dd className="tabular-nums">{formatPaiseToINR(order.pricing.subtotalPaise)}</dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>Delivery Charges</dt>
                  <dd className="tabular-nums">
                    {order.pricing.deliveryFeePaise === 0
                      ? "FREE"
                      : formatPaiseToINR(order.pricing.deliveryFeePaise)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-[#0F172A]">
                  <dt>Total Payable</dt>
                  <dd className="tabular-nums">{formatPaiseToINR(order.pricing.totalPaise)}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
              <div className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
                <MapPin className="h-5 w-5 text-[#2563EB]" />
                <h3>Delivery Address Snapshot</h3>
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

            <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 text-xs text-slate-600 shadow-xs">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <Headphones className="h-4 w-4 text-[#2563EB]" />
                <h3>Customer Care &amp; Cancellation Policy</h3>
              </div>
              <p className="mt-2 leading-relaxed">
                {order.canCancel
                  ? "This order can still be cancelled directly before dispatch readiness."
                  : "Orders staged for dispatch or in transit cannot be cancelled self-service."}
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                Academic synthetic portal — contact support desk at support@mediserve.local
              </p>
            </div>
          </aside>
        </div>

        <CancelOrderDialog
          open={cancelOpen}
          orderNumber={order.orderNumber}
          submitting={cancelling}
          error={cancelError}
          onClose={() => setCancelOpen(false)}
          onConfirm={(reason) => void handleConfirmCancel(reason)}
        />
      </div>
    </MotionConfig>
  );
}
