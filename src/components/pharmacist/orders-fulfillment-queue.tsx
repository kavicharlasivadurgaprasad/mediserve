"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatPaiseToINR } from "@/lib/utils";
import type { PaginatedPharmacistOrders } from "@/types/pharmacist";

type StatusTab =
  | "ACTIVE"
  | "AWAITING_PREP"
  | "PROCESSING"
  | "PACKED"
  | "READY_FOR_DISPATCH"
  | "FULFILLMENT_BLOCKED"
  | "COMPLETED"
  | "ALL";

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export function OrdersFulfillmentQueue({
  initialData,
  initialStatus = "ACTIVE",
}: {
  initialData: PaginatedPharmacistOrders;
  initialStatus?: StatusTab;
}) {
  const [data, setData] = React.useState<PaginatedPharmacistOrders>(initialData);
  const [status, setStatus] = React.useState<StatusTab>(initialStatus);
  const [rxFilter, setRxFilter] = React.useState<"ALL" | "RX_ONLY" | "OTC_ONLY">("ALL");
  const [sort, setSort] = React.useState<"CREATED_ASC" | "CREATED_DESC">("CREATED_ASC");
  const [searchInput, setSearchInput] = React.useState("");
  const [appliedSearch, setAppliedSearch] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadOrders = React.useCallback(
    async (opts?: {
      status?: StatusTab;
      rxFilter?: "ALL" | "RX_ONLY" | "OTC_ONLY";
      sort?: "CREATED_ASC" | "CREATED_DESC";
      search?: string;
      page?: number;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const sp = new URLSearchParams({
          status: opts?.status ?? status,
          rxFilter: opts?.rxFilter ?? rxFilter,
          sort: opts?.sort ?? sort,
          page: String(opts?.page ?? data.page),
          pageSize: "10",
        });
        const q = (opts?.search ?? appliedSearch).trim();
        if (q) sp.set("search", q);

        const res = await fetch(`/api/pharmacist/orders?${sp.toString()}`, { cache: "no-store" });
        if (!res.ok) {
          setError("Unable to load fulfillment queue.");
          return;
        }
        const json = (await res.json()) as PaginatedPharmacistOrders;
        setData(json);
      } catch {
        setError("Network error while loading orders.");
      } finally {
        setLoading(false);
      }
    },
    [status, rxFilter, sort, data.page, appliedSearch]
  );

  const tabs: Array<{ id: StatusTab; label: string }> = [
    { id: "ACTIVE", label: "Active Fulfillment" },
    { id: "AWAITING_PREP", label: "Awaiting Prep" },
    { id: "PROCESSING", label: "Processing" },
    { id: "PACKED", label: "Packed" },
    { id: "READY_FOR_DISPATCH", label: "Ready for Dispatch" },
    { id: "FULFILLMENT_BLOCKED", label: "Hold / Blocked" },
    { id: "COMPLETED", label: "Dispatched / Closed" },
    { id: "ALL", label: "All Orders" },
  ];

  return (
    <div className="space-y-5">
      {/* Controls & Search */}
      <div className="space-y-3 rounded-3xl border border-[#DCE6F2] bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatus(tab.id);
                  void loadOrders({ status: tab.id, page: 1 });
                }}
                className={cn(
                  "min-h-[40px] cursor-pointer rounded-xl px-3.5 text-xs font-semibold transition-colors",
                  status === tab.id
                    ? "bg-[#2563EB] text-white"
                    : "bg-[#F8FAFC] text-slate-700 hover:bg-[#EEF4F8]"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadOrders({ page: data.page })}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            <span>Refresh</span>
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput);
            void loadOrders({ search: searchInput, page: 1 });
          }}
          className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-12"
        >
          <div className="relative sm:col-span-5">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search fulfillment orders"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Order number (e.g. ORD-...) or medicine name..."
              className="h-10 bg-[#F8FAFC] pl-9 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <select
              aria-label="Filter prescription requirement"
              value={rxFilter}
              onChange={(e) => {
                const next = e.target.value as "ALL" | "RX_ONLY" | "OTC_ONLY";
                setRxFilter(next);
                void loadOrders({ rxFilter: next, page: 1 });
              }}
              className="h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium text-[#0F172A]"
            >
              <option value="ALL">All Orders (OTC & Rx)</option>
              <option value="RX_ONLY">Prescription Orders Only</option>
              <option value="OTC_ONLY">OTC Orders Only</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <select
              aria-label="Sort orders"
              value={sort}
              onChange={(e) => {
                const next = e.target.value as "CREATED_ASC" | "CREATED_DESC";
                setSort(next);
                void loadOrders({ sort: next, page: 1 });
              }}
              className="h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium text-[#0F172A]"
            >
              <option value="CREATED_ASC">FIFO: Oldest First</option>
              <option value="CREATED_DESC">Newest First</option>
            </select>
          </div>
          <Button type="submit" size="sm" className="h-10 sm:col-span-1">
            Search
          </Button>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <span>{error}</span>
          <button type="button" onClick={() => void loadOrders()} className="font-bold underline">
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-3xl bg-white" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white p-10 text-center">
          <PackageCheck className="h-9 w-9 text-[#2563EB]" />
          <p className="font-display mt-3 text-base font-bold text-[#0F172A]">
            No orders match this fulfillment filter
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Confirmed Cash on Delivery orders appear here automatically for clinical preparation.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {data.items.map((ord) => (
            <article
              key={ord.id}
              data-testid={`pharmacist-order-card-${ord.orderNumber}`}
              className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-2xs transition-all hover:border-[#2563EB]/40"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#0F172A]">
                      {ord.orderNumber}
                    </span>
                    <OrderStatusBadge status={ord.status} />
                    {ord.requiresPrescription ? (
                      <Badge
                        variant={ord.rxReadiness === "APPROVED" ? "emerald" : "danger"}
                        className="gap-1"
                      >
                        {ord.rxReadiness === "APPROVED" ? (
                          <ShieldCheck className="h-3 w-3" />
                        ) : (
                          <ShieldAlert className="h-3 w-3" />
                        )}
                        {ord.rxReadiness === "APPROVED" ? "Rx Verified" : "Rx Blocked"}
                      </Badge>
                    ) : (
                      <Badge variant="neutral">OTC Order</Badge>
                    )}
                    <Badge variant={ord.inventoryReadiness === "ELIGIBLE" ? "sapphire" : "danger"}>
                      {ord.inventoryReadiness === "ELIGIBLE"
                        ? "FEFO Batches Ready"
                        : "Batch Attention Needed"}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    Placed {formatTime(ord.createdAt)} · Dispatch to{" "}
                    <span className="font-semibold text-[#14243D]">
                      {ord.customerFirstName} ({ord.deliveryCity || "Destination"}
                      {ord.deliveryState ? `, ${ord.deliveryState}` : ""})
                    </span>{" "}
                    · Readiness:{" "}
                    <span className="font-medium text-[#0F172A]">{ord.deliveryReadiness}</span>
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-[11px] font-medium text-slate-500">
                      COD Payable ({ord.itemCount} items)
                    </p>
                    <p className="font-display text-base font-bold text-[#0F172A] tabular-nums">
                      {formatPaiseToINR(ord.totalPaise)}
                    </p>
                  </div>
                  <Link
                    href={`/pharmacist/orders/${ord.id}`}
                    data-testid={`open-order-prep-${ord.orderNumber}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    <span>Prepare Order</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {ord.itemsPreview.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-2.5"
                  >
                    <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-white bg-white">
                      <Image
                        src={item.imageUrl}
                        alt={item.medicineName}
                        fill
                        sizes="44px"
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[#0F172A]">
                        {item.medicineName} × {item.quantity}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        Batch {item.batchNumber ?? "—"} · {item.batchStatusLabel}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      {data.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-[#DCE6F2] bg-white px-4 py-3">
          <span className="text-xs text-slate-500 tabular-nums">
            Showing page {data.page} of {data.totalPages} ({data.total} total orders)
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page <= 1 || loading}
              onClick={() => void loadOrders({ page: data.page - 1 })}
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Prev</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page >= data.totalPages || loading}
              onClick={() => void loadOrders({ page: data.page + 1 })}
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
