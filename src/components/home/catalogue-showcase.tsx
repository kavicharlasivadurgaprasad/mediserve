"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  Activity,
  ArrowRight,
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
  const prefersReduced = useReducedMotion();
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
      {/* Healthcare Categories */}
      <section id="categories" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <BlurFade>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#2563EB] uppercase">
                Healthcare Departments
              </p>
              <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                Shop by therapeutic category
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {selectedCategorySlug !== "all" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedCategory("all")}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Show All
                </Button>
              )}
              <Button asChild variant="secondary" size="sm">
                <Link href="/medicines">
                  Full Catalogue
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        </BlurFade>

        <div className="mt-8 grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:gap-4">
          {initialCategories.map((cat, idx) => {
            const Icon = categoryIconMap[cat.iconKey];
            const isActive = selectedCategorySlug === cat.slug;
            return (
              <motion.button
                key={cat.id}
                type="button"
                initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.1 }}
                transition={{ duration: 0.28, delay: idx * 0.03 }}
                whileHover={prefersReduced ? undefined : { y: -4 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={() => setSelectedCategory(isActive ? "all" : cat.slug)}
                aria-pressed={isActive}
                className={`group flex cursor-pointer flex-col items-start rounded-2xl border p-4 text-left transition-all duration-200 focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none sm:p-5 ${
                  isActive
                    ? "border-[#2563EB] bg-[#DFF4FF]/80 shadow-[0_10px_28px_-12px_rgba(37,99,235,0.28)]"
                    : "border-[#DCE6F2] bg-white hover:border-[#7DD3FC] hover:shadow-[0_10px_28px_-14px_rgba(20,36,61,0.14)]"
                }`}
              >
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                    isActive
                      ? "bg-[#2563EB] text-white"
                      : "bg-[#EEF4F8] text-[#2563EB] group-hover:bg-[#2563EB] group-hover:text-white"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-display mt-4 text-sm font-semibold text-[#0F172A] sm:text-base">
                  {cat.name}
                </h3>
                <p className="mt-1 line-clamp-2 text-xs text-slate-500">{cat.tagline}</p>
                <span className="mt-3 font-mono text-[11px] font-medium text-[#2563EB] tabular-nums">
                  {cat.medicineCount} sample items
                </span>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Featured Healthcare Essentials (Filter Tabs + Product Grid) */}
      <section
        id="featured-products"
        className="border-y border-[#DCE6F2] bg-[#F8FAFC] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#2563EB] uppercase">
                Curated Sample Catalogue
              </p>
              <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                Featured healthcare essentials
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">
                Inspect strength, expiry labels, and OTC vs. prescription requirements at a glance.
              </p>
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[#DCE6F2] bg-[#EEF4F8] p-1">
              {(
                [
                  { id: "all", label: "All Items" },
                  { id: "otc", label: "OTC Only" },
                  { id: "rx", label: "Rx Required" },
                ] as const
              ).map((tab) => {
                const selected = rxFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRxFilter(tab.id)}
                    className={`relative h-9 cursor-pointer rounded-full px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none ${
                      selected ? "text-white" : "text-slate-600 hover:text-[#0F172A]"
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="rxFilterActivePill"
                        transition={{ type: "spring", stiffness: 360, damping: 28 }}
                        className="absolute inset-0 rounded-full bg-[#2563EB] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {isLoading ? (
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <MedicineCardSkeleton key={i} />
              ))}
            </div>
          ) : filteredMedicines.length === 0 ? (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#DCE6F2] bg-white px-6 py-14 text-center"
            >
              <p className="font-display text-base font-semibold text-[#0F172A]">
                No medicines match this category and prescription filter
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Reset filters to explore all sample OTC and prescription medicines.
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
            </motion.div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {filteredMedicines.slice(0, 8).map((med) => (
                <MedicineCard key={med.id} medicine={med} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Popular & Wellness Product Carousel */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#2563EB] uppercase">
              Curated Care Kits
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
              Popular &amp; daily wellness collections
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="inline-flex rounded-xl border border-[#DCE6F2] bg-white p-1">
              <button
                type="button"
                onClick={() => setActiveCollection("popular")}
                className={`cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeCollection === "popular"
                    ? "bg-[#2563EB] text-white"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                Popular Essentials
              </button>
              <button
                type="button"
                onClick={() => setActiveCollection("wellness")}
                className={`cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeCollection === "wellness"
                    ? "bg-[#2563EB] text-white"
                    : "text-slate-600 hover:text-[#0F172A]"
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
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[#DCE6F2] bg-white text-[#0F172A] hover:border-[#2563EB]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Scroll collection right"
                onClick={() => scrollCarousel("next")}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[#DCE6F2] bg-white text-[#0F172A] hover:border-[#2563EB]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div
          ref={carouselRef}
          className="mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4"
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
