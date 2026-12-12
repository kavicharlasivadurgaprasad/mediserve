"use client";

import * as React from "react";
import Link from "next/link";
import { DeliveryStatus } from "@prisma/client";
import { Clock, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPaiseToINR } from "@/lib/utils";
import type { PaginatedDeliveryHistory } from "@/types/delivery";

export function DeliveryHistoryView({
  initialHistory,
}: {
  initialHistory: PaginatedDeliveryHistory;
}) {
  const [history, setHistory] = React.useState(initialHistory);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<
    "ALL" | "DELIVERED" | "FAILED" | "RETURN_PENDING" | "RETURNED"
  >("ALL");
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(
    async (nextPage: number, nextStatus: string, nextSearch: string) => {
      setLoading(true);
      try {
        const sp = new URLSearchParams({
          page: String(nextPage),
          pageSize: "10",
          status: nextStatus,
        });
        if (nextSearch.trim()) sp.set("search", nextSearch.trim());
        const res = await fetch(`/api/delivery/history?${sp.toString()}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { history?: PaginatedDeliveryHistory };
        if (data.history) setHistory(data.history);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    void load(1, status, search);
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleFilter}
        className="flex flex-col gap-3 rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order number (e.g. MS-2026...)"
            className="min-h-[44px] w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] pr-3 pl-10 text-xs outline-none focus:border-[#2563EB]"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
          className="min-h-[44px] rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs text-[#0F172A]"
        >
          <option value="ALL">All Completed &amp; Exceptions</option>
          <option value={DeliveryStatus.DELIVERED}>Delivered</option>
          <option value={DeliveryStatus.RETURN_PENDING}>Return Pending</option>
          <option value={DeliveryStatus.RETURNED}>Returned</option>
          <option value={DeliveryStatus.FAILED}>Failed</option>
        </select>
        <Button type="submit" disabled={loading} className="min-h-[44px]">
          Apply Filter
        </Button>
      </form>

      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
        {history.items.length === 0 ? (
          <div className="p-8 text-center">
            <Clock className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-2 text-sm font-bold text-[#0F172A]">
              No completed delivery records yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Completed and returned deliveries will appear here with protected customer details.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {history.items.map((item) => (
              <div
                key={item.deliveryId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-4 py-3.5 text-xs"
              >
                <div>
                  <p className="font-mono font-bold text-[#2563EB]">{item.orderNumber}</p>
                  <p className="mt-0.5 text-slate-600">
                    {item.city} &bull; {item.postalCode}
                  </p>
                  {item.failureReason && (
                    <p className="mt-0.5 text-rose-700">{item.failureReason}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-bold text-[#0F172A] tabular-nums">
                    {formatPaiseToINR(item.codAmountPaise)}
                  </span>
                  <Badge
                    variant={
                      item.deliveryStatus === DeliveryStatus.DELIVERED
                        ? "emerald"
                        : item.deliveryStatus === DeliveryStatus.RETURNED
                          ? "rx"
                          : "danger"
                    }
                  >
                    {item.deliveryStatus}
                  </Badge>
                  <Link
                    href={`/delivery/orders/${item.orderId}`}
                    className="inline-flex min-h-[36px] items-center rounded-xl border border-[#DCE6F2] bg-white px-3 font-bold text-[#0F172A] hover:bg-slate-50"
                  >
                    Audit View
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {history.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
            <span className="tabular-nums">
              Page {history.page} of {history.totalPages} ({history.total} records)
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1 || loading}
                onClick={() => {
                  const p = page - 1;
                  setPage(p);
                  void load(p, status, search);
                }}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= history.totalPages || loading}
                onClick={() => {
                  const p = page + 1;
                  setPage(p);
                  void load(p, status, search);
                }}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
