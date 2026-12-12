"use client";

import * as React from "react";
import { CodSettlementStatus, PaymentStatus } from "@prisma/client";
import { Banknote, CheckCircle2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/orders/order-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPaiseToINR } from "@/lib/utils";
import type { AdminCodPaymentRow } from "@/types/admin";

export function PaymentsAdminView({
  initialData,
}: {
  initialData: {
    rows: AdminCodPaymentRow[];
    summary: {
      expectedOutstandingPaise: number;
      collectedUnsettledPaise: number;
      settledTotalPaise: number;
      discrepancyCount: number;
    };
  };
}) {
  const [data, setData] = React.useState(initialData);
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = React.useState<string | null>(null);

  const reload = async () => {
    const res = await fetch("/api/admin/payments", { cache: "no-store" });
    if (res.ok) setData(await res.json());
  };

  const reconcile = async (row: AdminCodPaymentRow, status: CodSettlementStatus) => {
    setSubmittingId(row.paymentId);
    try {
      const res = await fetch(`/api/admin/payments/${row.paymentId}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settledAmountPaise: row.collectedAmountPaise ?? row.expectedAmountPaise,
          status,
          notes: notes[row.paymentId]?.trim() || "Verified platform COD cash handover",
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        toast.error(json.error?.message ?? "Settlement rejected");
        return;
      }
      toast.success(`COD settlement recorded for ${row.orderNumber}`);
      await reload();
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        {[
          {
            label: "Outstanding COD (Unpaid)",
            value: formatPaiseToINR(data.summary.expectedOutstandingPaise),
            note: "Awaiting customer handover",
          },
          {
            label: "Collected · Unsettled",
            value: formatPaiseToINR(data.summary.collectedUnsettledPaise),
            note: "With courier, awaiting settlement",
          },
          {
            label: "Reconciled & Settled",
            value: formatPaiseToINR(data.summary.settledTotalPaise),
            note: "Verified & locked in ledger",
          },
          {
            label: "Open Discrepancies",
            value: String(data.summary.discrepancyCount),
            note: "Requires financial inspection",
          },
        ].map((card) => (
          <div key={card.label} className="rounded-3xl border border-[#DCE6F2] bg-white p-4">
            <p className="text-xs font-semibold text-slate-500">{card.label}</p>
            <p className="font-display mt-1 text-2xl font-bold text-[#0F172A] tabular-nums">
              {card.value}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{card.note}</p>
          </div>
        ))}
      </div>

      <section className="space-y-3 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
            <Banknote className="h-4 w-4 text-[#2563EB]" />
            Cash on Delivery Settlement Ledger ({data.rows.length})
          </h2>
          <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>

        <div className="space-y-3">
          {data.rows.map((r) => {
            const canReconcile =
              !r.settlement &&
              (r.paymentStatus === PaymentStatus.COLLECTED ||
                r.paymentStatus === PaymentStatus.RECONCILIATION_REQUIRED);

            return (
              <div
                key={r.paymentId}
                data-testid={`payment-row-${r.orderNumber}`}
                className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#0F172A]">
                        {r.orderNumber}
                      </span>
                      <OrderStatusBadge status={r.orderStatus} />
                      <PaymentStatusBadge status={r.paymentStatus} />
                      {r.settlement && (
                        <Badge variant="emerald">
                          Settled ({r.settlement.settlementReference})
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-slate-600 tabular-nums">
                      Expected: <strong>{formatPaiseToINR(r.expectedAmountPaise)}</strong> ·
                      Collected:{" "}
                      <strong>
                        {r.collectedAmountPaise !== null
                          ? formatPaiseToINR(r.collectedAmountPaise)
                          : "—"}
                      </strong>{" "}
                      · Partner: {r.deliveryPartnerName ?? "—"} · Status: {r.reconciliationStatus}
                    </p>
                  </div>

                  {canReconcile && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        aria-label={`Settlement note for ${r.orderNumber}`}
                        value={notes[r.paymentId] ?? ""}
                        onChange={(e) => setNotes((p) => ({ ...p, [r.paymentId]: e.target.value }))}
                        placeholder="Settlement / discrepancy note..."
                        className="h-9 w-48 bg-white text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={submittingId === r.paymentId}
                        onClick={() => void reconcile(r, CodSettlementStatus.SETTLED)}
                        data-testid={`reconcile-cod-${r.orderNumber}`}
                        className="bg-emerald-700 hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Settle COD</span>
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
