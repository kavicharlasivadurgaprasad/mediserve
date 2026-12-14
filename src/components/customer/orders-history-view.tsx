"use client";

import { useCallback, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { OrderStatus } from "@prisma/client";
import { motion, MotionConfig } from "motion/react";
import {
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Package,
  RefreshCw,
  Search,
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
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTimeIN, formatPaiseToINR } from "@/lib/utils";
import type { OrderSummaryView, PaginatedCustomerOrders } from "@/types/orders";

const STATUS_FILTER_OPTIONS: Array<{ value: "" | OrderStatus; label: string }> = [
  { value: "", label: "All Orders" },
  { value: OrderStatus.CONFIRMED, label: "Confirmed" },
  { value: OrderStatus.PROCESSING, label: "Processing" },
  { value: OrderStatus.PACKED, label: "Packed" },
  { value: OrderStatus.READY_FOR_DISPATCH, label: "Ready for Dispatch" },
  { value: OrderStatus.OUT_FOR_DELIVERY, label: "Out for Delivery" },
  { value: OrderStatus.DELIVERED, label: "Delivered" },
  { value: OrderStatus.CANCELLED, label: "Cancelled" },
  { value: OrderStatus.DELIVERY_FAILED, label: "Delivery Failed" },
];

export function OrdersHistoryView({
  initialData,
  customerName,
}: {
  initialData: PaginatedCustomerOrders;
  customerName: string;
}) {
  const [data, setData] = useState<PaginatedCustomerOrders>(initialData);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | OrderStatus>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<OrderSummaryView | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const fetchOrders = useCallback(
    async (
      opts: { nextSearch?: string; nextStatus?: "" | OrderStatus; nextPage?: number } = {}
    ) => {
      const qSearch = opts.nextSearch !== undefined ? opts.nextSearch : search;
      const qStatus = opts.nextStatus !== undefined ? opts.nextStatus : statusFilter;
      const qPage = opts.nextPage ?? 1;

      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (qSearch.trim()) params.set("search", qSearch.trim());
        if (qStatus) params.set("status", qStatus);
        params.set("page", String(qPage));
        params.set("pageSize", "10");

        const res = await fetch(`/api/orders?${params.toString()}`, { cache: "no-store" });
        const payload = (await res.json()) as PaginatedCustomerOrders & {
          error?: { message?: string };
        };
        if (!res.ok || !Array.isArray(payload.orders)) {
          setError(payload.error?.message ?? "Unable to load your order history.");
          return;
        }
        setData(payload);
      } catch {
        setError("Network error while loading orders.");
      } finally {
        setLoading(false);
      }
    },
    [search, statusFilter]
  );

  const handleConfirmCancel = async (reason: string) => {
    if (!cancelTarget) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(cancelTarget.id)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const payload = (await res.json()) as {
        error?: { message?: string };
      };
      if (!res.ok) {
        setCancelError(payload.error?.message ?? "Unable to cancel this order.");
        return;
      }

      toast.success(`Order ${cancelTarget.orderNumber} cancelled & stock released`);
      setCancelTarget(null);
      await fetchOrders({ nextPage: data.page });
    } catch {
      setCancelError("Network error while cancelling order.");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-6">
        {/* Search & Status Filters Bar */}
        <div className="rounded-3xl border border-[#DCE6F2] bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchOrders({ nextSearch: search, nextPage: 1 });
              }}
              className="flex flex-1 flex-wrap items-center gap-2"
            >
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by order number (ORD-...) or medicine name"
                  aria-label="Search customer orders"
                  className="min-h-[44px] w-full rounded-2xl border border-slate-200 bg-slate-50 pr-4 pl-10 text-sm text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] rounded-2xl bg-[#14243D] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1E3A63]"
              >
                Search
              </button>
            </form>

            <button
              type="button"
              onClick={() => void fetchOrders({ nextPage: data.page })}
              disabled={loading}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          <div
            className="mt-4 flex flex-wrap gap-2"
            role="group"
            aria-label="Filter by order status"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    setStatusFilter(opt.value);
                    void fetchOrders({ nextStatus: opt.value, nextPage: 1 });
                  }}
                  className={`min-h-[38px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[#2563EB] bg-[#2563EB] text-white"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Error State */}
        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-rose-200 bg-rose-50 p-5 text-rose-900">
            <div className="flex items-center gap-2.5 text-sm font-semibold">
              <AlertCircle className="h-5 w-5 text-rose-600" />
              {error}
            </div>
            <button
              type="button"
              onClick={() => void fetchOrders({ nextPage: data.page })}
              className="min-h-[44px] rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((k) => (
              <div key={k} className="rounded-3xl border border-[#DCE6F2] bg-white p-6">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-5 w-44" />
                  <Skeleton className="h-6 w-28 rounded-full" />
                </div>
                <div className="mt-4 flex gap-3">
                  <Skeleton className="h-14 w-14 rounded-2xl" />
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-56" />
                    <Skeleton className="h-4 w-32" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : data.orders.length === 0 ? (
          /* Empty State */
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white px-6 py-16 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
              <Package className="h-7 w-7" />
            </div>
            <h2 className="font-display mt-4 text-xl font-bold text-[#0F172A]">
              {search || statusFilter
                ? "No matching orders found"
                : `No confirmed orders yet, ${customerName}`}
            </h2>
            <p className="mt-2 max-w-md text-sm text-slate-500">
              {search || statusFilter
                ? "Try clearing your search query or selecting All Orders."
                : "Reserve medicines in checkout and confirm Cash on Delivery to track real-time pharmacy fulfillment here."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {(search || statusFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("");
                    void fetchOrders({ nextSearch: "", nextStatus: "", nextPage: 1 });
                  }}
                  className="min-h-[44px] rounded-full border border-slate-200 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Clear Filters
                </button>
              )}
              <Link
                href="/medicines"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Browse Medicines
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        ) : (
          /* Orders List */
          <div className="space-y-4">
            {data.orders.map((order, idx) => (
              <motion.article
                key={order.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.03 }}
                data-testid={`order-card-${order.orderNumber}`}
                className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs transition hover:border-blue-200 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-[#0F172A]">
                        {order.orderNumber}
                      </span>
                      <OrderStatusBadge status={order.status} />
                      {order.paymentStatus && <PaymentStatusBadge status={order.paymentStatus} />}
                      {order.requiresPrescription && (
                        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                          Rx Verified
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500">
                      Placed on{" "}
                      {formatDateTimeIN(order.createdAt, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}{" "}
                      &middot; {formatPaymentMethodLabel(order.paymentMethod)}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Total Payable
                    </p>
                    <p className="font-display text-lg font-bold text-[#0F172A] tabular-nums">
                      {formatPaiseToINR(order.totalPaise)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex -space-x-2 overflow-hidden">
                      {order.thumbnails.slice(0, 3).map((thumb, tIdx) => (
                        <Image
                          key={`${order.id}-${tIdx}`}
                          src={thumb.imageUrl}
                          alt={thumb.medicineName}
                          width={48}
                          height={48}
                          className="h-12 w-12 rounded-2xl border-2 border-white bg-slate-50 object-cover shadow-xs"
                        />
                      ))}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0F172A]">
                        {order.thumbnails.map((t) => t.medicineName).join(", ")}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {order.itemCount} unit(s) total
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      href={`/orders/${encodeURIComponent(order.id)}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      View Details
                    </Link>
                    <Link
                      href={`/orders/${encodeURIComponent(order.id)}#tracking`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      Track Order
                    </Link>
                    {order.canCancel && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelError(null);
                          setCancelTarget(order);
                        }}
                        data-testid={`cancel-order-btn-${order.orderNumber}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel Order
                      </button>
                    )}
                  </div>
                </div>
              </motion.article>
            ))}

            {/* Pagination */}
            {data.totalPages > 1 && (
              <div className="flex items-center justify-between rounded-2xl border border-[#DCE6F2] bg-white px-4 py-3 text-xs text-slate-600">
                <span className="tabular-nums">
                  Page {data.page} of {data.totalPages} ({data.totalCount} total)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={data.page <= 1 || loading}
                    onClick={() => void fetchOrders({ nextPage: data.page - 1 })}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-50"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={data.page >= data.totalPages || loading}
                    onClick={() => void fetchOrders({ nextPage: data.page + 1 })}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-50"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <CancelOrderDialog
          open={Boolean(cancelTarget)}
          orderNumber={cancelTarget?.orderNumber ?? ""}
          submitting={cancelling}
          error={cancelError}
          onClose={() => setCancelTarget(null)}
          onConfirm={(reason) => void handleConfirmCancel(reason)}
        />
      </div>
    </MotionConfig>
  );
}
