"use client";

import * as React from "react";
import { BarChart3, Download, Truck, UserCheck } from "lucide-react";
import { formatPaiseToINR } from "@/lib/utils";
import type { AdminAnalyticsReport } from "@/types/admin";

export function AnalyticsAdminView({ initialReport }: { initialReport: AdminAnalyticsReport }) {
  const [report, setReport] = React.useState<AdminAnalyticsReport>(initialReport);
  const [days, setDays] = React.useState(initialReport.dateRangeDays);

  const switchRange = async (d: number) => {
    setDays(d);
    const res = await fetch(`/api/admin/analytics?days=${d}`, { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { report?: AdminAnalyticsReport };
      if (json.report) setReport(json.report);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => void switchRange(d)}
              className={`min-h-[40px] cursor-pointer rounded-xl px-4 text-xs font-semibold ${
                days === d
                  ? "bg-[#2563EB] text-white"
                  : "border border-[#DCE6F2] bg-white text-slate-700"
              }`}
            >
              Last {d} Days
            </button>
          ))}
        </div>

        <a
          href={`/api/admin/analytics?days=${days}&format=csv`}
          data-testid="export-analytics-csv-link"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
        >
          <Download className="h-4 w-4" />
          <span>Export Safe CSV ({days}d)</span>
        </a>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Gross Order Value",
            value: formatPaiseToINR(report.grossOrderValuePaise),
          },
          {
            label: "Collected COD Revenue",
            value: formatPaiseToINR(report.collectedCodRevenuePaise),
          },
          {
            label: "Reconciled COD Settlements",
            value: formatPaiseToINR(report.reconciledCodSettlementsPaise),
          },
          {
            label: "Delivered / Cancelled",
            value: `${report.deliveredCount} / ${report.cancelledCount}`,
          },
        ].map((k) => (
          <div key={k.label} className="rounded-3xl border border-[#DCE6F2] bg-white p-5">
            <p className="text-xs font-semibold text-slate-500">{k.label}</p>
            <p className="font-display mt-1 text-2xl font-bold text-[#0F172A] tabular-nums">
              {k.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
            <UserCheck className="h-4 w-4 text-[#2563EB]" />
            Pharmacist Clinical Review Workload ({days}d)
          </h2>
          <div className="mt-4 space-y-2.5 text-xs">
            {report.pharmacistWorkload.map((p) => (
              <div
                key={p.pharmacistId}
                className="flex items-center justify-between rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-4 py-3"
              >
                <span className="font-bold text-[#0F172A]">{p.name}</span>
                <span className="text-slate-600 tabular-nums">
                  Reviews: <strong>{p.reviewedCount}</strong> · Approved: {p.approvedCount} ·
                  Rejected: {p.rejectedCount}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
            <Truck className="h-4 w-4 text-[#2563EB]" />
            Delivery Partner Performance ({days}d)
          </h2>
          <div className="mt-4 space-y-2.5 text-xs">
            {report.deliveryPerformance.map((d) => (
              <div
                key={d.partnerId}
                className="flex items-center justify-between rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-4 py-3"
              >
                <span className="font-bold text-[#0F172A]">{d.name}</span>
                <span className="text-slate-600 tabular-nums">
                  Assigned: <strong>{d.assignedCount}</strong> · Delivered: {d.deliveredCount} ·
                  Failed/Ret: {d.failedCount}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
        <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
          <BarChart3 className="h-4 w-4 text-[#2563EB]" />
          Stock Health & CSV Privacy Boundary
        </h2>
        <p className="mt-2 text-xs text-slate-600">
          Current Shortages (Low / Out of Stock SKUs):{" "}
          <strong className="tabular-nums">{report.shortagesCount}</strong> · Expiring Batches:{" "}
          <strong className="tabular-nums">{report.expiringSoonBatchesCount}</strong>. CSV exports
          strip spreadsheet formula prefixes and omit customer emails and private prescription
          files.
        </p>
      </section>
    </div>
  );
}
