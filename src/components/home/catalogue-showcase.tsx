"use client";

import * as React from "react";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Eye,
  HeartPulse,
  RotateCcw,
  ShieldPlus,
  Sparkles,
  Stethoscope,
  Thermometer,
  Wind,
} from "lucide-react";
import { MedicineCard, MedicineCardSkeleton } from "@/components/catalogue/medicine-card";
import { BlurFade } from "@/components/motion/primitives";
import { Button } from "@/components/ui/button";
import { medicineService } from "@/services/medicine.service";
import { useCartStore } from "@/stores/cart-store";
import type { Category, Medicine } from "@/types";

const categoryIconMap: Record<Category["iconKey"], React.ComponentType<{ className?: string }>> = {
  "heart-pulse": HeartPulse,
  activity: Activity,
  wind: Wind,
  sparkles: Sparkles,
  "shield-plus": ShieldPlus,
  thermometer: Thermometer,
  eye: Eye,
  stethoscope: Stethoscope,
};

export function CatalogueShowcase({
  initialCategories,
  initialMedicines,
}: {
  initialCategories: Category[];
  initialMedicines: Medicine[];
}) {
  const selectedCategorySlug = useCartStore((s) => s.selectedCategorySlug);
  const setSelectedCategory = useCartStore((s) => s.setSelectedCategory);

  const [rxFilter, setRxFilter] = React.useState<"all" | "otc" | "rx">("all");
  const [filteredMedicines, setFilteredMedicines] = React.useState<Medicine[]>(initialMedicines);
  const [isLoading, setIsLoading] = React.useState(false);
  const [activeCollection, setActiveCollection] = React.useState<"popular" | "wellness">("popular");

  const carouselRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    let active = true;
    const loadFiltered = async () => {
      setIsLoading(true);
      const list = await medicineService.listMedicines({
        categorySlug: selectedCategorySlug,
        requiresPrescription: rxFilter === "all" ? undefined : rxFilter === "rx",
      });
      if (active) {
        setFilteredMedicines(list);
        setIsLoading(false);
      }
    };
    void loadFiltered();
    return () => {
      active = false;
    };
  }, [selectedCategorySlug, rxFilter]);

  const collectionMedicines = React.useMemo(
    () => initialMedicines.filter((m) => m.collectionTags.includes(activeCollection)),
    [initialMedicines, activeCollection]
  );

  const scrollCarousel = (direction: "prev" | "next") => {
    if (!carouselRef.current) return;
    const offset = direction === "next" ? 320 : -320;
    carouselRef.current.scrollBy({ left: offset, behavior: "smooth" });
  };

  return (
    <>
      {/* 4. Shop-by-Category Section */}
      <section id="categories" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <BlurFade>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
                Clinical Departments
              </p>
              <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Shop by therapeutic category
              </h2>
            </div>
            {selectedCategorySlug !== "all" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedCategory("all")}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Show All Categories
              </Button>
            )}
          </div>
        </BlurFade>

        <div className="mt-8 grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:gap-4">
          {initialCategories.map((cat) => {
            const Icon = categoryIconMap[cat.iconKey];
            const isActive = selectedCategorySlug === cat.slug;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(isActive ? "all" : cat.slug)}
                aria-pressed={isActive}
                className={`group flex cursor-pointer flex-col items-start rounded-2xl border p-4 text-left transition-all duration-200 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none sm:p-5 ${
                  isActive
                    ? "border-emerald-500 bg-emerald-50/70 shadow-[0_8px_24px_-10px_rgba(5,150,105,0.2)]"
                    : "border-slate-200/90 bg-white hover:border-emerald-300 hover:shadow-[0_8px_24px_-12px_rgba(15,23,42,0.1)]"
                }`}
              >
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                    isActive
                      ? "bg-emerald-600 text-white"
                      : "bg-[#ECFDF5] text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-display mt-4 text-sm font-semibold text-slate-900 sm:text-base">
                  {cat.name}
                </h3>
                <p className="mt-1 line-clamp-2 text-xs text-slate-500">{cat.tagline}</p>
                <span className="mt-3 font-mono text-[11px] font-medium text-emerald-700 tabular-nums">
                  {cat.medicineCount} synthetic SKUs
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Featured Healthcare Products (Interactive Filter + Carousel/Grid) */}
      <section
        id="featured-products"
        className="border-y border-slate-200/70 bg-white py-16 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div>
              <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
                Verified Synthetic Catalogue
              </p>
              <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Featured healthcare essentials
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">
                Every product displays dosage strength, batch expiry, and OTC vs. Rx requirement.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "all", label: "All Items" },
                  { id: "otc", label: "OTC Only" },
                  { id: "rx", label: "Rx Required" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRxFilter(tab.id)}
                  className={`h-10 cursor-pointer rounded-full px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none ${
                    rxFilter === tab.id
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-[#F8FAF9] text-slate-700 hover:border-emerald-300"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <MedicineCardSkeleton key={i} />
              ))}
            </div>
          ) : filteredMedicines.length === 0 ? (
            <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-[#F8FAF9] px-6 py-14 text-center">
              <p className="font-display text-base font-semibold text-slate-900">
                No medicines match this category and Rx filter
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Reset filters to view all synthetic OTC and prescription items.
              </p>
              <Button
                type="button"
                variant="secondary"
                className="mt-4"
                onClick={() => {
                  setSelectedCategory("all");
                  setRxFilter("all");
                }}
              >
                Reset Filters
              </Button>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {filteredMedicines.slice(0, 8).map((med) => (
                <MedicineCard key={med.id} medicine={med} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 6. Popular Products & Wellness Collections Carousel */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
              Curated Care Kits
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Popular &amp; daily wellness collections
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setActiveCollection("popular")}
                className={`cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeCollection === "popular"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Popular Essentials
              </button>
              <button
                type="button"
                onClick={() => setActiveCollection("wellness")}
                className={`cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeCollection === "wellness"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Daily Wellness
              </button>
            </div>

            <div className="hidden items-center gap-1.5 sm:flex">
              <button
                type="button"
                aria-label="Scroll collection left"
                onClick={() => scrollCarousel("prev")}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-emerald-300"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Scroll collection right"
                onClick={() => scrollCarousel("next")}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-emerald-300"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div
          ref={carouselRef}
          className="mt-8 flex snap-x snap-mandatory scrollbar-none gap-5 overflow-x-auto pb-4"
        >
          {collectionMedicines.map((med) => (
            <div key={med.id} className="w-[285px] shrink-0 snap-start sm:w-[300px]">
              <MedicineCard medicine={med} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
