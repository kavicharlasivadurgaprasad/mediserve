"use client";

import * as React from "react";
import Link from "next/link";
import { OrderStatus } from "@prisma/client";
import { ChevronLeft, ChevronRight, RefreshCw, Search, ShieldAlert, XCircle } from "lucide-react";
import { toast } from "sonner";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/orders/order-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPaiseToINR } from "@/lib/utils";
import type { AdminOrderRow } from "@/types/admin";

export function OrdersAdminView({
  initialData,
}: {
  initialData: {
    items: AdminOrderRow[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}) {
  const [data, setData] = React.useState(initialData);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<"ALL" | OrderStatus>("ALL");
  const [reason, setReason] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const load = async (opts?: { page?: number; status?: "ALL" | OrderStatus }) => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        status: opts?.status ?? status,
        page: String(opts?.page ?? data.page),
        pageSize: "12",
      });
      if (search.trim()) sp.set("search", search.trim());
      const res = await fetch(`/api/admin/orders?${sp.toString()}`, { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  };

  const intervene = async (
    orderId: string,
    action: "CANCEL_ORDER" | "CANCEL_INVALID_RX" | "RELEASE_HOLD_TO_PROCESSING"
  ) => {
    if (reason.trim().length < 5) {
      toast.error("Enter intervention reason (min 5 characters) first.");
      return;
    }
    const res = await fetch(`/api/admin/orders/${orderId}/intervene`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reason: reason.trim() }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      toast.error(json.error?.message ?? "Intervention rejected by state machine");
      return;
    }
    toast.success("Order administrative intervention recorded");
    setReason("");
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-3xl border border-[#DCE6F2] bg-white p-4 shadow-2xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load({ page: 1 });
          }}
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-12"
        >
          <div className="relative sm:col-span-5">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search platform orders"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order reference (ORD-...) or customer..."
              className="h-10 bg-[#F8FAFC] pl-9 text-xs"
            />
          </div>
          <div className="sm:col-span-4">
            <select
              aria-label="Filter order status"
              value={status}
              onChange={(e) => {
                const next = e.target.value as "ALL" | OrderStatus;
                setStatus(next);
                void load({ status: next, page: 1 });
              }}
              className="h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium"
            >
              <option value="ALL">All Order States</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="PROCESSING">Processing</option>
              <option value="PACKED">Packed</option>
              <option value="READY_FOR_DISPATCH">Ready for Dispatch</option>
              <option value="FULFILLMENT_BLOCKED">Fulfillment Hold</option>
              <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
              <option value="DELIVERED">Delivered</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
          <Button type="submit" size="sm" className="h-10 sm:col-span-2">
            Apply Filter
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load()}
            className="h-10 sm:col-span-1"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
          <ShieldAlert className="h-4 w-4 text-[#2563EB]" />
          <Input
            aria-label="Intervention audit reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Mandatory audit reason before cancelling or releasing holds (min 5 chars)..."
            className="h-9 max-w-lg bg-[#F8FAFC] text-xs"
          />
          <span className="text-[11px] text-slate-500">
            Role state-machine enforced: Admins cannot bypass packing/delivery steps.
          </span>
        </div>
      </div>

      <div className="space-y-3">
        {data.items.map((o) => (
          <article
            key={o.id}
            data-testid={`admin-order-row-${o.orderNumber}`}
            className="rounded-3xl border border-[#DCE6F2] bg-white p-5 text-xs shadow-2xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#0F172A]">
                    {o.orderNumber}
                  </span>
                  <OrderStatusBadge status={o.status} />
                  {o.paymentStatus && <PaymentStatusBadge status={o.paymentStatus} />}
                  <Badge variant={o.requiresPrescription ? "rx" : "neutral"}>
                    {o.rxStatusLabel}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-600">
                  Customer: <strong>{o.customerName}</strong> · {o.itemSummary} · Partner:{" "}
                  {o.deliveryPartnerName ?? "Unassigned"} ·{" "}
                  {o.createdAt.slice(0, 16).replace("T", " ")} UTC
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display mr-2 text-base font-bold text-[#0F172A] tabular-nums">
                  {formatPaiseToINR(o.totalPaise)}
                </span>
                {o.status === OrderStatus.READY_FOR_DISPATCH && (
                  <Link
                    href="/admin/deliveries"
                    className="inline-flex h-9 items-center rounded-xl bg-[#2563EB] px-3 font-semibold text-white"
                  >
                    Assign Partner
                  </Link>
                )}
                {(o.status === OrderStatus.CONFIRMED ||
                  o.status === OrderStatus.PROCESSING ||
                  o.status === OrderStatus.PACKED ||
                  o.status === OrderStatus.FULFILLMENT_BLOCKED) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void intervene(o.id, "CANCEL_ORDER")}
                    data-testid={`admin-cancel-${o.orderNumber}`}
                    className="border-rose-200 text-rose-700"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Cancel Order</span>
                  </Button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>

      {data.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-[#DCE6F2] bg-white px-4 py-3 text-xs">
          <span>
            Page {data.page} of {data.totalPages} ({data.total} orders)
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page <= 1}
              onClick={() => void load({ page: data.page - 1 })}
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page >= data.totalPages}
              onClick={() => void load({ page: data.page + 1 })}
            >
              Next <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
