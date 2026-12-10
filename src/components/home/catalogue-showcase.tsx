"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  PackageX,
  SlidersHorizontal,
  Stethoscope,
} from "lucide-react";
import { MedicineCard } from "@/components/catalogue/medicine-card";
import { BlurFade } from "@/components/motion/primitives";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getCategoryTheme } from "@/lib/category-theme";
import { cn, formatPaiseToINR } from "@/lib/utils";
import { medicineService } from "@/services/medicine.service";
import type { Category, Medicine } from "@/types";

interface CatalogueShowcaseProps {
  initialCategories: Category[];
  initialMedicines: Medicine[];
}

export function CatalogueShowcase({ initialCategories, initialMedicines }: CatalogueShowcaseProps) {
  const initialFeatured = React.useMemo(() => {
    const tagged = initialMedicines
      .filter((m) => m.collectionTags.includes("featured"))
      .slice(0, 8);
    return tagged.length > 0 ? tagged : initialMedicines.slice(0, 8);
  }, [initialMedicines]);

  const initialCollection = React.useMemo(() => {
    const tagged = initialMedicines
      .filter((m) => m.collectionTags.includes("popular") || m.collectionTags.includes("wellness"))
      .slice(0, 10);
    return tagged.length > 0 ? tagged : initialMedicines.slice(0, 10);
  }, [initialMedicines]);

  const prefersReduced = useReducedMotion();
  const [selectedCategory, setSelectedCategory] = React.useState<string>("all");
  const [rxFilter, setRxFilter] = React.useState<"all" | "otc" | "rx">("all");
  const [featuredList, setFeaturedList] = React.useState<Medicine[]>(initialFeatured);
  const [loadingGrid, setLoadingGrid] = React.useState(false);
  const [gridError, setGridError] = React.useState<string | null>(null);
  const hasInteracted = React.useRef(false);

  const carouselRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!hasInteracted.current) return;

    let active = true;
    const controller = new AbortController();
    setLoadingGrid(true);
    setGridError(null);

    medicineService
      .listMedicines(
        {
          categorySlug: selectedCategory === "all" ? undefined : selectedCategory,
          requiresPrescription: rxFilter === "all" ? undefined : rxFilter === "rx",
          pageSize: 8,
        },
        controller.signal
      )
      .then((items) => {
        if (active) {
          setFeaturedList(items);
          setLoadingGrid(false);
        }
      })
      .catch((err) => {
        if (active && !controller.signal.aborted) {
          setGridError(err instanceof Error ? err.message : "Failed to load medicines.");
          setLoadingGrid(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedCategory, rxFilter]);

  const scrollCarousel = (dir: "prev" | "next") => {
    const el = carouselRef.current;
    if (!el) return;
    const distance = dir === "next" ? 340 : -340;
    el.scrollBy({ left: distance, behavior: prefersReduced ? "auto" : "smooth" });
  };

  const resetFilters = () => {
    hasInteracted.current = true;
    setSelectedCategory("all");
    setRxFilter("all");
  };

  const deviceSpotlights = initialFeatured
    .filter((m) => m.categorySlug === "health-devices")
    .slice(0, 3);
  const showcaseDevices =
    deviceSpotlights.length > 0
      ? deviceSpotlights
      : initialCollection.filter((m) => m.categorySlug === "health-devices").slice(0, 3);

  return (
    <>
      {/* 4. Visually Rich Shop by Category Tiles */}
      <section id="categories" className="scroll-mt-24 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <BlurFade className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold tracking-[0.14em] text-[#2563EB] uppercase">
                Curated Health Departments
              </p>
              <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                Shop by Healthcare Category
              </h2>
            </div>
            <div className="flex items-center gap-3">
              {selectedCategory !== "all" && (
                <button
                  type="button"
                  onClick={() => {
                    hasInteracted.current = true;
                    setSelectedCategory("all");
                  }}
                  className="cursor-pointer rounded-full border border-[#DCE6F2] bg-[#EEF4F8] px-3.5 py-2 text-xs font-semibold text-[#14243D] transition-colors hover:bg-[#DFF4FF]"
                >
                  Clear Filter
                </button>
              )}
              <Link
                href="/medicines"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
              >
                <span>All Categories</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </BlurFade>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {initialCategories.map((cat, idx) => {
              const isSelected = selectedCategory === cat.slug;
              const theme = getCategoryTheme(cat.slug);
              const imgSrc = cat.imageUrl ?? theme.imageUrl;

              return (
                <motion.button
                  key={cat.id}
                  type="button"
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  whileHover={
                    prefersReduced
                      ? undefined
                      : {
                          y: -5,
                          rotateX: 1.5,
                          rotateY: -1.5,
                        }
                  }
                  whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                  transition={{
                    duration: 0.32,
                    delay: Math.min(idx * 0.035, 0.24),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  onClick={() => {
                    hasInteracted.current = true;
                    setSelectedCategory(isSelected ? "all" : cat.slug);
                    const target = document.getElementById("featured-products");
                    if (target) {
                      target.scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth" });
                    }
                  }}
                  aria-pressed={isSelected}
                  style={{ transformPerspective: 900 }}
                  className={cn(
                    "group flex h-full cursor-pointer flex-col overflow-hidden rounded-3xl border bg-white p-3 text-left transition-shadow duration-300 focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none",
                    isSelected
                      ? "border-[#2563EB] shadow-[0_20px_44px_-22px_rgba(37,99,235,0.45)] ring-2 ring-[#2563EB]/25"
                      : "border-[#DCE6F2] hover:border-[#7DD3FC] hover:shadow-[0_18px_38px_-20px_rgba(20,36,61,0.22)]"
                  )}
                >
                  {/* Category 3D Studio Visual */}
                  <div
                    className={cn(
                      "relative h-36 w-full overflow-hidden rounded-2xl bg-gradient-to-br sm:h-40",
                      theme.gradientBg
                    )}
                  >
                    <Image
                      src={imgSrc}
                      alt={`${cat.name} healthcare range`}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      loading="lazy"
                      className={cn(
                        "object-cover object-center",
                        !prefersReduced &&
                          "transition-transform duration-500 ease-out group-hover:scale-[1.07]"
                      )}
                    />
                    <span className="absolute top-2.5 right-2.5 rounded-full border border-white/75 bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-[#0F172A] tabular-nums shadow-2xs backdrop-blur-xs">
                      {cat.medicineCount} {cat.medicineCount === 1 ? "item" : "items"}
                    </span>
                  </div>

                  {/* Category Label Row */}
                  <div className="flex flex-1 flex-col justify-between px-2 pt-3.5 pb-1">
                    <div>
                      <h3 className="font-display text-base font-bold text-[#0F172A] group-hover:text-[#2563EB]">
                        {cat.name}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                        {cat.tagline}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs font-semibold text-[#2563EB]">
                      <span>{isSelected ? "Filtered below" : "Explore range"}</span>
                      <ArrowRight
                        className={cn(
                          "h-3.5 w-3.5 transition-transform",
                          !prefersReduced && "group-hover:translate-x-1"
                        )}
                      />
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Featured Pharmacy Essentials (Alternating Soft Ice-Mist Surface) */}
      <section
        id="featured-products"
        className="scroll-mt-24 border-y border-[#DCE6F2] bg-gradient-to-b from-[#F4F8FC] via-[#EEF5FC] to-[#F8FAFC] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <p className="text-xs font-bold tracking-[0.14em] text-[#2563EB] uppercase">
                Non-Expired Batch Catalogue
              </p>
              <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                {selectedCategory === "all"
                  ? "Featured Pharmacy Essentials"
                  : `${
                      initialCategories.find((c) => c.slug === selectedCategory)?.name ??
                      "Selected Category"
                    }`}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filter:
              </span>
              {(
                [
                  { id: "all", label: "All Items" },
                  { id: "otc", label: "Everyday OTC" },
                  { id: "rx", label: "Rx Required" },
                ] as const
              ).map((tab) => {
                const active = rxFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      hasInteracted.current = true;
                      setRxFilter(tab.id);
                    }}
                    className={cn(
                      "relative h-10 cursor-pointer rounded-full px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none",
                      active
                        ? "text-white"
                        : "border border-[#DCE6F2] bg-white text-slate-700 hover:border-[#7DD3FC]"
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="rxFilterActivePill"
                        transition={{ type: "spring", stiffness: 360, damping: 30 }}
                        className="absolute inset-0 rounded-full bg-[#2563EB]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
              <Link
                href="/medicines"
                className="ml-1 inline-flex h-10 items-center gap-1.5 rounded-full border border-[#DCE6F2] bg-white px-4 text-xs font-semibold text-[#14243D] transition-colors hover:border-[#2563EB] hover:text-[#2563EB]"
              >
                <span>Full Storefront</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {gridError ? (
            <div
              role="alert"
              className="mt-8 flex flex-col items-center justify-center rounded-3xl border border-rose-200 bg-rose-50 px-6 py-12 text-center"
            >
              <AlertTriangle className="h-8 w-8 text-rose-600" />
              <h3 className="font-display mt-3 text-base font-bold text-[#0F172A]">
                Unable to load medicines
              </h3>
              <p className="mt-1 text-sm text-slate-600">{gridError}</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={resetFilters}>
                Reset Filters
              </Button>
            </div>
          ) : loadingGrid ? (
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-3xl border border-[#DCE6F2] bg-white p-3.5"
                  aria-busy="true"
                >
                  <Skeleton className="h-48 w-full rounded-2xl bg-[#EEF4F8]" />
                  <Skeleton className="mt-4 h-4 w-24 bg-[#EEF4F8]" />
                  <Skeleton className="mt-2 h-5 w-40 bg-[#EEF4F8]" />
                  <Skeleton className="mt-5 h-11 w-full rounded-xl bg-[#EEF4F8]" />
                </div>
              ))}
            </div>
          ) : featuredList.length === 0 ? (
            <div className="mt-8 flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white px-6 py-14 text-center">
              <PackageX className="h-9 w-9 text-[#2563EB]" />
              <h3 className="font-display mt-3 text-base font-bold text-[#0F172A]">
                No products match these filters
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Try clearing the category or prescription filter to inspect all synthetic items.
              </p>
              <Button variant="secondary" size="sm" className="mt-4" onClick={resetFilters}>
                Show All Medicines
              </Button>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {featuredList.map((med, idx) => (
                <MedicineCard key={med.id} medicine={med} index={idx} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 6. Editorial Deep Sapphire Spotlight Banner — Home Health Diagnostics */}
      <section className="bg-white py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <BlurFade>
            <div className="relative overflow-hidden rounded-[2rem] border border-[#1E3A5F] bg-gradient-to-br from-[#080D19] via-[#0F1C32] to-[#19335A] p-7 text-white shadow-[0_28px_70px_-24px_rgba(8,13,25,0.55)] sm:p-10">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-[#38BDF8]/15 blur-3xl"
              />
              <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <span className="inline-flex items-center gap-2 rounded-full border border-[#38BDF8]/35 bg-[#14243D] px-3 py-1 text-[11px] font-semibold text-[#BAE6FD]">
                    <Stethoscope className="h-3.5 w-3.5 text-[#7DD3FC]" />
                    Home Diagnostics Collection
                  </span>
                  <h2 className="font-display mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                    Accurate Vital Monitoring at Home
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-slate-300">
                    Explore blood pressure cuffs, dual-wavelength SpO2 pulse oximeters, nebulizers,
                    and digital thermometers sourced in the Health Devices collection.
                  </p>
                  <div className="mt-6">
                    <Link
                      href="/medicines?category=health-devices"
                      className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#3B82F6]"
                    >
                      <span>Explore Health Devices</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 lg:col-span-7">
                  {showcaseDevices.map((dev) => (
                    <Link
                      key={dev.id}
                      href={`/medicines/${dev.slug}`}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-white/10 p-2.5 backdrop-blur-sm transition-colors hover:border-[#7DD3FC]/70 hover:bg-white/15"
                    >
                      <div className="relative h-32 w-full overflow-hidden rounded-xl bg-[#EEF4F8]">
                        <Image
                          src={dev.imageUrl ?? `/images/medicines/${dev.slug}.webp`}
                          alt={dev.name}
                          fill
                          sizes="(max-width: 640px) 100vw, 220px"
                          loading="lazy"
                          className={cn(
                            "object-cover",
                            !prefersReduced &&
                              "transition-transform duration-500 group-hover:scale-105"
                          )}
                        />
                      </div>
                      <div className="px-1 pt-2.5 pb-1">
                        <p className="font-display truncate text-xs font-bold text-white">
                          {dev.name}
                        </p>
                        <p className="mt-0.5 text-[11px] font-semibold text-[#7DD3FC] tabular-nums">
                          {formatPaiseToINR(dev.pricePaise)}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </BlurFade>
        </div>
      </section>

      {/* 7. Popular & Daily Wellness Carousel */}
      <section
        id="popular-care"
        className="scroll-mt-24 border-t border-[#DCE6F2] bg-[#F4F8FC] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold tracking-[0.14em] text-[#2563EB] uppercase">
                Curated Daily Picks
              </p>
              <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                Popular Products &amp; Wellness Sets
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollCarousel("prev")}
                aria-label="Scroll wellness products left"
                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-[#DCE6F2] bg-white text-[#14243D] transition-colors hover:border-[#2563EB] hover:bg-[#DFF4FF]/60 focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => scrollCarousel("next")}
                aria-label="Scroll wellness products right"
                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-[#DCE6F2] bg-white text-[#14243D] transition-colors hover:border-[#2563EB] hover:bg-[#DFF4FF]/60 focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div
            ref={carouselRef}
            className="mt-8 flex snap-x snap-mandatory [scrollbar-width:thin] gap-5 overflow-x-auto pb-4"
          >
            {initialCollection.map((med, idx) => (
              <div key={med.id} className="w-[84%] shrink-0 snap-start sm:w-[46%] lg:w-[27%]">
                <MedicineCard medicine={med} index={idx} />
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
