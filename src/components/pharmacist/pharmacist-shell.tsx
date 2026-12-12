"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MotionConfig, motion } from "motion/react";
import {
  AlertTriangle,
  Bell,
  Boxes,
  ClipboardCheck,
  FileCheck2,
  LayoutDashboard,
  Menu,
  PackageCheck,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  badgeCount?: number;
}

export function PharmacistShell({
  pharmacistName,
  pharmacistEmail,
  unreadNotifications = 0,
  breadcrumb,
  title,
  subtitle,
  children,
}: {
  pharmacistName: string;
  pharmacistEmail: string;
  unreadNotifications?: number;
  breadcrumb: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);

  const navItems: NavItem[] = [
    { href: "/pharmacist", label: "Overview", icon: LayoutDashboard, exact: true },
    { href: "/pharmacist/prescriptions", label: "Prescriptions", icon: FileCheck2 },
    { href: "/pharmacist/orders", label: "Orders", icon: PackageCheck },
    { href: "/pharmacist/inventory", label: "Inventory", icon: Boxes },
    { href: "/pharmacist/alerts", label: "Expiry Alerts", icon: AlertTriangle },
    {
      href: "/pharmacist/notifications",
      label: "Notifications",
      icon: Bell,
      badgeCount: unreadNotifications,
    },
    { href: "/pharmacist/profile", label: "Profile", icon: UserCheck },
  ];

  const isNavActive = (item: NavItem) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-gradient-to-b from-[#080D19] via-[#0D172B] to-[#14243D] px-4 py-5 text-[#F8FAFC]">
      <div>
        <div className="flex items-center justify-between gap-2 px-2">
          <Link href="/pharmacist" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-[0_6px_20px_rgba(37,99,235,0.45)]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <span className="font-display block text-base font-bold tracking-tight text-white">
                MediServe
              </span>
              <span className="block text-[10px] font-semibold tracking-wider text-[#7DD3FC] uppercase">
                Pharmacy Operations
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 rounded-2xl border border-[#7DD3FC]/15 bg-white/[0.04] px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-bold text-white">{pharmacistName}</span>
            <Badge
              variant="sapphire"
              className="border-none bg-[#2563EB]/30 text-[10px] text-[#BAE6FD]"
            >
              PHARMACIST
            </Badge>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">{pharmacistEmail}</p>
        </div>

        <nav aria-label="Pharmacist operations navigation" className="mt-6 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className={cn(
                  "flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all",
                  active
                    ? "bg-[#2563EB] text-white shadow-[0_6px_18px_rgba(37,99,235,0.35)]"
                    : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon className={cn("h-4 w-4", active ? "text-white" : "text-[#7DD3FC]")} />
                  <span>{item.label}</span>
                </span>
                {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                  <span
                    data-testid="sidebar-unread-badge"
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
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

      <div className="space-y-3 border-t border-white/10 pt-4">
        <div className="rounded-xl border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
          <p className="font-semibold text-amber-200">Synthetic Clinical Mode</p>
          <p className="mt-0.5 text-[10px] leading-relaxed text-amber-100/80">
            Academic prototype. Use synthetic test records only.
          </p>
        </div>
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
        {/* Desktop fixed sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-[#14243D]/40 lg:sticky lg:top-0 lg:block lg:h-screen">
          {SidebarContent}
        </aside>

        {/* Mobile slide-over drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-[#080D19]/65 backdrop-blur-xs"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl">
              {SidebarContent}
            </div>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-[#DCE6F2] bg-white/90 px-4 py-3.5 backdrop-blur-md sm:px-6 lg:px-8">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="Open pharmacist navigation"
                  data-testid="mobile-pharmacist-nav-btn"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DCE6F2] bg-white text-[#14243D] hover:bg-[#F8FAFC] lg:hidden"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <Link href="/pharmacist" className="hover:text-[#2563EB]">
                      Pharmacy Ops
                    </Link>
                    <span>/</span>
                    <span className="truncate font-semibold text-[#14243D]">{breadcrumb}</span>
                  </div>
                  <h1 className="font-display truncate text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl">
                    {title}
                  </h1>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href="/pharmacist/orders"
                  className="hidden min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-white px-3.5 text-xs font-semibold text-[#14243D] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] sm:inline-flex"
                >
                  <ClipboardCheck className="h-4 w-4 text-[#2563EB]" />
                  <span>Fulfillment Queue</span>
                </Link>
                <Link
                  href="/pharmacist/notifications"
                  aria-label="Notifications"
                  className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#DCE6F2] bg-white text-[#14243D] transition-colors hover:border-[#2563EB] hover:text-[#2563EB]"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#2563EB] px-1 text-[10px] font-bold text-white tabular-nums">
                      {unreadNotifications}
                    </span>
                  )}
                </Link>
              </div>
            </div>
            {subtitle && (
              <p className="mt-1.5 max-w-3xl text-xs text-slate-600 sm:text-sm">{subtitle}</p>
            )}
          </header>

          <motion.main
            id="main-content"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8"
          >
            {children}
          </motion.main>
        </div>
      </div>
    </MotionConfig>
  );
}
