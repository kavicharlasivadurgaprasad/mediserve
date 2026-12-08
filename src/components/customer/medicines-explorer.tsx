"use client";

import * as React from "react";
import { RotateCcw, Search, X } from "lucide-react";
import { MedicineCard, MedicineCardSkeleton } from "@/components/catalogue/medicine-card";
import { Button } from "@/components/ui/button";
import { medicineService } from "@/services/medicine.service";
import type { Category, Medicine } from "@/types";

export function MedicinesExplorer({
  categories,
  initialMedicines,
  initialCategory = "all",
  initialQuery = "",
}: {
  categories: Category[];
  initialMedicines: Medicine[];
  initialCategory?: string;
  initialQuery?: string;
}) {
  const [search, setSearch] = React.useState(initialQuery);
  const [categorySlug, setCategorySlug] = React.useState(initialCategory);
  const [rxFilter, setRxFilter] = React.useState<"all" | "otc" | "rx">("all");
  const [items, setItems] = React.useState<Medicine[]>(initialMedicines);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const res = await medicineService.listMedicines({
        search,
        categorySlug,
        requiresPrescription: rxFilter === "all" ? undefined : rxFilter === "rx",
      });
      if (active) {
        setItems(res);
        setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [search, categorySlug, rxFilter]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 rounded-2xl border border-[#DCE6F2] bg-white p-4 shadow-xs sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-md">
          <Search className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by brand, salt, or therapeutic area..."
            aria-label="Filter medicines"
            className="h-11 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] pr-10 pl-10 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              aria-label="Clear filter"
              onClick={() => setSearch("")}
              className="absolute top-3 right-3 cursor-pointer text-slate-400 hover:text-[#0F172A]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Select medicine category"
            value={categorySlug}
            onChange={(e) => setCategorySlug(e.target.value)}
            className="h-11 rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-sm font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-xl border border-[#DCE6F2] bg-[#EEF4F8] p-1">
            {(
              [
                { id: "all", label: "All" },
                { id: "otc", label: "OTC" },
                { id: "rx", label: "Rx" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRxFilter(tab.id)}
                className={`h-9 cursor-pointer rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                  rxFilter === tab.id
                    ? "bg-[#2563EB] text-white"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <MedicineCardSkeleton key={i} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white px-6 py-16 text-center">
          <p className="font-display text-lg font-semibold text-[#0F172A]">
            No matching medicines found
          </p>
          <p className="mt-1.5 text-sm text-slate-500">
            Adjust your search or category filter to view available sample items.
          </p>
          <Button
            type="button"
            variant="secondary"
            className="mt-5"
            onClick={() => {
              setSearch("");
              setCategorySlug("all");
              setRxFilter("all");
            }}
          >
            <RotateCcw className="h-4 w-4" />
            Reset All Filters
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((med) => (
            <MedicineCard key={med.id} medicine={med} />
          ))}
        </div>
      )}
    </div>
  );
}
