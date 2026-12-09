"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Filter,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { MedicineCard, MedicineCardSkeleton } from "@/components/catalogue/medicine-card";
import { Button } from "@/components/ui/button";
import { medicineService } from "@/services/medicine.service";
import type { CatalogueSortOption, Category, PaginatedMedicinesResponse } from "@/types";

type PriceRangeKey = "all" | "under-150" | "150-500" | "above-500";

const PRICE_RANGES: Record<
  PriceRangeKey,
  { label: string; minPricePaise?: number; maxPricePaise?: number }
> = {
  all: { label: "All Prices" },
  "under-150": { label: "Under ₹150", minPricePaise: 0, maxPricePaise: 15000 },
  "150-500": { label: "₹150 – ₹500", minPricePaise: 15000, maxPricePaise: 50000 },
  "above-500": { label: "Above ₹500", minPricePaise: 50000 },
};

const PAGE_SIZE = 12;

interface MedicinesExplorerProps {
  categories: Category[];
  initialResponse: PaginatedMedicinesResponse;
  initialCategory?: string;
  initialQuery?: string;
  initialRx?: "all" | "otc" | "rx";
  initialSort?: CatalogueSortOption;
  initialInStockOnly?: boolean;
}

export function MedicinesExplorer({
  categories,
  initialResponse,
  initialCategory = "all",
  initialQuery = "",
  initialRx = "all",
  initialSort = "relevance",
  initialInStockOnly = false,
}: MedicinesExplorerProps) {
  const prefersReduced = useReducedMotion();
  const topAnchorRef = React.useRef<HTMLDivElement>(null);
  const skipInitialFetchRef = React.useRef(true);

  const [searchInput, setSearchInput] = React.useState(initialQuery);
  const [debouncedSearch, setDebouncedSearch] = React.useState(initialQuery);
  const [categorySlug, setCategorySlug] = React.useState(initialCategory);
  const [rxFilter, setRxFilter] = React.useState<"all" | "otc" | "rx">(initialRx);
  const [priceRange, setPriceRange] = React.useState<PriceRangeKey>("all");
  const [inStockOnly, setInStockOnly] = React.useState(initialInStockOnly);
  const [sort, setSort] = React.useState<CatalogueSortOption>(initialSort);
  const [page, setPage] = React.useState(initialResponse.page);
  const [filtersExpanded, setFiltersExpanded] = React.useState(false);

  const [data, setData] = React.useState<PaginatedMedicinesResponse>(initialResponse);
  const [loading, setLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [retryToken, setRetryToken] = React.useState(0);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch((prev) => {
        if (prev !== searchInput.trim()) {
          setPage(1);
        }
        return searchInput.trim();
      });
    }, 220);

    return () => window.clearTimeout(timer);
  }, [searchInput]);

  React.useEffect(() => {
    if (skipInitialFetchRef.current && retryToken === 0) {
      skipInitialFetchRef.current = false;
      return;
    }

    const controller = new AbortController();
    const bounds = PRICE_RANGES[priceRange];

    const run = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const result = await medicineService.listMedicinesPaginated(
          {
            search: debouncedSearch || undefined,
            categorySlug,
            rxFilter,
            inStockOnly,
            minPricePaise: bounds.minPricePaise,
            maxPricePaise: bounds.maxPricePaise,
            sort,
            page,
            pageSize: PAGE_SIZE,
          },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setData(result);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setErrorMessage(
            err instanceof Error ? err.message : "Unable to load medicine catalogue."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void run();
    return () => controller.abort();
  }, [debouncedSearch, categorySlug, rxFilter, priceRange, inStockOnly, sort, page, retryToken]);

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    categorySlug !== "all" ||
    rxFilter !== "all" ||
    priceRange !== "all" ||
    inStockOnly ||
    sort !== "relevance";

  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setCategorySlug("all");
    setRxFilter("all");
    setPriceRange("all");
    setInStockOnly(false);
    setSort("relevance");
    setPage(1);
  };

  const goToPage = (targetPage: number) => {
    const clamped = Math.min(Math.max(1, targetPage), data.totalPages);
    if (clamped === page) return;
    setPage(clamped);
    topAnchorRef.current?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "start",
    });
  };

  const rangeStart = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const rangeEnd = Math.min(data.page * data.pageSize, data.total);

  return (
    <div ref={topAnchorRef} className="space-y-6">
      {/* Primary Search + Category + Rx Bar */}
      <div className="rounded-2xl border border-[#DCE6F2] bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-center">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search medicine, generic salt, or brand..."
              aria-label="Search medicines"
              className="h-11 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] pr-9 pl-10 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedSearch("");
                  setPage(1);
                }}
                className="absolute top-1/2 right-2.5 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-4">
            <select
              value={categorySlug}
              onChange={(e) => {
                setCategorySlug(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
              className="h-11 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3.5 text-sm font-medium text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
            >
              <option value="all">All Categories ({categories.length})</option>
              {categories.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name} ({cat.medicineCount})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 md:col-span-3 md:justify-end">
            <div className="flex flex-1 rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] p-1 md:flex-initial">
              {(["all", "otc", "rx"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setRxFilter(tab);
                    setPage(1);
                  }}
                  aria-pressed={rxFilter === tab}
                  className={`min-h-[36px] flex-1 cursor-pointer rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    rxFilter === tab
                      ? "bg-[#2563EB] text-white"
                      : "text-slate-600 hover:text-[#0F172A]"
                  }`}
                >
                  {tab === "all" ? "All" : tab === "otc" ? "OTC" : "Rx"}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setFiltersExpanded((prev) => !prev)}
              aria-expanded={filtersExpanded}
              aria-label="Toggle price and stock filters"
              className={`inline-flex h-11 min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors md:hidden ${
                filtersExpanded
                  ? "border-[#2563EB] bg-[#DFF4FF] text-[#14243D]"
                  : "border-[#DCE6F2] bg-[#F8FAFC] text-slate-700"
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Filters</span>
            </button>
          </div>
        </div>

        {/* Secondary Price, Stock & Sort Row */}
        <AnimatePresence initial={false}>
          <div
            className={`${
              filtersExpanded ? "mt-4 block" : "hidden md:mt-4 md:block"
            } border-t border-slate-100 pt-4`}
          >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Price chips */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                  <Filter className="h-3.5 w-3.5 text-[#2563EB]" />
                  Price:
                </span>
                {(Object.keys(PRICE_RANGES) as PriceRangeKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setPriceRange(key);
                      setPage(1);
                    }}
                    aria-pressed={priceRange === key}
                    className={`min-h-[36px] cursor-pointer rounded-full border px-3 text-xs font-semibold transition-colors ${
                      priceRange === key
                        ? "border-[#2563EB] bg-[#DFF4FF] text-[#14243D]"
                        : "border-[#DCE6F2] bg-[#F8FAFC] text-slate-600 hover:border-[#7DD3FC] hover:text-[#0F172A]"
                    }`}
                  >
                    {PRICE_RANGES[key].label}
                  </button>
                ))}
              </div>

              {/* In-Stock Toggle & Sort */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setInStockOnly((prev) => !prev);
                    setPage(1);
                  }}
                  aria-pressed={inStockOnly}
                  className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                    inStockOnly
                      ? "border-[#2563EB] bg-[#2563EB] text-white"
                      : "border-[#DCE6F2] bg-[#F8FAFC] text-slate-700 hover:border-[#7DD3FC]"
                  }`}
                >
                  <span
                    className={`inline-flex h-4 w-4 items-center justify-center rounded border ${
                      inStockOnly
                        ? "border-white bg-white/20 text-white"
                        : "border-slate-300 bg-white"
                    }`}
                  >
                    {inStockOnly && <Check className="h-3 w-3" />}
                  </span>
                  In Stock Only
                </button>

                <div className="flex items-center gap-2">
                  <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" />
                  <select
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value as CatalogueSortOption);
                      setPage(1);
                    }}
                    aria-label="Sort medicines"
                    className="h-10 rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
                  >
                    <option value="relevance">Sort: Recommended</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="name-asc">Name: A to Z</option>
                  </select>
                </div>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-[#2563EB] hover:bg-[#EEF4F8]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>
        </AnimatePresence>
      </div>

      {/* Results Count & Synthetic Inventory Note */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <p className="tabular-nums">
          {data.total === 0
            ? "Showing 0 medicines"
            : `Showing ${rangeStart}–${rangeEnd} of ${data.total} synthetic medicines`}
        </p>
        <p className="text-slate-500">
          Availability excludes expired batches &amp; active reservations.
        </p>
      </div>

      {/* Results / Loading / Error / Empty */}
      {errorMessage ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50/70 p-8 text-center"
        >
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h3 className="font-display mt-3 text-base font-bold text-[#0F172A]">
            Unable to load medicines
          </h3>
          <p className="mt-1 text-sm text-slate-600">{errorMessage}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => setRetryToken((t) => t + 1)}
            className="mt-4 h-11 border-rose-200 bg-white px-5 text-rose-700 hover:bg-rose-50"
          >
            Try Again
          </Button>
        </div>
      ) : loading ? (
        <div
          aria-busy="true"
          aria-label="Loading medicine catalogue"
          className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {Array.from({ length: 8 }).map((_, idx) => (
            <MedicineCardSkeleton key={idx} />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-[#DCE6F2] bg-white p-12 text-center"
        >
          <p className="font-display text-lg font-bold text-[#0F172A]">
            No medicines match these filters
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Try clearing your search, price band, or category filter to inspect all 35 synthetic
            products.
          </p>
          <Button type="button" onClick={handleResetFilters} className="mt-5 h-11 px-6">
            Clear All Filters
          </Button>
        </motion.div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {data.items.map((medicine, idx) => (
            <motion.div
              key={medicine.id}
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.24) }}
              className="h-full"
            >
              <MedicineCard medicine={medicine} />
            </motion.div>
          ))}
        </div>
      )}

      {/* Pagination Controls */}
      {!errorMessage && data.totalPages > 1 && (
        <nav
          aria-label="Medicine catalogue pagination"
          className="flex items-center justify-center gap-2 pt-2"
        >
          <Button
            type="button"
            variant="outline"
            onClick={() => goToPage(data.page - 1)}
            disabled={data.page <= 1 || loading}
            aria-label="Previous page"
            className="h-11 min-w-[44px] border-[#DCE6F2] bg-white px-3 text-xs font-semibold"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Previous</span>
          </Button>

          <div className="flex items-center gap-1.5">
            {Array.from({ length: data.totalPages }, (_, i) => i + 1).map((pageNum) => {
              const active = pageNum === data.page;
              return (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => goToPage(pageNum)}
                  disabled={loading}
                  aria-current={active ? "page" : undefined}
                  aria-label={`Page ${pageNum}`}
                  className={`inline-flex h-11 min-w-[44px] cursor-pointer items-center justify-center rounded-xl border text-xs font-semibold tabular-nums transition-colors ${
                    active
                      ? "border-[#2563EB] bg-[#2563EB] text-white shadow-xs"
                      : "border-[#DCE6F2] bg-white text-slate-700 hover:border-[#7DD3FC] hover:text-[#2563EB]"
                  }`}
                >
                  {pageNum}
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => goToPage(data.page + 1)}
            disabled={data.page >= data.totalPages || loading}
            aria-label="Next page"
            className="h-11 min-w-[44px] border-[#DCE6F2] bg-white px-3 text-xs font-semibold"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </nav>
      )}
    </div>
  );
}
