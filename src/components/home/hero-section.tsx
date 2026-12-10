"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  FileUp,
  Heart,
  Package,
  Pill,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { BlurFade, ClinicalSpotlight, SplitText } from "@/components/motion/primitives";
import { DELIVERY_LOCATIONS } from "@/data/homepage";
import { formatPaiseToINR } from "@/lib/utils";
import { medicineService } from "@/services/medicine.service";
import { useCartStore } from "@/stores/cart-store";
import type { Medicine } from "@/types";

const QUICK_SEARCH_TERMS = ["Paracetamol", "Vitamin D3", "Inhaler", "BP Monitor", "Telmisartan"];

const QUICK_ACTIONS = [
  {
    label: "Order Medicines",
    desc: "Browse full catalogue",
    href: "/medicines",
    icon: Pill,
  },
  {
    label: "Upload Prescription",
    desc: "Request Rx review",
    href: "/prescriptions",
    icon: FileUp,
  },
  {
    label: "Orders & Tracking",
    desc: "View delivery status",
    href: "/orders",
    icon: Package,
  },
  {
    label: "Saved Wishlist",
    desc: "Quick refill list",
    href: "/wishlist",
    icon: Heart,
  },
];

export function HeroSection({ customerName }: { customerName?: string | null }) {
  const prefersReduced = useReducedMotion();
  const selectedLocationId = useCartStore((s) => s.selectedLocationId);
  const addItem = useCartStore((s) => s.addItem);
  const activeLocation =
    DELIVERY_LOCATIONS.find((l) => l.id === selectedLocationId) ?? DELIVERY_LOCATIONS[0]!;

  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<Medicine[]>([]);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [openResults, setOpenResults] = React.useState(false);

  React.useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const matched = await medicineService.searchSuggestions(trimmed, 4, controller.signal);
        if (!controller.signal.aborted) {
          setResults(matched);
          setSearchError(null);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setResults([]);
          setSearchError(err instanceof Error ? err.message : "Unable to search catalogue.");
        }
      }
    }, 150);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  const handleQuickAdd = async (med: Medicine) => {
    if (!med.inStock || med.availableUnits <= 0) {
      toast.error(`${med.name} is currently out of stock`);
      return;
    }
    const res = await addItem(med, 1);
    if (res.added) {
      toast.success(`Added ${med.name} to cart`, {
        description: `${med.strength} · ${formatPaiseToINR(med.pricePaise)}`,
      });
    } else {
      toast.error("Cannot add item", { description: res.reason });
    }
    setOpenResults(false);
  };

  return (
    <section className="relative overflow-hidden border-b border-[#DCE6F2] bg-gradient-to-br from-[#F8FAFC] via-[#EEF5FC] to-[#E3EFFC] pt-10 pb-14 sm:pt-12 sm:pb-16 lg:pt-14 lg:pb-20">
      <ClinicalSpotlight />

      {/* Subtle architectural gradient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 right-[-8%] h-[420px] w-[420px] rounded-full bg-[#7DD3FC]/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 left-[12%] h-[300px] w-[300px] rounded-full bg-[#2563EB]/10 blur-3xl"
      />

      <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
        {/* Left Editorial Column */}
        <div className="lg:col-span-6">
          <BlurFade trigger="mount" delay={0.03}>
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#7DD3FC]/70 bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-[#14243D] shadow-2xs backdrop-blur-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>
                {customerName ? `Welcome back, ${customerName}` : "Welcome to MediServe Storefront"}
              </span>
              <span className="text-[#2563EB]/45">·</span>
              <span className="text-[#2563EB]">{activeLocation.city} Hub</span>
            </div>
          </BlurFade>

          <h1 className="font-display mt-5 text-3xl leading-[1.1] font-bold tracking-tight text-[#0F172A] sm:text-4xl lg:text-[3.1rem]">
            <SplitText text="Everyday healthcare, thoughtfully delivered." />
          </h1>

          <BlurFade trigger="mount" delay={0.09}>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Shop curated wellness products, home health monitors, and prescription-verified
              medicines from non-expired pharmacy batches in one calm storefront.
            </p>
          </BlurFade>

          {/* Primary Storefront CTAs */}
          <BlurFade trigger="mount" delay={0.11}>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <motion.div whileTap={prefersReduced ? undefined : { scale: 0.97 }}>
                <Link
                  href="/medicines"
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(37,99,235,0.65)] transition-colors hover:bg-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
                >
                  <span>Browse Medicines</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </motion.div>
              <motion.div whileTap={prefersReduced ? undefined : { scale: 0.97 }}>
                <Link
                  href="#rx-verification"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#DCE6F2] bg-white/95 px-5 text-sm font-semibold text-[#14243D] shadow-xs transition-colors hover:border-[#7DD3FC] hover:bg-white focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
                >
                  <FileUp className="h-4 w-4 text-[#2563EB]" />
                  <span>Upload Prescription</span>
                </Link>
              </motion.div>
            </div>
          </BlurFade>

          {/* Interactive Hero Search */}
          <BlurFade trigger="mount" delay={0.14}>
            <div className="relative mt-6 max-w-xl">
              <div className="flex items-center rounded-2xl border border-[#DCE6F2] bg-white p-1.5 shadow-[0_12px_32px_-16px_rgba(20,36,61,0.16)] transition-all focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-[#2563EB]/20">
                <Search className="ml-3 h-4.5 w-4.5 shrink-0 text-slate-400" />
                <input
                  type="search"
                  value={query}
                  onFocus={() => setOpenResults(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setOpenResults(true);
                  }}
                  placeholder="Search by medicine, composition, or health device..."
                  aria-label="Hero medicine search"
                  className="h-11 w-full bg-transparent px-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear hero search"
                    onClick={() => {
                      setQuery("");
                      setOpenResults(false);
                    }}
                    className="mr-1 cursor-pointer rounded-lg p-2 text-slate-400 hover:text-[#0F172A]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
                <Link
                  href={
                    query.trim() ? `/medicines?q=${encodeURIComponent(query.trim())}` : "/medicines"
                  }
                  className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#0F1C32] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#14243D]"
                >
                  <span>Search</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>

              <AnimatePresence>
                {openResults && query.trim().length > 0 && (
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? undefined : { opacity: 0, y: 6 }}
                    transition={{ duration: 0.16 }}
                    className="absolute top-[62px] right-0 left-0 z-30 rounded-2xl border border-[#DCE6F2] bg-white p-2 shadow-[0_20px_50px_-12px_rgba(20,36,61,0.2)]"
                  >
                    {searchError ? (
                      <p className="px-3 py-4 text-center text-xs text-rose-600">{searchError}</p>
                    ) : results.length === 0 ? (
                      <p className="px-3 py-4 text-center text-xs text-slate-500">
                        No matching medicines found. Try &ldquo;Paracetamol&rdquo; or
                        &ldquo;Vitamin&rdquo;.
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {results.map((med) => (
                          <li key={med.id}>
                            <button
                              type="button"
                              disabled={!med.inStock || med.availableUnits <= 0}
                              onClick={() => handleQuickAdd(med)}
                              className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[#EEF4F8] disabled:cursor-not-allowed disabled:opacity-65 disabled:hover:bg-transparent"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#EEF4F8]">
                                  <Image
                                    src={med.imageUrl ?? `/images/medicines/${med.slug}.webp`}
                                    alt={med.name}
                                    fill
                                    sizes="40px"
                                    className="object-cover"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="truncate text-sm font-semibold text-[#0F172A]">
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
                              </div>
                              <span
                                className={`shrink-0 text-xs font-semibold tabular-nums ${
                                  med.inStock && med.availableUnits > 0
                                    ? "text-[#2563EB]"
                                    : "text-slate-500"
                                }`}
                              >
                                {med.inStock && med.availableUnits > 0
                                  ? `Add · ${formatPaiseToINR(med.pricePaise)}`
                                  : "Out of Stock"}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Quick search chips */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500">Popular searches:</span>
                {QUICK_SEARCH_TERMS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setQuery(term);
                      setOpenResults(true);
                    }}
                    className="cursor-pointer rounded-full border border-[#DCE6F2] bg-white/90 px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-[#2563EB]/45 hover:bg-[#DFF4FF]/60 hover:text-[#14243D]"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          </BlurFade>

          {/* Animated Customer Quick Actions Bar */}
          <BlurFade trigger="mount" delay={0.18}>
            <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {QUICK_ACTIONS.map((action) => {
                const Icon = action.icon;
                return (
                  <motion.div
                    key={action.href}
                    whileHover={prefersReduced ? undefined : { y: -3 }}
                    whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                  >
                    <Link
                      href={action.href}
                      className="flex h-full flex-col rounded-2xl border border-[#DCE6F2] bg-white/90 p-3.5 shadow-xs transition-colors hover:border-[#7DD3FC] hover:bg-white focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
                    >
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#DFF4FF] text-[#2563EB]">
                        <Icon className="h-4 w-4" />
                      </div>
                      <span className="font-display mt-2.5 text-xs font-bold text-[#0F172A]">
                        {action.label}
                      </span>
                      <span className="mt-0.5 text-[11px] text-slate-500">{action.desc}</span>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          </BlurFade>
        </div>

        {/* Right Hero Studio Visual Composition */}
        <div className="lg:col-span-6">
          <BlurFade trigger="mount" delay={0.1} yOffset={14}>
            <div className="relative mx-auto max-w-xl">
              {/* Main Sapphire-Framed Studio Composition */}
              <div className="relative overflow-hidden rounded-[2rem] border border-white/80 bg-gradient-to-br from-[#0F1C32] via-[#14243D] to-[#1E3A5F] p-2.5 shadow-[0_30px_70px_-24px_rgba(15,23,42,0.45)]">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[1.5rem] bg-[#E8F2FC]">
                  <Image
                    src="/images/marketplace/hero-care-composition.webp"
                    alt="MediServe curated healthcare boxes, vitamin bottles, and clinical packaging composition"
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 560px"
                    className="object-cover object-center"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080D19]/55 via-transparent to-transparent"
                  />
                  <div className="absolute right-4 bottom-4 left-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/25 bg-[#080D19]/65 px-4 py-2.5 text-white backdrop-blur-md">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[#7DD3FC]" />
                      <span className="text-xs font-semibold">
                        Verified Batch Inventory · Synthetic Catalogue
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#BAE6FD]">
                      {activeLocation.city} · {activeLocation.pincode}
                    </span>
                  </div>
                </div>
              </div>

              {/* Floating Micro-Product Cards (GPU float animation, respects reduced motion) */}
              <motion.div
                animate={
                  prefersReduced
                    ? undefined
                    : {
                        y: [0, -6, 0],
                      }
                }
                transition={{ duration: 4.4, repeat: Infinity, ease: "easeInOut" }}
                className="pointer-events-none absolute -top-4 -left-3 hidden items-center gap-2.5 rounded-2xl border border-[#DCE6F2] bg-white/95 p-2 pr-3.5 shadow-[0_14px_32px_-12px_rgba(15,23,42,0.22)] backdrop-blur-sm sm:flex"
              >
                <div className="relative h-11 w-11 overflow-hidden rounded-xl bg-[#FFF4EB]">
                  <Image
                    src="/images/medicines/calciwell-d3-60k-softgels.webp"
                    alt="CalciWell D3 60K studio thumbnail"
                    fill
                    sizes="44px"
                    className="object-cover"
                  />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">Daily Vitamins</p>
                  <p className="text-[11px] text-slate-500">Curated wellness packs</p>
                </div>
              </motion.div>

              <motion.div
                animate={
                  prefersReduced
                    ? undefined
                    : {
                        y: [0, 6, 0],
                      }
                }
                transition={{ duration: 5.0, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
                className="pointer-events-none absolute -right-3 -bottom-5 hidden items-center gap-2.5 rounded-2xl border border-[#DCE6F2] bg-white/95 p-2 pr-3.5 shadow-[0_14px_32px_-12px_rgba(15,23,42,0.22)] backdrop-blur-sm sm:flex"
              >
                <div className="relative h-11 w-11 overflow-hidden rounded-xl bg-[#EFF4FA]">
                  <Image
                    src="/images/medicines/pulsecheck-digital-bp-monitor.webp"
                    alt="PulseCheck Digital Monitor studio thumbnail"
                    fill
                    sizes="44px"
                    className="object-cover"
                  />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">Home Diagnostics</p>
                  <p className="text-[11px] text-slate-500">BP, oximeters &amp; kits</p>
                </div>
              </motion.div>
            </div>
          </BlurFade>
        </div>
      </div>
    </section>
  );
}
