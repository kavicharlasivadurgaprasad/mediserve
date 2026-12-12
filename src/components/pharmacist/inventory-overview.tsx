"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Boxes,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatPaiseToINR } from "@/lib/utils";
import type { PaginatedPharmacistInventory } from "@/types/pharmacist";

type StockFilter = "ALL" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
type ExpiryFilter =
  "ALL" | "EXPIRED" | "WITHIN_30D" | "WITHIN_60D" | "WITHIN_90D" | "QUARANTINED_RECALLED";

export function InventoryOverviewClient({
  initialData,
}: {
  initialData: PaginatedPharmacistInventory;
}) {
  const [data, setData] = React.useState<PaginatedPharmacistInventory>(initialData);
  const [searchInput, setSearchInput] = React.useState("");
  const [appliedSearch, setAppliedSearch] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("ALL");
  const [stock, setStock] = React.useState<StockFilter>("ALL");
  const [expiry, setExpiry] = React.useState<ExpiryFilter>("ALL");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadInventory = React.useCallback(
    async (opts?: {
      search?: string;
      categoryId?: string;
      stock?: StockFilter;
      expiry?: ExpiryFilter;
      page?: number;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const sp = new URLSearchParams({
          stock: opts?.stock ?? stock,
          expiry: opts?.expiry ?? expiry,
          page: String(opts?.page ?? data.page),
          pageSize: "12",
        });
        const cat = opts?.categoryId ?? categoryId;
        if (cat && cat !== "ALL") sp.set("categoryId", cat);
        const q = (opts?.search ?? appliedSearch).trim();
        if (q) sp.set("search", q);

        const res = await fetch(`/api/pharmacist/inventory?${sp.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          setError("Unable to load inventory records.");
          return;
        }
        const json = (await res.json()) as PaginatedPharmacistInventory;
        setData(json);
      } catch {
        setError("Network error while fetching inventory.");
      } finally {
        setLoading(false);
      }
    },
    [stock, expiry, data.page, categoryId, appliedSearch]
  );

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-3xl border border-[#DCE6F2] bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="rounded-full bg-[#EEF4F8] px-3 py-1 font-semibold text-[#14243D]">
              FEFO Checkout-Consistent Stock View
            </span>
            <span>Low stock threshold: &le; {data.lowStockThreshold} units</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadInventory({ page: data.page })}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            <span>Refresh</span>
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput);
            void loadInventory({ search: searchInput, page: 1 });
          }}
          className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-12"
        >
          <div className="relative sm:col-span-4">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search inventory medicines or batch"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Medicine name, generic, or batch #..."
              className="h-10 bg-[#F8FAFC] pl-9 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <select
              aria-label="Filter category"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                void loadInventory({ categoryId: e.target.value, page: 1 });
              }}
              className="h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium text-[#0F172A]"
            >
              <option value="ALL">All Categories</option>
              {data.categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <select
              aria-label="Filter stock status"
              value={stock}
              onChange={(e) => {
                const next = e.target.value as StockFilter;
                setStock(next);
                void loadInventory({ stock: next, page: 1 });
              }}
              className="h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium text-[#0F172A]"
            >
              <option value="ALL">All Stock States</option>
              <option value="IN_STOCK">In Stock Only</option>
              <option value="LOW_STOCK">Low Stock (&le; {data.lowStockThreshold})</option>
              <option value="OUT_OF_STOCK">Out of Stock</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <select
              aria-label="Filter expiry window"
              value={expiry}
              onChange={(e) => {
                const next = e.target.value as ExpiryFilter;
                setExpiry(next);
                void loadInventory({ expiry: next, page: 1 });
              }}
              className="h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium text-[#0F172A]"
            >
              <option value="ALL">All Expiry Windows</option>
              <option value="EXPIRED">Has Expired Batch</option>
              <option value="WITHIN_30D">Expires &le; 30 Days</option>
              <option value="WITHIN_60D">Expires &le; 60 Days</option>
              <option value="WITHIN_90D">Expires &le; 90 Days</option>
              <option value="QUARANTINED_RECALLED">Quarantined / Recalled</option>
            </select>
          </div>
          <Button type="submit" size="sm" className="h-10 sm:col-span-1">
            Apply
          </Button>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <span className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-600" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void loadInventory()}
            className="font-bold underline"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl bg-white" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <div className="flex min-h-[240px] flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white p-10 text-center">
          <Boxes className="h-9 w-9 text-[#2563EB]" />
          <p className="font-display mt-3 text-base font-bold text-[#0F172A]">
            No inventory medicines match this filter
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-[#DCE6F2] bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-[#DCE6F2] bg-[#F8FAFC] text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3.5">Medicine</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5 text-right">On Hand</th>
                  <th className="px-4 py-3.5 text-right">Reserved</th>
                  <th className="px-4 py-3.5 text-right">Available (FEFO)</th>
                  <th className="px-4 py-3.5">Primary Batch / Expiry</th>
                  <th className="px-4 py-3.5">Eligibility</th>
                  <th className="px-5 py-3.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => {
                  const leadBatch = item.batches.find((b) => b.isSellable) ?? item.batches[0];
                  return (
                    <tr
                      key={item.medicineId}
                      data-testid={`inventory-row-${item.slug}`}
                      className="transition-colors hover:bg-[#F8FAFC]/80"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-[#DCE6F2] bg-[#EEF4F8]">
                            <Image
                              src={item.imageUrl}
                              alt={item.name}
                              fill
                              sizes="44px"
                              className="object-cover"
                            />
                          </div>
                          <div>
                            <p className="font-semibold text-[#0F172A]">{item.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {item.packSize} · {formatPaiseToINR(item.pricePaise)}{" "}
                              {item.requiresPrescription ? "· Rx" : "· OTC"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">{item.categoryName}</td>
                      <td className="px-4 py-3.5 text-right font-semibold text-[#0F172A] tabular-nums">
                        {item.onHandTotal}
                      </td>
                      <td className="px-4 py-3.5 text-right text-slate-600 tabular-nums">
                        {item.reservedTotal}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-[#0F172A] tabular-nums">
                        {item.availableUnits}
                      </td>
                      <td className="px-4 py-3.5">
                        {leadBatch ? (
                          <div>
                            <p className="font-mono text-[11px] font-semibold text-[#14243D]">
                              {leadBatch.batchNumber}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {item.nearestExpiryLabel} ({item.batchCount} batches)
                            </p>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {item.isOutOfStock ? (
                            <Badge variant="danger">Out of Stock</Badge>
                          ) : item.isLowStock ? (
                            <Badge variant="rx">Low Stock</Badge>
                          ) : (
                            <Badge variant="emerald">Healthy</Badge>
                          )}
                          {item.worstEligibilityStatus !== "ELIGIBLE" &&
                            item.worstEligibilityStatus !== "DEPLETED" && (
                              <Badge variant="neutral">
                                {item.worstEligibilityStatus.replace(/_/g, " ")}
                              </Badge>
                            )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href={`/pharmacist/inventory/${item.slug}`}
                          data-testid={`inspect-inventory-${item.slug}`}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#DCE6F2] bg-white px-3 text-xs font-semibold text-[#2563EB] hover:border-[#2563EB] hover:bg-[#F8FAFC]"
                        >
                          <span>Batches</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-[11px] text-slate-500">
        Governance Note: Product pricing changes, deletions, and destructive stock overrides are
        restricted to Administrator accounts (`ADMIN`).
      </p>

      {data.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-[#DCE6F2] bg-white px-4 py-3">
          <span className="text-xs text-slate-500 tabular-nums">
            Page {data.page} of {data.totalPages} ({data.total} active SKUs)
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page <= 1 || loading}
              onClick={() => void loadInventory({ page: data.page - 1 })}
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Prev</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page >= data.totalPages || loading}
              onClick={() => void loadInventory({ page: data.page + 1 })}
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
