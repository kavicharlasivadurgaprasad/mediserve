"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { PharmacistAlertsResponse } from "@/types/pharmacist";

export function AlertsViewClient({ initialData }: { initialData: PharmacistAlertsResponse }) {
  const [data, setData] = React.useState<PharmacistAlertsResponse>(initialData);
  const [severity, setSeverity] = React.useState<"ALL" | "CRITICAL" | "HIGH" | "MEDIUM">("ALL");
  const [type, setType] = React.useState<string>("ALL");
  const [loading, setLoading] = React.useState(false);

  const loadAlerts = React.useCallback(
    async (opts?: { severity?: "ALL" | "CRITICAL" | "HIGH" | "MEDIUM"; type?: string }) => {
      setLoading(true);
      try {
        const sp = new URLSearchParams({
          severity: opts?.severity ?? severity,
          type: opts?.type ?? type,
        });
        const res = await fetch(`/api/pharmacist/alerts?${sp.toString()}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as PharmacistAlertsResponse;
        setData(json);
      } finally {
        setLoading(false);
      }
    },
    [severity, type]
  );

  return (
    <div className="space-y-5">
      {/* Threshold Disclaimer + Severity Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-3xl border border-rose-200 bg-rose-50/70 p-4">
          <p className="text-xs font-semibold text-rose-800">Critical Alerts</p>
          <p className="font-display mt-1 text-2xl font-bold text-rose-950 tabular-nums">
            {data.counts.critical}
          </p>
          <p className="mt-0.5 text-[11px] text-rose-800/80">
            Out of stock, expired, quarantined, or blocked orders
          </p>
        </div>
        <div className="rounded-3xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-xs font-semibold text-amber-800">High Priority</p>
          <p className="font-display mt-1 text-2xl font-bold text-amber-950 tabular-nums">
            {data.counts.high}
          </p>
          <p className="mt-0.5 text-[11px] text-amber-800/80">
            Low stock (&le; {data.thresholds.lowStockUnits} units) &amp; batches &le; 30d expiry
          </p>
        </div>
        <div className="rounded-3xl border border-[#BAE6FD] bg-sky-50/70 p-4">
          <p className="text-xs font-semibold text-[#0284C7]">Medium Horizon</p>
          <p className="font-display mt-1 text-2xl font-bold text-[#0F172A] tabular-nums">
            {data.counts.medium}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600">
            Batches expiring within {data.thresholds.expiryWindowsDays.slice(1).join(" / ")}d
            windows
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DCE6F2] bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["ALL", "CRITICAL", "HIGH", "MEDIUM"] as const).map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => {
                setSeverity(sev);
                void loadAlerts({ severity: sev });
              }}
              className={cn(
                "min-h-[40px] cursor-pointer rounded-xl px-3.5 text-xs font-semibold transition-colors",
                severity === sev
                  ? "bg-[#2563EB] text-white"
                  : "bg-[#F8FAFC] text-slate-700 hover:bg-[#EEF4F8]"
              )}
            >
              {sev === "ALL" ? "All Severities" : sev}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter alert type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              void loadAlerts({ type: e.target.value });
            }}
            className="h-10 rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium text-[#0F172A]"
          >
            <option value="ALL">All Alert Types</option>
            <option value="OUT_OF_STOCK">Out of Stock</option>
            <option value="LOW_STOCK">Low Stock</option>
            <option value="EXPIRED_BATCH">Expired Batch</option>
            <option value="EXPIRY_30D">Expires &le; 30 Days</option>
            <option value="EXPIRY_60D">Expires &le; 60 Days</option>
            <option value="EXPIRY_90D">Expires &le; 90 Days</option>
            <option value="QUARANTINED_OR_RECALLED">Quarantined / Recalled</option>
            <option value="FULFILLMENT_EXCEPTION">Fulfillment Exceptions</option>
          </select>

          <Button type="button" variant="outline" size="sm" onClick={() => void loadAlerts()}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-2xl bg-white" />
          ))}
        </div>
      ) : data.alerts.length === 0 ? (
        <div className="flex min-h-[220px] flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white p-10 text-center">
          <CheckCircle2 className="h-9 w-9 text-emerald-600" />
          <p className="font-display mt-3 text-base font-bold text-[#0F172A]">
            No alerts match this filter
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.alerts.map((alert) => (
            <div
              key={alert.id}
              data-testid={`alert-card-${alert.type}`}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[#DCE6F2] bg-white p-4 shadow-2xs sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                    alert.severity === "CRITICAL"
                      ? "bg-rose-100 text-rose-700"
                      : alert.severity === "HIGH"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-sky-100 text-[#0284C7]"
                  )}
                >
                  {alert.severity === "CRITICAL" ? (
                    <ShieldAlert className="h-4 w-4" />
                  ) : (
                    <AlertTriangle className="h-4 w-4" />
                  )}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-[#0F172A]">{alert.title}</p>
                    <Badge
                      variant={
                        alert.severity === "CRITICAL"
                          ? "danger"
                          : alert.severity === "HIGH"
                            ? "rx"
                            : "sapphire"
                      }
                    >
                      {alert.severity}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{alert.detail}</p>
                </div>
              </div>

              <Link
                href={alert.actionHref}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3.5 text-xs font-semibold text-[#2563EB] hover:border-[#2563EB] hover:bg-white"
              >
                <span>{alert.actionLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}

      <p className="text-[11px] text-slate-500">
        Development Threshold Policy: Alert windows (30 / 60 / 90 days) and low-stock threshold (
        {data.thresholds.lowStockUnits} units) are synthetic development rules; expired/ineligible
        batches remain strictly blocked from checkout and dispatch.
      </p>
    </div>
  );
}
