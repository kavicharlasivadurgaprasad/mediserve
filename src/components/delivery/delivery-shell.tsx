"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { DeliveryPartnerAvailability } from "@prisma/client";
import { MotionConfig, motion } from "motion/react";
import {
  Banknote,
  Bell,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutDashboard,
  Menu,
  PackageCheck,
  ReceiptText,
  Truck,
  UserCheck,
  X,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  badgeCount?: number;
}

const AVAILABILITY_BADGE: Record<
  DeliveryPartnerAvailability,
  { label: string; variant: "emerald" | "rx" | "neutral" }
> = {
  AVAILABLE: { label: "Available", variant: "emerald" },
  BUSY: { label: "Busy", variant: "rx" },
  OFFLINE: { label: "Offline", variant: "neutral" },
};

export function DeliveryShell({
  partnerName,
  partnerEmail,
  availability,
  unreadNotifications = 0,
  breadcrumb,
  title,
  subtitle,
  children,
}: {
  partnerName: string;
  partnerEmail: string;
  availability: DeliveryPartnerAvailability;
  unreadNotifications?: number;
  breadcrumb: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);

  const navItems: NavItem[] = [
    {
      href: "/delivery",
      label: "Overview",
      shortLabel: "Home",
      icon: LayoutDashboard,
      exact: true,
    },
    {
      href: "/delivery/assigned",
      label: "Assigned Queue",
      shortLabel: "Assigned",
      icon: PackageCheck,
    },
    { href: "/delivery/active", label: "Active Route", shortLabel: "Active", icon: Truck },
    { href: "/delivery/history", label: "Delivery History", shortLabel: "History", icon: Clock },
    { href: "/delivery/wallet", label: "COD Wallet", shortLabel: "Wallet", icon: Banknote },
    {
      href: "/delivery/settlements",
      label: "Settlements",
      shortLabel: "Settled",
      icon: ReceiptText,
    },
    {
      href: "/delivery/notifications",
      label: "Notifications",
      shortLabel: "Alerts",
      icon: Bell,
      badgeCount: unreadNotifications,
    },
    { href: "/delivery/profile", label: "Partner Profile", shortLabel: "Profile", icon: UserCheck },
  ];

  const mobileBottomItems = navItems.slice(0, 5);
  const availMeta = AVAILABILITY_BADGE[availability];

  const isNavActive = (item: NavItem) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const renderSidebar = (isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between bg-gradient-to-b from-[#080D19] via-[#0D172B] to-[#14243D] px-3 py-4 text-[#F8FAFC]">
      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        <div className="flex items-center justify-between gap-2 px-1.5">
          <Link href="/delivery" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-[0_6px_20px_rgba(37,99,235,0.45)]">
              <Truck className="h-5 w-5" />
            </span>
            {(!collapsed || isMobile) && (
              <div>
                <span className="font-display block text-base font-bold tracking-tight text-white">
                  MediServe
                </span>
                <span className="block text-[10px] font-medium tracking-wider text-[#7DD3FC] uppercase">
                  Courier Dispatch
                </span>
              </div>
            )}
          </Link>

          {!isMobile && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {(!collapsed || isMobile) && (
          <div className="mt-4 rounded-2xl border border-[#7DD3FC]/15 bg-white/[0.04] px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-white">{partnerName}</span>
              <Badge variant={availMeta.variant} className="text-[10px]">
                {availMeta.label}
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-slate-400">{partnerEmail}</p>
          </div>
        )}

        <nav aria-label="Delivery partner navigation" className="mt-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed && !isMobile ? item.label : undefined}
                onClick={() => setMobileNavOpen(false)}
                className={cn(
                  "flex min-h-[44px] items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-all",
                  active
                    ? "bg-[#2563EB] text-white shadow-[0_6px_16px_rgba(37,99,235,0.35)]"
                    : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                )}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={cn("h-4 w-4 shrink-0", active ? "text-white" : "text-[#7DD3FC]")}
                  />
                  {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                </span>
                {(!collapsed || isMobile) &&
                  typeof item.badgeCount === "number" &&
                  item.badgeCount > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums",
                        active ? "bg-white/20 text-white" : "bg-[#2563EB]/40 text-[#BAE6FD]"
                      )}
                    >
                      {item.badgeCount}
                    </span>
                  )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
        <LogoutButton
          variant="ghost"
          className="h-11 w-full justify-center border border-white/15 bg-white/[0.06] text-slate-100 hover:bg-rose-500/20 hover:text-rose-100"
        />
      </div>
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen bg-[#EEF4F8] text-[#0F172A]">
        <aside
          className={cn(
            "hidden shrink-0 border-r border-[#14243D]/40 transition-all duration-200 lg:sticky lg:top-0 lg:block lg:h-screen",
            collapsed ? "w-20" : "w-64"
          )}
        >
          {renderSidebar(false)}
        </aside>

        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-[#080D19]/70 backdrop-blur-xs"
              onClick={() => setMobileNavOpen(false)}
            />
            <div className="relative z-10 h-full w-72 max-w-[85vw]">
              <button
                type="button"
                aria-label="Close delivery navigation"
                onClick={() => setMobileNavOpen(false)}
                className="absolute top-3 right-3 z-20 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white"
              >
                <X className="h-5 w-5" />
              </button>
              {renderSidebar(true)}
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-[#14243D]/15 bg-[#080D19] px-4 py-3 text-white shadow-xs sm:px-6 lg:bg-white/95 lg:text-[#0F172A] lg:backdrop-blur-md">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="Open delivery menu"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white lg:hidden"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-wide text-[#7DD3FC] uppercase lg:text-[#2563EB]">
                    {breadcrumb}
                  </p>
                  <h1 className="font-display truncate text-base font-bold text-white sm:text-xl lg:text-[#0F172A]">
                    {title}
                  </h1>
                  {subtitle && (
                    <p className="hidden truncate text-xs text-slate-300 sm:block lg:text-slate-600">
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <Badge
                  variant={availMeta.variant}
                  className="hidden sm:inline-flex"
                  data-testid="delivery-shell-availability"
                >
                  {availMeta.label}
                </Badge>
                <Link
                  href="/delivery/notifications"
                  aria-label="Delivery alerts"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/15 lg:border-[#DCE6F2] lg:bg-[#F8FAFC] lg:text-[#0F172A] lg:hover:bg-[#EEF4F8]"
                >
                  <Bell className="h-4 w-4 text-[#7DD3FC] lg:text-[#2563EB]" />
                  <span className="hidden sm:inline">Alerts</span>
                  {unreadNotifications > 0 && (
                    <span className="rounded-full bg-[#2563EB] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                      {unreadNotifications}
                    </span>
                  )}
                </Link>
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-8">
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
            >
              {children}
            </motion.div>
          </main>

          {/* Mobile-First Bottom Navigation */}
          <nav
            aria-label="Mobile courier navigation"
            className="fixed right-0 bottom-0 left-0 z-30 grid grid-cols-5 border-t border-[#DCE6F2] bg-white/95 px-1 py-1.5 shadow-[0_-6px_20px_rgba(15,23,42,0.08)] backdrop-blur-md lg:hidden"
          >
            {mobileBottomItems.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold transition",
                    active ? "bg-[#2563EB]/10 text-[#2563EB]" : "text-slate-600"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.shortLabel}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </MotionConfig>
  );
}
