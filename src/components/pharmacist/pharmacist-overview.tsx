"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPaiseToINR } from "@/lib/utils";
import type { PharmacistOverviewStats } from "@/types/pharmacist";

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export function PharmacistOverviewDashboard({
  initialOverview,
}: {
  initialOverview: PharmacistOverviewStats;
}) {
  const [data, setData] = React.useState<PharmacistOverviewStats>(initialOverview);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const reloadOverview = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/pharmacist/overview", { cache: "no-store" });
      if (!res.ok) {
        setError("Unable to refresh real-time operational statistics.");
        return;
      }
      const payload = (await res.json()) as { overview?: PharmacistOverviewStats };
      if (payload.overview) setData(payload.overview);
    } catch {
      setError("Network error while refreshing overview metrics.");
    } finally {
      setRefreshing(false);
    }
  };

  const maxRxBar = Math.max(1, ...data.rxActivitySeries.map((d) => Math.max(d.uploads, d.reviews)));
  const maxFulfillment = Math.max(1, ...data.fulfillmentSeries.map((f) => f.count));
  const maxInventory = Math.max(1, ...data.inventorySeries.map((i) => i.count));

  const kpis = [
    {
      label: "Pending Prescriptions",
      value: data.prescriptions.pendingReview,
      sub: `${data.prescriptions.underReview} under review · ${data.prescriptions.approved} approved`,
      href: "/pharmacist/prescriptions?status=PENDING_REVIEW",
      icon: FileCheck2,
      accent: "text-[#2563EB] bg-[#EEF4F8]",
    },
    {
      label: "Awaiting Preparation",
      value: data.orders.awaitingPrep,
      sub: `${data.orders.processing} processing · ${data.orders.packed} packed`,
      href: "/pharmacist/orders?status=AWAITING_PREP",
      icon: ClipboardCheck,
      accent: "text-[#0284C7] bg-sky-50",
    },
    {
      label: "Ready for Dispatch",
      value: data.orders.readyForDispatch,
      sub: `${data.orders.blocked} blocked / exception hold`,
      href: "/pharmacist/orders?status=READY_FOR_DISPATCH",
      icon: PackageCheck,
      accent: "text-emerald-700 bg-emerald-50",
    },
    {
      label: "Low Stock & Near Expiry",
      value:
        data.inventory.lowStock +
        data.inventory.outOfStock +
        data.inventory.nearExpiry30d +
        data.inventory.nearExpiry60d +
        data.inventory.nearExpiry90d,
      sub: `${data.inventory.outOfStock} out of stock · ${data.inventory.nearExpiry30d} <=30d`,
      href: "/pharmacist/alerts",
      icon: AlertTriangle,
      accent: "text-amber-700 bg-amber-50",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE6F2] bg-white px-3 py-1 font-semibold text-[#14243D]">
            <Activity className="h-3.5 w-3.5 text-[#2563EB]" />
            Live PostgreSQL Metrics
          </span>
          <span className="tabular-nums">
            {data.prescriptions.rejected} rejected · {data.prescriptions.resubmissionRequired}{" "}
            resubmission req.
          </span>
        </div>
        <button
          type="button"
          onClick={() => void reloadOverview()}
          disabled={refreshing}
          data-testid="overview-refresh-btn"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DCE6F2] bg-white px-4 text-xs font-semibold text-[#14243D] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh Metrics
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <span className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-600" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void reloadOverview()}
            className="font-bold underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      {refreshing ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-3xl bg-white" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map((kpi, idx) => {
            const Icon = kpi.icon;
            return (
              <motion.div
                key={kpi.label}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.04 }}
              >
                <Link
                  href={kpi.href}
                  data-testid={`kpi-card-${idx}`}
                  className="group block rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs transition-all hover:border-[#2563EB]/50 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">{kpi.label}</p>
                      <p className="font-display mt-2 text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                        {kpi.value}
                      </p>
                    </div>
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-2xl ${kpi.accent}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                    <span className="truncate">{kpi.sub}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#2563EB] transition-transform group-hover:translate-x-0.5" />
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Secondary Status Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Under Review Rx", val: data.prescriptions.underReview, icon: Clock },
          { label: "Approved Rx", val: data.prescriptions.approved, icon: CheckCircle2 },
          { label: "Rejected Rx", val: data.prescriptions.rejected, icon: XCircle },
          { label: "Processing Orders", val: data.orders.processing, icon: ClipboardCheck },
          { label: "Packed Orders", val: data.orders.packed, icon: PackageCheck },
          {
            label: "Quarantined/Exp.",
            val: data.inventory.expiredBatches + data.inventory.quarantinedOrRecalled,
            icon: Boxes,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-2xl border border-[#DCE6F2] bg-white px-4 py-3 shadow-2xs"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Icon className="h-3.5 w-3.5 text-[#2563EB]" />
                <span className="truncate">{item.label}</span>
              </div>
              <p className="mt-1 text-lg font-bold text-[#0F172A] tabular-nums">{item.val}</p>
            </div>
          );
        })}
      </div>

      {/* Real Database Analytical Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Chart 1: 7-Day Prescription Review Activity */}
        <section
          aria-label="Prescription review activity chart"
          className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                7-Day Prescription Activity
              </h2>
              <p className="text-xs text-slate-500">Daily uploads vs pharmacist decisions (UTC)</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="flex items-center gap-1 text-[#0284C7]">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#7DD3FC]" />
                Uploads
              </span>
              <span className="flex items-center gap-1 text-[#2563EB]">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#2563EB]" />
                Reviews
              </span>
            </div>
          </div>

          <div className="mt-5 grid h-44 grid-cols-7 items-end gap-2 border-b border-[#DCE6F2] pb-2">
            {data.rxActivitySeries.map((day) => {
              const upPct = Math.round((day.uploads / maxRxBar) * 100);
              const revPct = Math.round((day.reviews / maxRxBar) * 100);
              return (
                <div
                  key={day.dayLabel}
                  className="flex h-full flex-col items-center justify-end gap-1.5"
                >
                  <div className="flex h-32 w-full items-end justify-center gap-1">
                    <div
                      title={`${day.uploads} uploads on ${day.dayLabel}`}
                      style={{ height: `${Math.max(day.uploads > 0 ? 12 : 4, upPct)}%` }}
                      className="w-3 rounded-t-md bg-[#7DD3FC] transition-all"
                    />
                    <div
                      title={`${day.reviews} reviews on ${day.dayLabel}`}
                      style={{ height: `${Math.max(day.reviews > 0 ? 12 : 4, revPct)}%` }}
                      className="w-3 rounded-t-md bg-[#2563EB] transition-all"
                    />
                  </div>
                  <span className="text-[10px] font-medium text-slate-500">{day.dayLabel}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Chart 2: Order Fulfillment Pipeline */}
        <section
          aria-label="Fulfillment pipeline summary chart"
          className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs"
        >
          <h2 className="font-display text-base font-bold text-[#0F172A]">Fulfillment Pipeline</h2>
          <p className="text-xs text-slate-500">Live PostgreSQL COD preparation stage counts</p>

          <div className="mt-5 space-y-3.5">
            {data.fulfillmentSeries.map((row) => {
              const pct = Math.round((row.count / maxFulfillment) * 100);
              const barColor =
                row.tone === "emerald"
                  ? "bg-emerald-600"
                  : row.tone === "rose"
                    ? "bg-rose-600"
                    : row.tone === "ice"
                      ? "bg-[#0284C7]"
                      : "bg-[#2563EB]";
              return (
                <div key={row.stage}>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#14243D]">{row.stage}</span>
                    <span className="text-[#0F172A] tabular-nums">{row.count}</span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#EEF4F8]">
                    <div
                      style={{ width: `${row.count > 0 ? Math.max(8, pct) : 0}%` }}
                      className={`h-full rounded-full transition-all ${barColor}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Chart 3: Inventory Health Summary */}
        <section
          aria-label="Inventory health breakdown chart"
          className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs"
        >
          <h2 className="font-display text-base font-bold text-[#0F172A]">Inventory Health</h2>
          <p className="text-xs text-slate-500">
            FEFO active coverage across {data.inventory.totalMedicines} catalogue SKUs
          </p>

          <div className="mt-5 space-y-3.5">
            {data.inventorySeries.map((row) => {
              const pct = Math.round((row.count / maxInventory) * 100);
              const barColor =
                row.tone === "emerald"
                  ? "bg-emerald-600"
                  : row.tone === "amber"
                    ? "bg-amber-500"
                    : row.tone === "rose"
                      ? "bg-rose-600"
                      : "bg-[#2563EB]";
              return (
                <div key={row.label}>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#14243D]">{row.label}</span>
                    <span className="text-[#0F172A] tabular-nums">{row.count}</span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#EEF4F8]">
                    <div
                      style={{ width: `${row.count > 0 ? Math.max(8, pct) : 0}%` }}
                      className={`h-full rounded-full transition-all ${barColor}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Priority Queues + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Recent Orders Queue */}
        <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#0F172A]">Active Orders</h2>
            <Link
              href="/pharmacist/orders"
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              View Queue
            </Link>
          </div>
          {data.recentOrders.length === 0 ? (
            <p className="mt-6 rounded-2xl bg-[#F8FAFC] p-4 text-center text-xs text-slate-500">
              No confirmed orders currently awaiting pharmacy preparation.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {data.recentOrders.map((ord) => (
                <Link
                  key={ord.id}
                  href={`/pharmacist/orders/${ord.id}`}
                  className="block rounded-2xl border border-[#DCE6F2] p-3.5 transition-colors hover:border-[#2563EB]/50 hover:bg-[#F8FAFC]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#0F172A]">
                      {ord.orderNumber}
                    </span>
                    <OrderStatusBadge status={ord.status} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
                    <span>
                      {ord.itemCount} item(s) · {ord.requiresPrescription ? "Rx Verified" : "OTC"}
                    </span>
                    <span className="font-semibold text-[#0F172A] tabular-nums">
                      {formatPaiseToINR(ord.totalPaise)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Recent Prescriptions Queue */}
        <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#0F172A]">Prescription Queue</h2>
            <Link
              href="/pharmacist/prescriptions"
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Open Workbench
            </Link>
          </div>
          {data.recentPrescriptions.length === 0 ? (
            <p className="mt-6 rounded-2xl bg-[#F8FAFC] p-4 text-center text-xs text-slate-500">
              No uploaded prescriptions in queue yet.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {data.recentPrescriptions.map((rx) => (
                <Link
                  key={rx.id}
                  href={`/pharmacist/prescriptions?rx=${rx.id}`}
                  className="block rounded-2xl border border-[#DCE6F2] p-3.5 transition-colors hover:border-[#2563EB]/50 hover:bg-[#F8FAFC]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#0F172A]">
                      {rx.referenceCode}
                    </span>
                    <Badge
                      variant={
                        rx.status === "APPROVED"
                          ? "emerald"
                          : rx.status === "REJECTED"
                            ? "danger"
                            : "rx"
                      }
                    >
                      {rx.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Patient: <span className="font-medium text-[#0F172A]">{rx.patientName}</span> ·{" "}
                    {rx.doctorName}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Recent Pharmacist Audit Activity */}
        <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#0F172A]">Recent Activity</h2>
            <span className="text-[11px] font-semibold text-slate-500">Immutable AuditLog</span>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="mt-6 rounded-2xl bg-[#F8FAFC] p-4 text-center text-xs text-slate-500">
              No audit activity recorded yet.
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {data.recentActivity.map((ev) => (
                <li
                  key={ev.id}
                  className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                >
                  <p className="font-semibold text-[#0F172A]">{ev.summary}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {ev.actorRole ?? "SYSTEM"} · {formatShortTime(ev.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
