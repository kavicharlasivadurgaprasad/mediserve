"use client";

import * as React from "react";
import Link from "next/link";
import {
  ChevronDown,
  Heart,
  MapPin,
  Menu,
  Search,
  ShoppingBag,
  UserCircle2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DELIVERY_LOCATIONS } from "@/data/homepage";
import { formatPaiseToINR } from "@/lib/utils";
import { medicineService } from "@/services/medicine.service";
import { useCartStore } from "@/stores/cart-store";
import type { Medicine } from "@/types";

const NAV_LINKS = [
  { label: "Categories", href: "#categories" },
  { label: "Featured Care", href: "#featured-products" },
  { label: "Rx Upload", href: "#rx-verification" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "FAQ", href: "#faq" },
];

export function Navbar() {
  const items = useCartStore((s) => s.items);
  const wishlistIds = useCartStore((s) => s.wishlistIds);
  const hasHydrated = useCartStore((s) => s.hasHydrated);
  const setDrawerOpen = useCartStore((s) => s.setDrawerOpen);
  const selectedLocationId = useCartStore((s) => s.selectedLocationId);
  const setSelectedLocation = useCartStore((s) => s.setSelectedLocation);
  const addItem = useCartStore((s) => s.addItem);

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [locationOpen, setLocationOpen] = React.useState(false);
  const [accountOpen, setAccountOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [suggestions, setSuggestions] = React.useState<Medicine[]>([]);
  const [searchFocused, setSearchFocused] = React.useState(false);

  const searchContainerRef = React.useRef<HTMLDivElement>(null);
  const locationRef = React.useRef<HTMLDivElement>(null);
  const accountRef = React.useRef<HTMLDivElement>(null);

  const activeLocation =
    DELIVERY_LOCATIONS.find((l) => l.id === selectedLocationId) ?? DELIVERY_LOCATIONS[0]!;
  const cartCount = hasHydrated ? items.reduce((sum, item) => sum + item.quantity, 0) : 0;
  const wishlistCount = hasHydrated ? wishlistIds.length : 0;

  React.useEffect(() => {
    let active = true;
    const run = async () => {
      const results = await medicineService.searchSuggestions(searchQuery, 5);
      if (active) setSuggestions(results);
    };
    void run();
    return () => {
      active = false;
    };
  }, [searchQuery]);

  React.useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setSearchFocused(false);
      }
      if (locationRef.current && !locationRef.current.contains(target)) {
        setLocationOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleSelectSuggestion = (medicine: Medicine) => {
    const result = addItem(medicine, 1);
    if (result.added) {
      toast.success(`Added ${medicine.name} to cart`, {
        description: `${medicine.strength} · ${formatPaiseToINR(medicine.pricePaise)}`,
      });
    }
    setSearchFocused(false);
    setSearchQuery("");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:h-[72px] lg:px-8">
        {/* Left: Brand + Location Selector */}
        <div className="flex shrink-0 items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-[0_2px_10px_rgba(5,150,105,0.25)]">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </div>
            <div className="leading-tight">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                MediServe
              </span>
              <span className="hidden text-[11px] font-medium text-emerald-700 2xl:block">
                Demo Marketplace
              </span>
            </div>
          </Link>

          {/* Desktop Location Selector */}
          <div ref={locationRef} className="relative hidden xl:block">
            <button
              type="button"
              onClick={() => setLocationOpen((o) => !o)}
              aria-expanded={locationOpen}
              aria-label="Select delivery city"
              className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAF9] px-2.5 text-left transition-colors hover:border-emerald-300 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span className="text-xs font-semibold whitespace-nowrap text-slate-900">
                {activeLocation.city} · {activeLocation.pincode}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </button>

            {locationOpen && (
              <div
                role="listbox"
                aria-label="Available delivery locations"
                className="absolute top-12 left-0 w-72 rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.16)]"
              >
                <p className="px-3 py-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Sample Service Hubs (Demo)
                </p>
                {DELIVERY_LOCATIONS.map((loc) => {
                  const selected = loc.id === activeLocation.id;
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => {
                        setSelectedLocation(loc.id);
                        setLocationOpen(false);
                        toast.success(`Delivery hub set to ${loc.city}`, {
                          description: `${loc.hubLabel} · Est. ${loc.etaLabel}`,
                        });
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs transition-colors ${
                        selected
                          ? "bg-emerald-50 font-semibold text-emerald-900"
                          : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div>
                        <p className="font-semibold">
                          {loc.city} ({loc.pincode})
                        </p>
                        <p className="text-[11px] text-slate-500">{loc.hubLabel}</p>
                      </div>
                      <span className="font-mono text-[11px] text-emerald-700">{loc.etaLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Center: Live Medicine Search Bar (Desktop) */}
        <div
          ref={searchContainerRef}
          className="relative hidden max-w-[230px] min-w-[160px] flex-1 md:block xl:max-w-sm"
        >
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setSearchFocused(false);
              }}
              placeholder="Search medicines or salts..."
              aria-label="Search medicines and health products"
              className="h-10 w-full rounded-xl border border-slate-200 bg-[#F8FAF9] pr-9 pl-10 text-sm text-slate-900 transition-colors placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/20 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 cursor-pointer rounded-lg p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {searchFocused && searchQuery.trim().length > 0 && (
            <div className="absolute top-12 right-0 left-0 rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.16)]">
              {suggestions.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-slate-500">
                  No synthetic medicines matched &ldquo;{searchQuery}&rdquo;.
                </p>
              ) : (
                <ul role="listbox" aria-label="Medicine search suggestions" className="space-y-1">
                  {suggestions.map((med) => (
                    <li key={med.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectSuggestion(med)}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-emerald-50/70"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-slate-900">
                              {med.name}
                            </span>
                            <Badge
                              variant={med.requiresPrescription ? "rx" : "otc"}
                              className="px-2 py-0 text-[10px]"
                            >
                              {med.requiresPrescription ? "Rx" : "OTC"}
                            </Badge>
                          </div>
                          <p className="truncate text-xs text-slate-500">
                            {med.genericName} · {med.strength}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-emerald-700 tabular-nums">
                          + {formatPaiseToINR(med.pricePaise)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Right: Links, Demo Account & Cart */}
        <div className="flex items-center gap-2">
          <nav aria-label="Primary navigation" className="hidden items-center gap-0.5 lg:flex">
            <Link
              href="/"
              className="rounded-xl px-2 py-2 text-[13px] font-medium whitespace-nowrap text-emerald-700 transition-colors hover:bg-emerald-50/70 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none xl:px-2.5"
            >
              3D Showcase
            </Link>
            {NAV_LINKS.slice(0, 3).map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-xl px-2 py-2 text-[13px] font-medium whitespace-nowrap text-slate-600 transition-colors hover:bg-emerald-50/70 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none xl:px-2.5"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Wishlist Count Indicator */}
          <span
            aria-label={`Saved wishlist items: ${wishlistCount}`}
            className="hidden h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 sm:inline-flex"
          >
            <Heart
              className={`h-3.5 w-3.5 ${
                wishlistCount > 0 ? "fill-rose-500 text-rose-500" : "text-slate-400"
              }`}
            />
            <span className="tabular-nums">{wishlistCount}</span>
          </span>

          {/* Account Preview Dropdown */}
          <div ref={accountRef} className="relative hidden shrink-0 sm:block">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 gap-1.5 rounded-xl px-2.5 text-xs xl:px-3"
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen((o) => !o)}
            >
              <UserCircle2 className="h-4 w-4 text-emerald-700" />
              <span className="hidden xl:inline">Demo User</span>
            </Button>

            {accountOpen && (
              <div className="absolute top-12 right-0 w-72 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.16)]">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <span className="text-xs font-semibold text-slate-900">
                    Frontend Preview Mode
                  </span>
                  <Badge variant="emerald" className="text-[10px]">
                    Demo Only
                  </Badge>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                  Real authentication &amp; role portals unlock in Backend milestones.
                </p>
                <div className="mt-3 flex gap-2">
                  <Link
                    href="/login"
                    onClick={() => setAccountOpen(false)}
                    className="inline-flex h-9 flex-1 items-center justify-center rounded-lg bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Login Page
                  </Link>
                  <Link
                    href="/"
                    onClick={() => setAccountOpen(false)}
                    className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    3D Intro
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Cart Button */}
          <Button
            type="button"
            variant="default"
            onClick={() => setDrawerOpen(true)}
            aria-label={`Open cart drawer with ${cartCount} items`}
            className="h-10 gap-2 rounded-xl px-3.5"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden text-xs font-semibold sm:inline">Cart</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white/20 px-1.5 text-xs font-bold tabular-nums">
              {cartCount}
            </span>
          </Button>

          {/* Mobile Menu Trigger */}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:outline-none lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Mobile Navigation Sheet */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0">
          <SheetHeader>
            <SheetTitle>MediServe Navigation</SheetTitle>
            <SheetDescription>
              Delivering to {activeLocation.city} ({activeLocation.pincode}) ·{" "}
              {activeLocation.etaLabel}
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-5 p-6">
            <div>
              <label
                htmlFor="mobile-location"
                className="block text-xs font-semibold tracking-wider text-slate-500 uppercase"
              >
                Delivery Hub (Demo)
              </label>
              <select
                id="mobile-location"
                value={activeLocation.id}
                onChange={(e) => setSelectedLocation(e.target.value)}
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-[#F8FAF9] px-3 text-sm font-medium text-slate-900"
              >
                {DELIVERY_LOCATIONS.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.city} ({loc.pincode}) — {loc.etaLabel}
                  </option>
                ))}
              </select>
            </div>

            <nav aria-label="Mobile sections" className="flex flex-col gap-1">
              <Link
                href="/"
                onClick={() => setMobileOpen(false)}
                className="flex h-11 items-center rounded-xl px-3.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                3D Showcase (/)
              </Link>
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="flex h-11 items-center rounded-xl px-3.5 text-sm font-semibold text-slate-800 hover:bg-emerald-50 hover:text-emerald-800"
              >
                Sign In (/login)
              </Link>
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex h-11 items-center rounded-xl px-3.5 text-sm font-semibold text-slate-800 hover:bg-emerald-50 hover:text-emerald-800"
                >
                  {link.label}
                </a>
              ))}
            </nav>

            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 text-xs text-emerald-950">
              <p className="font-semibold">Frontend Preview Notice</p>
              <p className="mt-1 leading-relaxed text-emerald-900/80">
                Synthetic catalogue and local demo cart. Full backend authentication, Rx gates &
                Razorpay Test Mode follow in upcoming milestones.
              </p>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
