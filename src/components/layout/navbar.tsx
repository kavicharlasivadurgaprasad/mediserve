"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Bell,
  ChevronDown,
  FileUp,
  Heart,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Package,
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
  { label: "Storefront", href: "/shop" },
  { label: "Medicines", href: "/medicines" },
  { label: "Prescriptions", href: "/prescriptions" },
  { label: "Orders", href: "/orders" },
];

const DynamicCartDrawer = dynamic(
  () => import("@/components/cart/cart-drawer").then((mod) => mod.CartDrawer),
  { ssr: false }
);

export function Navbar({
  customerName,
  customerEmail,
  customerRole,
}: {
  customerName?: string | null;
  customerEmail?: string | null;
  customerRole?: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const [signingOut, setSigningOut] = React.useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      useCartStore.getState().resetCustomerState();
      await signOut({ redirect: false });
      setAccountOpen(false);
      setMobileOpen(false);
      router.replace("/login");
    } catch {
      setSigningOut(false);
    }
  };
  const items = useCartStore((s) => s.items);
  const wishlistIds = useCartStore((s) => s.wishlistIds);
  const hasHydrated = useCartStore((s) => s.hasHydrated);
  const syncCustomerStore = useCartStore((s) => s.syncCustomerStore);
  const setDrawerOpen = useCartStore((s) => s.setDrawerOpen);
  const selectedLocationId = useCartStore((s) => s.selectedLocationId);
  const setSelectedLocation = useCartStore((s) => s.setSelectedLocation);
  const addItem = useCartStore((s) => s.addItem);

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [locationOpen, setLocationOpen] = React.useState(false);
  const [notificationsOpen, setNotificationsOpen] = React.useState(false);
  const [accountOpen, setAccountOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [suggestions, setSuggestions] = React.useState<Medicine[]>([]);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [searchFocused, setSearchFocused] = React.useState(false);

  const searchContainerRef = React.useRef<HTMLDivElement>(null);
  const locationRef = React.useRef<HTMLDivElement>(null);
  const notificationsRef = React.useRef<HTMLDivElement>(null);
  const accountRef = React.useRef<HTMLDivElement>(null);

  const activeLocation =
    DELIVERY_LOCATIONS.find((l) => l.id === selectedLocationId) ?? DELIVERY_LOCATIONS[0]!;
  const cartCount = hasHydrated ? items.reduce((sum, item) => sum + item.quantity, 0) : 0;
  const wishlistCount = hasHydrated ? wishlistIds.length : 0;

  React.useEffect(() => {
    void syncCustomerStore(customerEmail ?? null);
  }, [customerEmail, syncCustomerStore]);

  React.useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const results = await medicineService.searchSuggestions(trimmed, 5, controller.signal);
        if (!controller.signal.aborted) {
          setSuggestions(results);
          setSearchError(null);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setSearchError(err instanceof Error ? err.message : "Unable to search catalogue.");
        }
      }
    }, 150);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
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
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setNotificationsOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleSelectSuggestion = async (medicine: Medicine) => {
    if (!medicine.inStock || medicine.availableUnits <= 0) {
      toast.error(`${medicine.name} is currently out of stock`);
      return;
    }
    const result = await addItem(medicine, 1);
    if (result.added) {
      toast.success(`Added ${medicine.name} to cart`, {
        description: `${medicine.strength} · ${formatPaiseToINR(medicine.pricePaise)}`,
      });
    } else {
      toast.error("Cannot add item", { description: result.reason });
    }
    setSearchFocused(false);
    setSearchQuery("");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#DCE6F2] bg-white/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:h-[72px] lg:px-8">
        {/* Left: MediServe Brand + Location Selector */}
        <div className="flex shrink-0 items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_6px_18px_-4px_rgba(37,99,235,0.45)]">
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
              <span className="font-display text-lg font-bold tracking-tight text-[#0F172A]">
                MediServe
              </span>
              <span className="hidden text-[10px] font-semibold tracking-wider text-[#2563EB] uppercase 2xl:block">
                Healthcare at Your Doorstep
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
              className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-[#EEF4F8] px-2.5 text-left transition-colors hover:border-[#7DD3FC] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
              <span className="text-xs font-semibold whitespace-nowrap text-[#0F172A]">
                {activeLocation.city} · {activeLocation.pincode}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </button>

            <AnimatePresence>
              {locationOpen && (
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: 6 }}
                  transition={{ duration: 0.16 }}
                  role="listbox"
                  aria-label="Available delivery locations"
                  className="absolute top-12 left-0 w-72 rounded-2xl border border-[#DCE6F2] bg-white p-2 shadow-[0_20px_50px_-12px_rgba(20,36,61,0.18)]"
                >
                  <p className="px-3 py-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    Select Delivery Hub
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
                          toast.success(`Delivery location set to ${loc.city}`, {
                            description: `${loc.hubLabel} · Est. ${loc.etaLabel}`,
                          });
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs transition-colors ${
                          selected
                            ? "bg-[#DFF4FF]/80 font-semibold text-[#14243D]"
                            : "text-slate-700 hover:bg-[#EEF4F8]"
                        }`}
                      >
                        <div>
                          <p className="font-semibold">
                            {loc.city} ({loc.pincode})
                          </p>
                          <p className="text-[11px] text-slate-500">{loc.hubLabel}</p>
                        </div>
                        <span className="font-mono text-[11px] text-[#2563EB]">{loc.etaLabel}</span>
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Center: Interactive Medicine Search */}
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
              className="h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#EEF4F8]/80 pr-9 pl-10 text-sm text-[#0F172A] transition-colors placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 cursor-pointer rounded-lg p-1 text-slate-400 hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <AnimatePresence>
            {searchFocused && searchQuery.trim().length > 0 && (
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: 6 }}
                transition={{ duration: 0.16 }}
                className="absolute top-12 right-0 left-0 rounded-2xl border border-[#DCE6F2] bg-white p-2 shadow-[0_20px_50px_-12px_rgba(20,36,61,0.2)]"
              >
                {searchError ? (
                  <p className="px-3 py-4 text-center text-xs text-rose-600">{searchError}</p>
                ) : suggestions.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-slate-500">
                    No matching medicines found for &ldquo;{searchQuery}&rdquo;.
                  </p>
                ) : (
                  <ul role="listbox" aria-label="Medicine search suggestions" className="space-y-1">
                    {suggestions.map((med) => (
                      <li key={med.id}>
                        <button
                          type="button"
                          disabled={!med.inStock || med.availableUnits <= 0}
                          onClick={() => handleSelectSuggestion(med)}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[#EEF4F8] disabled:cursor-not-allowed disabled:opacity-65 disabled:hover:bg-transparent"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-semibold text-[#0F172A]">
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
                          <span
                            className={`shrink-0 text-xs font-semibold tabular-nums ${
                              med.inStock && med.availableUnits > 0
                                ? "text-[#2563EB]"
                                : "text-slate-500"
                            }`}
                          >
                            {med.inStock && med.availableUnits > 0
                              ? `+ ${formatPaiseToINR(med.pricePaise)}`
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
        </div>

        {/* Right: Links, Notifications, Wishlist, Account & Cart */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <nav aria-label="Storefront navigation" className="hidden items-center gap-0.5 lg:flex">
            {NAV_LINKS.map((link) => {
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`rounded-xl px-2.5 py-2 text-[13px] font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none ${
                    active
                      ? "bg-[#DFF4FF] text-[#14243D]"
                      : "text-slate-600 hover:bg-[#EEF4F8] hover:text-[#2563EB]"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Notifications Entry Point */}
          <div ref={notificationsRef} className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setNotificationsOpen((o) => !o)}
              aria-label="Care notifications"
              aria-expanded={notificationsOpen}
              className="relative inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[#DCE6F2] bg-white text-slate-600 transition-colors hover:border-[#7DD3FC] hover:text-[#2563EB] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none"
            >
              <Bell className="h-4 w-4" />
              <span className="sr-only">Open notifications</span>
              <span className="absolute top-2.5 right-2.5 h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
            </button>

            <AnimatePresence>
              {notificationsOpen && (
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: 6 }}
                  transition={{ duration: 0.16 }}
                  className="absolute top-12 right-0 w-72 rounded-2xl border border-[#DCE6F2] bg-white p-3.5 shadow-[0_20px_50px_-12px_rgba(20,36,61,0.2)]"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-semibold text-[#0F172A]">Care Updates</span>
                    <Badge variant="sapphire" className="text-[10px]">
                      Live
                    </Badge>
                  </div>
                  <div className="mt-2.5 space-y-2 text-xs text-slate-600">
                    <Link
                      href="/prescriptions"
                      onClick={() => setNotificationsOpen(false)}
                      className="flex items-start gap-2.5 rounded-xl bg-[#EEF4F8]/70 p-2.5 transition-colors hover:bg-[#DFF4FF]/70"
                    >
                      <FileUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
                      <span>Upload prescriptions for pharmacist verification before checkout.</span>
                    </Link>
                    <Link
                      href="/orders"
                      onClick={() => setNotificationsOpen(false)}
                      className="flex items-start gap-2.5 rounded-xl bg-[#EEF4F8]/70 p-2.5 transition-colors hover:bg-[#DFF4FF]/70"
                    >
                      <Package className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
                      <span>Review active medicine deliveries and tracked order updates.</span>
                    </Link>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Wishlist Link */}
          <Link
            href="/wishlist"
            aria-label={`Saved wishlist items: ${wishlistCount}`}
            className="hidden h-10 items-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-white px-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:border-[#7DD3FC] sm:inline-flex"
          >
            <Heart
              className={`h-3.5 w-3.5 ${
                wishlistCount > 0 ? "fill-rose-500 text-rose-500" : "text-slate-400"
              }`}
            />
            <span className="tabular-nums">{wishlistCount}</span>
          </Link>

          {/* Account Menu (Authenticated Session / Guest Handling) */}
          <div ref={accountRef} className="relative hidden shrink-0 sm:block">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 gap-1.5 rounded-xl border-[#DCE6F2] px-2.5 text-xs xl:px-3"
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen((o) => !o)}
            >
              <UserCircle2 className="h-4 w-4 shrink-0 text-[#2563EB]" />
              <span className="max-w-[140px] truncate">{customerName ?? "Account"}</span>
            </Button>

            <AnimatePresence>
              {accountOpen && (
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: 6 }}
                  transition={{ duration: 0.16 }}
                  className="absolute top-12 right-0 w-72 rounded-2xl border border-[#DCE6F2] bg-white p-3.5 shadow-[0_20px_50px_-12px_rgba(20,36,61,0.2)]"
                >
                  {customerName ? (
                    <>
                      <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#0F172A]">
                            {customerName}
                          </p>
                          {customerEmail && (
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              {customerEmail}
                            </p>
                          )}
                        </div>
                        <Badge variant="sapphire" className="shrink-0 text-[10px]">
                          {customerRole === "CUSTOMER" ? "Patient" : (customerRole ?? "Signed In")}
                        </Badge>
                      </div>
                      <div className="mt-2.5 space-y-1 text-xs">
                        {customerRole === "PHARMACIST" && (
                          <Link
                            href="/pharmacist"
                            onClick={() => setAccountOpen(false)}
                            className="block rounded-lg bg-[#DFF4FF]/70 px-2.5 py-2 font-semibold text-[#14243D] hover:bg-[#DFF4FF]"
                          >
                            Pharmacist Review Queue
                          </Link>
                        )}
                        <Link
                          href="/profile"
                          onClick={() => setAccountOpen(false)}
                          className="block rounded-lg px-2.5 py-2 font-medium text-slate-700 hover:bg-[#EEF4F8]"
                        >
                          Profile Overview
                        </Link>
                        <Link
                          href="/profile/addresses"
                          onClick={() => setAccountOpen(false)}
                          className="block rounded-lg px-2.5 py-2 font-medium text-slate-700 hover:bg-[#EEF4F8]"
                        >
                          Delivery Addresses
                        </Link>
                        <Link
                          href="/orders"
                          onClick={() => setAccountOpen(false)}
                          className="block rounded-lg px-2.5 py-2 font-medium text-slate-700 hover:bg-[#EEF4F8]"
                        >
                          Order History
                        </Link>
                      </div>
                      <div className="mt-2.5 border-t border-slate-100 pt-2.5">
                        <button
                          type="button"
                          disabled={signingOut}
                          onClick={handleSignOut}
                          className="flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#DCE6F2] text-xs font-semibold text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
                        >
                          {signingOut ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <LogOut className="h-3.5 w-3.5" />
                          )}
                          <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <span className="text-xs font-semibold text-[#0F172A]">Account</span>
                        <Badge variant="neutral" className="text-[10px]">
                          Not Signed In
                        </Badge>
                      </div>
                      <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                        Sign in or create an account to access your customer storefront,
                        prescriptions, and order tracking.
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <Link
                          href="/portal"
                          onClick={() => setAccountOpen(false)}
                          className="inline-flex h-9 items-center justify-center rounded-lg bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                        >
                          Sign In
                        </Link>
                        <Link
                          href="/register"
                          onClick={() => setAccountOpen(false)}
                          className="inline-flex h-9 items-center justify-center rounded-lg border border-[#DCE6F2] text-xs font-semibold text-[#0F172A] hover:bg-[#EEF4F8]"
                        >
                          Create Account
                        </Link>
                      </div>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Cart Trigger */}
          <Button
            type="button"
            variant="default"
            onClick={() => setDrawerOpen(true)}
            aria-label={`Open cart drawer with ${cartCount} items`}
            className="h-10 gap-2 rounded-xl px-3.5"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden text-xs font-semibold sm:inline">Cart</span>
            <motion.span
              key={cartCount}
              initial={prefersReduced ? false : { scale: 1.25 }}
              animate={{ scale: 1 }}
              className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white/20 px-1.5 text-xs font-bold tabular-nums"
            >
              {cartCount}
            </motion.span>
          </Button>

          {/* Mobile Menu Trigger */}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-[#DCE6F2] bg-white text-[#0F172A] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none lg:hidden"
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
              {activeLocation.city} ({activeLocation.pincode}) · {activeLocation.etaLabel}
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-5 p-6">
            <div>
              <label
                htmlFor="mobile-location"
                className="block text-xs font-semibold tracking-wider text-slate-500 uppercase"
              >
                Delivery City
              </label>
              <select
                id="mobile-location"
                value={activeLocation.id}
                onChange={(e) => setSelectedLocation(e.target.value)}
                className="mt-2 h-11 w-full rounded-xl border border-[#DCE6F2] bg-[#EEF4F8] px-3 text-sm font-medium text-[#0F172A]"
              >
                {DELIVERY_LOCATIONS.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.city} ({loc.pincode}) — {loc.etaLabel}
                  </option>
                ))}
              </select>
            </div>

            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex h-11 items-center rounded-xl px-3.5 text-sm font-semibold text-[#0F172A] hover:bg-[#EEF4F8] hover:text-[#2563EB]"
                >
                  {link.label}
                </Link>
              ))}
              <Link
                href="/wishlist"
                onClick={() => setMobileOpen(false)}
                className="flex h-11 items-center rounded-xl px-3.5 text-sm font-semibold text-[#0F172A] hover:bg-[#EEF4F8] hover:text-[#2563EB]"
              >
                Wishlist ({wishlistCount})
              </Link>
              <Link
                href="/profile"
                onClick={() => setMobileOpen(false)}
                className="flex h-11 items-center rounded-xl px-3.5 text-sm font-semibold text-[#0F172A] hover:bg-[#EEF4F8] hover:text-[#2563EB]"
              >
                Profile
              </Link>
              {customerName ? (
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={handleSignOut}
                  className="flex h-11 cursor-pointer items-center gap-2 rounded-xl px-3.5 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
                </button>
              ) : (
                <Link
                  href="/portal"
                  onClick={() => setMobileOpen(false)}
                  className="flex h-11 items-center rounded-xl px-3.5 text-sm font-semibold text-[#2563EB] hover:bg-[#DFF4FF]/60"
                >
                  Sign In / Create Account
                </Link>
              )}
              <Link
                href="/"
                onClick={() => setMobileOpen(false)}
                className="flex h-11 items-center rounded-xl px-3.5 text-sm font-medium text-slate-600 hover:bg-[#EEF4F8]"
              >
                Back to Public Homepage
              </Link>
            </nav>

            <div className="rounded-2xl border border-[#7DD3FC]/50 bg-[#EEF4F8] p-4 text-xs text-[#14243D]">
              <p className="font-semibold">
                {customerName ? `Signed in as ${customerName}` : "MediServe Patient Portal"}
              </p>
              <p className="mt-1 leading-relaxed text-slate-600">
                {customerName
                  ? (customerEmail ?? "Authenticated customer session active.")
                  : "Sign in or create an account to manage prescriptions and orders."}
              </p>
            </div>
          </div>
        </SheetContent>
      </Sheet>
      <DynamicCartDrawer />
    </header>
  );
}
