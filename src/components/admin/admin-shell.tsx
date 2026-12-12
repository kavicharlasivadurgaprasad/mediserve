"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MotionConfig, motion } from "motion/react";
import {
  Banknote,
  BarChart3,
  Bell,
  Boxes,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FolderTree,
  LayoutDashboard,
  Menu,
  PackageCheck,
  Pill,
  ScrollText,
  Settings,
  ShieldCheck,
  Truck,
  UserCheck,
  UserCog,
  Users,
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

export function AdminShell({
  adminName,
  adminEmail,
  unreadNotifications = 0,
  breadcrumb,
  title,
  subtitle,
  children,
}: {
  adminName: string;
  adminEmail: string;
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
    { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
    { href: "/admin/customers", label: "Customers", icon: Users },
    { href: "/admin/staff", label: "Staff", icon: UserCog },
    { href: "/admin/medicines", label: "Medicines", icon: Pill },
    { href: "/admin/categories", label: "Categories", icon: FolderTree },
    { href: "/admin/inventory", label: "Inventory", icon: Boxes },
    { href: "/admin/orders", label: "Orders", icon: PackageCheck },
    { href: "/admin/deliveries", label: "Deliveries", icon: Truck },
    { href: "/admin/payments", label: "COD Payments", icon: Banknote },
    { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
    { href: "/admin/prescriptions", label: "Rx Oversight", icon: FileSpreadsheet },
    {
      href: "/admin/notifications",
      label: "Notifications",
      icon: Bell,
      badgeCount: unreadNotifications,
    },
    { href: "/admin/audit-logs", label: "Audit Logs", icon: ScrollText },
    { href: "/admin/settings", label: "Settings", icon: Settings },
    { href: "/admin/profile", label: "Profile", icon: UserCheck },
  ];

  const isNavActive = (item: NavItem) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const renderSidebar = (isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between bg-gradient-to-b from-[#080D19] via-[#0D172B] to-[#14243D] px-3 py-4 text-[#F8FAFC]">
      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        <div className="flex items-center justify-between gap-2 px-1.5">
          <Link href="/admin" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-[0_6px_20px_rgba(37,99,235,0.45)]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            {(!collapsed || isMobile) && (
              <div>
                <span className="font-display block text-base font-bold tracking-tight text-white">
                  MediServe
                </span>
                <span className="block text-[10px] font-semibold tracking-wider text-[#7DD3FC] uppercase">
                  Admin Control
                </span>
              </div>
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close admin menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              data-testid="admin-sidebar-collapse-btn"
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
              <span className="truncate text-xs font-bold text-white">{adminName}</span>
              <Badge
                variant="sapphire"
                className="border-none bg-[#2563EB]/30 text-[10px] text-[#BAE6FD]"
              >
                ADMIN
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-slate-400">{adminEmail}</p>
          </div>
        )}

        <nav aria-label="Administrator navigation" className="mt-4 space-y-1">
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
                  "flex min-h-[40px] items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-all",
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
          className="h-10 w-full justify-center border border-white/15 bg-white/[0.06] text-slate-100 hover:bg-rose-500/20 hover:text-rose-100"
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
              className="fixed inset-0 bg-[#080D19]/65 backdrop-blur-xs"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl">
              {renderSidebar(true)}
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-[#DCE6F2] bg-white/90 px-4 py-3.5 backdrop-blur-md sm:px-6 lg:px-8">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="Open administrator navigation"
                  data-testid="mobile-admin-nav-btn"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DCE6F2] bg-white text-[#14243D] hover:bg-[#F8FAFC] lg:hidden"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <Link href="/admin" className="hover:text-[#2563EB]">
                      Admin Platform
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
                  href="/admin/deliveries"
                  className="hidden min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-white px-3.5 text-xs font-semibold text-[#14243D] hover:border-[#2563EB] hover:text-[#2563EB] sm:inline-flex"
                >
                  <Truck className="h-4 w-4 text-[#2563EB]" />
                  <span>Dispatch Board</span>
                </Link>
                <Link
                  href="/admin/notifications"
                  aria-label="Admin notifications"
                  className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#DCE6F2] bg-white text-[#14243D] hover:border-[#2563EB] hover:text-[#2563EB]"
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
