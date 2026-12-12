"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  AlertTriangle,
  Banknote,
  BarChart3,
  Boxes,
  FileSpreadsheet,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPaiseToINR } from "@/lib/utils";
import type { AdminOverviewStats } from "@/types/admin";

export function AdminOverviewDashboard({
  initialOverview,
}: {
  initialOverview: AdminOverviewStats;
}) {
  const [data, setData] = React.useState<AdminOverviewStats>(initialOverview);
  const [days, setDays] = React.useState<number>(initialOverview.dateRangeDays);
  const [loading, setLoading] = React.useState(false);

  const loadRange = async (nextDays: number) => {
    setDays(nextDays);
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/overview?days=${nextDays}`, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { overview?: AdminOverviewStats };
      if (json.overview) setData(json.overview);
    } finally {
      setLoading(false);
    }
  };

  const maxOrderDay = Math.max(1, ...data.orderTrendsSeries.map((d) => d.orderCount));
  const maxRevenueDay = Math.max(1, ...data.orderTrendsSeries.map((d) => d.collectedRevenuePaise));
  const maxStatusCount = Math.max(1, ...data.statusDistributionSeries.map((s) => s.count));
  const maxCatRev = Math.max(1, ...data.categoryPerformance.map((c) => c.revenuePaise));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => void loadRange(d)}
              className={`min-h-[40px] cursor-pointer rounded-xl px-4 text-xs font-semibold transition-colors ${
                days === d
                  ? "bg-[#2563EB] text-white"
                  : "border border-[#DCE6F2] bg-white text-slate-700 hover:bg-[#F8FAFC]"
              }`}
            >
              Last {d} Days
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadRange(days)}
          disabled={loading}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#DCE6F2] bg-white px-4 text-xs font-semibold text-[#14243D] hover:border-[#2563EB]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh PostgreSQL Analytics</span>
        </button>
      </div>

      {/* Primary KPI Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-3xl bg-white" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              title: "Registered Customers",
              value: data.users.totalCustomers,
              sub: `${data.users.activeCustomers} active · ${data.users.activePharmacists} pharm · ${data.users.activeDeliveryPartners} partners`,
              href: "/admin/customers",
              icon: Users,
              testId: "admin-kpi-customers",
            },
            {
              title: `Total Orders (${days}d)`,
              value: data.orders.totalOrders,
              sub: `${data.orders.awaitingPrep} prep · ${data.orders.readyForDispatch} dispatch · ${data.orders.delivered} delivered`,
              href: "/admin/orders",
              icon: PackageCheck,
              testId: "admin-kpi-orders",
            },
            {
              title: "COD Cash Collected",
              value: formatPaiseToINR(data.finance.codCollectedPaise),
              sub: `Outstanding: ${formatPaiseToINR(data.finance.codOutstandingPaise)} · Settled: ${formatPaiseToINR(data.finance.codReconciledPaise)}`,
              href: "/admin/payments",
              icon: Banknote,
              testId: "admin-kpi-cod-collected",
            },
            {
              title: "Catalogue & Stock Alerts",
              value: `${data.catalogue.activeMedicines} SKUs`,
              sub: `${data.catalogue.lowStockMedicines} low stock · ${data.catalogue.nearExpiryBatches} near expiry · ${data.prescriptions.pendingReview} Rx pending`,
              href: "/admin/inventory",
              icon: Boxes,
              testId: "admin-kpi-inventory",
            },
          ].map((card, i) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.title}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: i * 0.04 }}
              >
                <Link
                  href={card.href}
                  data-testid={card.testId}
                  className="block rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs transition-all hover:border-[#2563EB]/50 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">{card.title}</p>
                      <p className="font-display mt-2 text-2xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                        {card.value}
                      </p>
                    </div>
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EEF4F8] text-[#2563EB]">
                      <Icon className="h-5 w-5" />
                    </span>
                  </div>
                  <p className="mt-3 truncate text-[11px] text-slate-500">{card.sub}</p>
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Distinct Financial Metrics Strip */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        {[
          {
            label: "Gross Order Value",
            value: formatPaiseToINR(data.finance.grossOrderValuePaise),
            note: "All non-cancelled order totals",
            tone: "text-[#0F172A]",
          },
          {
            label: "COD Outstanding (Unpaid)",
            value: formatPaiseToINR(data.finance.codOutstandingPaise),
            note: "Excluded from collected revenue",
            tone: "text-amber-700",
          },
          {
            label: "COD Cash Collected",
            value: formatPaiseToINR(data.finance.codCollectedPaise),
            note: "Verified partner cash collection",
            tone: "text-[#2563EB]",
          },
          {
            label: "COD Reconciled Settled",
            value: formatPaiseToINR(data.finance.codReconciledPaise),
            note: `${data.finance.discrepancyCount} open discrepancy flag(s)`,
            tone: "text-emerald-700",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-[#DCE6F2] bg-white px-4 py-3.5 shadow-2xs"
          >
            <p className="text-[11px] font-semibold text-slate-500">{item.label}</p>
            <p className={`font-display mt-1 text-lg font-bold tabular-nums ${item.tone}`}>
              {item.value}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500">{item.note}</p>
          </div>
        ))}
      </section>

      {/* Operational Status Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Pending Rx", val: data.prescriptions.pendingReview, icon: FileSpreadsheet },
          { label: "Awaiting Prep", val: data.orders.awaitingPrep, icon: PackageCheck },
          { label: "Ready Dispatch", val: data.orders.readyForDispatch, icon: Truck },
          { label: "Out for Delivery", val: data.orders.outForDelivery, icon: Truck },
          { label: "Delivered", val: data.orders.delivered, icon: ShieldCheck },
          {
            label: "Cancelled / Hold",
            val: data.orders.cancelled + data.orders.blocked,
            icon: AlertTriangle,
          },
        ].map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="rounded-2xl border border-[#DCE6F2] bg-white px-4 py-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Icon className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>{s.label}</span>
              </p>
              <p className="mt-1 text-lg font-bold text-[#0F172A] tabular-nums">{s.val}</p>
            </div>
          );
        })}
      </div>

      {/* Real Database Analytical Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Order Trends & Collected Revenue */}
        <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            7-Day Orders & Collected COD
          </h2>
          <p className="text-xs text-slate-500">Orders placed vs actual cash collected</p>
          <div className="mt-5 grid h-44 grid-cols-7 items-end gap-2 border-b border-[#DCE6F2] pb-2">
            {data.orderTrendsSeries.map((day) => {
              const ordPct = Math.round((day.orderCount / maxOrderDay) * 100);
              const revPct = Math.round((day.collectedRevenuePaise / maxRevenueDay) * 100);
              return (
                <div
                  key={day.dayLabel}
                  className="flex h-full flex-col items-center justify-end gap-1"
                >
                  <div className="flex h-32 w-full items-end justify-center gap-1">
                    <div
                      title={`${day.orderCount} orders`}
                      style={{ height: `${Math.max(day.orderCount > 0 ? 12 : 4, ordPct)}%` }}
                      className="w-3 rounded-t-md bg-[#2563EB]"
                    />
                    <div
                      title={`${formatPaiseToINR(day.collectedRevenuePaise)} collected`}
                      style={{
                        height: `${Math.max(day.collectedRevenuePaise > 0 ? 12 : 4, revPct)}%`,
                      }}
                      className="w-3 rounded-t-md bg-emerald-500"
                    />
                  </div>
                  <span className="text-[10px] font-medium text-slate-500">{day.dayLabel}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Order Status Distribution */}
        <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Order Status Distribution
          </h2>
          <p className="text-xs text-slate-500">Live workflow breakdown ({days}d window)</p>
          <div className="mt-5 space-y-3">
            {data.statusDistributionSeries.map((row) => {
              const pct = Math.round((row.count / maxStatusCount) * 100);
              const color =
                row.tone === "emerald"
                  ? "bg-emerald-600"
                  : row.tone === "amber"
                    ? "bg-amber-500"
                    : row.tone === "rose"
                      ? "bg-rose-600"
                      : "bg-[#2563EB]";
              return (
                <div key={row.label}>
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-[#14243D]">{row.label}</span>
                    <span className="tabular-nums">{row.count}</span>
                  </div>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#EEF4F8]">
                    <div
                      style={{ width: `${row.count > 0 ? Math.max(8, pct) : 0}%` }}
                      className={`h-full rounded-full ${color}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Category Performance */}
        <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                Category Performance
              </h2>
              <p className="text-xs text-slate-500">Gross ordered value by category</p>
            </div>
            <Link
              href="/admin/analytics"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Reports
            </Link>
          </div>
          {data.categoryPerformance.length === 0 ? (
            <p className="mt-8 text-center text-xs text-slate-500">
              No category order volume recorded in this date window yet.
            </p>
          ) : (
            <div className="mt-5 space-y-3">
              {data.categoryPerformance.map((c) => {
                const pct = Math.round((c.revenuePaise / maxCatRev) * 100);
                return (
                  <div key={c.categoryName}>
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="truncate text-[#14243D]">{c.categoryName}</span>
                      <span className="tabular-nums">{formatPaiseToINR(c.revenuePaise)}</span>
                    </div>
                    <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#EEF4F8]">
                      <div
                        style={{ width: `${Math.max(8, pct)}%` }}
                        className="h-full rounded-full bg-[#0284C7]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Popular Products */}
      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Top Ordered Medicines ({days}d)
          </h2>
          <Link
            href="/admin/medicines"
            className="text-xs font-semibold text-[#2563EB] hover:underline"
          >
            Manage Catalogue
          </Link>
        </div>
        {data.popularProducts.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No medicine order volume recorded yet.</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.popularProducts.map((p) => (
              <div
                key={p.medicineId}
                className="flex items-center justify-between rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-bold text-[#0F172A]">{p.name}</p>
                  <p className="text-slate-500 tabular-nums">{p.unitsOrdered} unit(s) ordered</p>
                </div>
                <span className="font-display font-bold text-[#2563EB] tabular-nums">
                  {formatPaiseToINR(p.grossPaise)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
