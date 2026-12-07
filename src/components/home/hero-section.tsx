"use client";

import * as React from "react";
import { ArrowRight, Clock3, FileCheck2, Search, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BlurFade,
  ClinicalSpotlight,
  NumberTicker,
  SplitText,
} from "@/components/motion/primitives";
import { HeroClinicalScene } from "@/components/visuals/clinical-illustrations";
import { DELIVERY_LOCATIONS } from "@/data/homepage";
import { formatPaiseToINR } from "@/lib/utils";
import { medicineService } from "@/services/medicine.service";
import { useCartStore } from "@/stores/cart-store";
import type { Medicine } from "@/types";

const QUICK_SEARCH_TERMS = ["Paracetamol", "Vitamin D3", "Inhaler", "BP Monitor", "Telmisartan"];

export function HeroSection() {
  const selectedLocationId = useCartStore((s) => s.selectedLocationId);
  const addItem = useCartStore((s) => s.addItem);
  const activeLocation =
    DELIVERY_LOCATIONS.find((l) => l.id === selectedLocationId) ?? DELIVERY_LOCATIONS[0]!;

  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<Medicine[]>([]);
  const [openResults, setOpenResults] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    const run = async () => {
      const matched = await medicineService.searchSuggestions(query, 4);
      if (active) setResults(matched);
    };
    void run();
    return () => {
      active = false;
    };
  }, [query]);

  const handleQuickAdd = (med: Medicine) => {
    const res = addItem(med, 1);
    if (res.added) {
      toast.success(`Added ${med.name} to cart`, {
        description: `${med.strength} · ${formatPaiseToINR(med.pricePaise)}`,
      });
    }
    setOpenResults(false);
  };

  return (
    <section className="relative overflow-hidden border-b border-slate-200/70 bg-white pt-10 pb-16 sm:pt-14 sm:pb-20 lg:pt-16 lg:pb-24">
      <ClinicalSpotlight />

      <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
        {/* Left Editorial Column */}
        <div className="lg:col-span-7">
          <BlurFade trigger="mount" delay={0.04}>
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-emerald-200/90 bg-emerald-50/80 px-3.5 py-1.5 text-xs font-semibold text-emerald-900">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
              <span>Pharmacist-Verified Before Payment</span>
              <span className="text-emerald-400">·</span>
              <span className="text-emerald-700">
                {activeLocation.city} ({activeLocation.etaLabel})
              </span>
            </div>
          </BlurFade>

          <h1 className="font-display mt-6 text-3xl leading-[1.12] font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[3.25rem]">
            <SplitText text="Clinical pharmacy care, delivered to your doorstep." />
          </h1>

          <BlurFade trigger="mount" delay={0.1}>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Order OTC essentials and prescription medicines with FEFO batch transparency, licensed
              pharmacist review prior to payment, and PIN-verified doorstep handoff.
            </p>
          </BlurFade>

          {/* Interactive Hero Search Box */}
          <BlurFade trigger="mount" delay={0.14}>
            <div className="relative mt-8 max-w-xl">
              <div className="flex items-center rounded-2xl border border-slate-200 bg-[#F8FAF9] p-1.5 shadow-[0_4px_20px_-8px_rgba(15,23,42,0.08)] transition-colors focus-within:border-emerald-600 focus-within:bg-white">
                <Search className="ml-3 h-4.5 w-4.5 shrink-0 text-slate-400" />
                <input
                  type="search"
                  value={query}
                  onFocus={() => setOpenResults(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setOpenResults(true);
                  }}
                  placeholder="Search by medicine, generic salt, or care need..."
                  aria-label="Hero medicine search"
                  className="h-11 w-full bg-transparent px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear hero search"
                    onClick={() => {
                      setQuery("");
                      setOpenResults(false);
                    }}
                    className="mr-1 cursor-pointer rounded-lg p-2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
                <a
                  href="#featured-products"
                  className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
                >
                  <span>Browse</span>
                  <ArrowRight className="h-4 w-4" />
                </a>
              </div>

              {openResults && query.trim().length > 0 && (
                <div className="absolute top-[62px] right-0 left-0 z-30 rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.16)]">
                  {results.length === 0 ? (
                    <p className="px-3 py-4 text-center text-xs text-slate-500">
                      No matching synthetic medicines found. Try &ldquo;Paracetamol&rdquo; or
                      &ldquo;Vitamin&rdquo;.
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {results.map((med) => (
                        <li key={med.id}>
                          <button
                            type="button"
                            onClick={() => handleQuickAdd(med)}
                            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-emerald-50/70"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-sm font-semibold text-slate-900">
                                  {med.name}
                                </span>
                                <Badge variant={med.requiresPrescription ? "rx" : "otc"}>
                                  {med.requiresPrescription ? "Rx" : "OTC"}
                                </Badge>
                              </div>
                              <p className="truncate text-xs text-slate-500">
                                {med.genericName} · {med.packSize}
                              </p>
                            </div>
                            <span className="shrink-0 text-xs font-semibold text-emerald-700 tabular-nums">
                              Add · {formatPaiseToINR(med.pricePaise)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Quick suggestion chips */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500">Try:</span>
                {QUICK_SEARCH_TERMS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setQuery(term);
                      setOpenResults(true);
                    }}
                    className="cursor-pointer rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          </BlurFade>

          {/* Secondary Actions & Compact Metrics */}
          <BlurFade trigger="mount" delay={0.18}>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button asChild size="lg">
                <a href="#featured-products">
                  Explore Medicines
                  <ArrowRight className="h-4 w-4" />
                </a>
              </Button>
              <Button asChild variant="outline" size="lg">
                <a href="#rx-verification">
                  <FileCheck2 className="h-4 w-4 text-emerald-700" />
                  How Rx Approval Works
                </a>
              </Button>
            </div>

            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-6 border-t border-slate-100 pt-6">
              <div>
                <dt className="text-xs font-medium text-slate-500">Synthetic Catalogue</dt>
                <dd className="font-display mt-1 text-2xl font-bold text-slate-900">
                  <NumberTicker value={295} suffix="+" />
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Sample Delivery ETA</dt>
                <dd className="font-display mt-1 flex items-center gap-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
                  <Clock3 className="h-4 w-4 shrink-0" />
                  <NumberTicker value={45} suffix="m" />
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Pre-Pay Rx Audit</dt>
                <dd className="font-display mt-1 text-2xl font-bold text-slate-900">
                  <NumberTicker value={100} suffix="%" />
                </dd>
              </div>
            </dl>
          </BlurFade>
        </div>

        {/* Right Visual Column */}
        <div className="lg:col-span-5">
          <BlurFade trigger="mount" delay={0.12} yOffset={14}>
            <HeroClinicalScene />
          </BlurFade>
        </div>
      </div>
    </section>
  );
}
