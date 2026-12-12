"use client";

import * as React from "react";
import { PaymentStatus } from "@prisma/client";
import { Banknote, CheckSquare, Clock, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPaiseToINR } from "@/lib/utils";
import type { DeliveryCashWalletView } from "@/types/delivery";

export function DeliveryWalletView({
  initialWallet,
  focus = "wallet",
}: {
  initialWallet: DeliveryCashWalletView;
  focus?: "wallet" | "settlements";
}) {
  const [wallet, setWallet] = React.useState(initialWallet);
  const [selectedOrderIds, setSelectedOrderIds] = React.useState<string[]>([]);
  const [handoverRef, setHandoverRef] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const reload = React.useCallback(async () => {
    const res = await fetch("/api/delivery/wallet", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { wallet?: DeliveryCashWalletView };
    if (data.wallet) setWallet(data.wallet);
  }, []);

  const eligibleForHandover = React.useMemo(
    () =>
      wallet.collections.filter(
        (c) =>
          c.paymentStatus === PaymentStatus.COLLECTED &&
          !c.handoverSubmittedAt &&
          !c.settlementStatus
      ),
    [wallet.collections]
  );

  const displayedCollections = React.useMemo(() => {
    if (focus === "settlements") {
      return wallet.collections.filter(
        (c) => Boolean(c.handoverSubmittedAt) || Boolean(c.settlementStatus)
      );
    }
    return wallet.collections;
  }, [focus, wallet.collections]);

  const toggleOrder = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const handleHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedOrderIds.length === 0) {
      toast.error("Select at least one collected COD order to submit handover.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/delivery/wallet/handover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderIds: selectedOrderIds,
          handoverReference: handoverRef.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        batchReference?: string;
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        toast.error(data?.error?.message ?? "Cash handover submission failed.");
        return;
      }
      toast.success(
        `Handover batch ${data?.batchReference ?? ""} submitted for Administrator verification.`
      );
      setSelectedOrderIds([]);
      setHandoverRef("");
      await reload();
    } finally {
      setSubmitting(false);
    }
  };

  const cards = [
    {
      label: "Collected Today",
      value: formatPaiseToINR(wallet.summary.todayCashCollectedPaise),
      icon: Banknote,
    },
    {
      label: "Pending Handover",
      value: formatPaiseToINR(wallet.summary.awaitingHandoverPaise),
      icon: Clock,
    },
    {
      label: "Awaiting Admin Settlement",
      value: formatPaiseToINR(wallet.summary.awaitingReconciliationPaise),
      icon: ShieldAlert,
    },
    {
      label: "Verified & Settled",
      value: formatPaiseToINR(wallet.summary.settledCashPaise),
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="flex items-center justify-between rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs"
            >
              <div>
                <p className="text-xs font-semibold text-slate-500">{c.label}</p>
                <p className="mt-1.5 text-xl font-extrabold text-[#0F172A] tabular-nums">
                  {c.value}
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EEF4F8] text-[#2563EB]">
                <Icon className="h-5 w-5" />
              </span>
            </div>
          );
        })}
      </section>

      {focus === "wallet" && eligibleForHandover.length > 0 && (
        <section
          className="rounded-3xl border border-[#2563EB]/25 bg-white p-6 shadow-xs"
          data-testid="cod-handover-form"
        >
          <h2 className="font-display text-lg font-bold text-[#0F172A]">
            Submit COD Cash Handover to Administrator
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Select collected Cash on Delivery orders you are depositing at the finance desk. Final
            settlement verification is exclusively completed by an Administrator.
          </p>

          <form onSubmit={handleHandover} className="mt-4 space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              {eligibleForHandover.map((c) => {
                const checked = selectedOrderIds.includes(c.orderId);
                return (
                  <label
                    key={c.orderId}
                    className={`flex min-h-[48px] cursor-pointer items-center justify-between rounded-2xl border px-4 py-3 text-xs transition ${
                      checked ? "border-[#2563EB] bg-blue-50/70" : "border-[#DCE6F2] bg-[#F8FAFC]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleOrder(c.orderId)}
                        data-testid={`handover-check-${c.orderNumber}`}
                      />
                      <span>
                        <strong className="font-mono text-[#0F172A]">{c.orderNumber}</strong>
                        <span className="block text-[11px] text-slate-500">
                          {c.collectionReference ?? "Collected"}
                        </span>
                      </span>
                    </span>
                    <span className="font-bold text-[#0F172A] tabular-nums">
                      {formatPaiseToINR(c.collectedAmountPaise ?? c.codAmountPaise)}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="block text-xs font-bold text-[#0F172A]">
                  Optional Handover Slip / Desk Reference
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={handoverRef}
                  onChange={(e) => setHandoverRef(e.target.value)}
                  placeholder="DESK-SHIFT-PM-01"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3.5 text-xs outline-none focus:border-[#2563EB]"
                />
              </div>
              <Button
                type="submit"
                disabled={submitting || selectedOrderIds.length === 0}
                className="min-h-[44px]"
                data-testid="submit-handover-btn"
              >
                <CheckSquare className="mr-2 h-4 w-4" />
                Submit Handover ({selectedOrderIds.length})
              </Button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
        <h2 className="font-display text-lg font-bold text-[#0F172A]">
          {focus === "settlements"
            ? "Cash Handover & Admin Settlement Verification"
            : "COD Cash Ledger"}
        </h2>
        {displayedCollections.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No COD cash records in this view yet.</p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {displayedCollections.map((row) => (
              <div
                key={row.deliveryId}
                data-testid={`wallet-row-${row.orderNumber}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-4 py-3.5 text-xs"
              >
                <div>
                  <p className="font-mono font-bold text-[#2563EB]">{row.orderNumber}</p>
                  <p className="mt-0.5 text-slate-600">
                    Collection Ref: {row.collectionReference ?? "Pending"} &middot; Handover:{" "}
                    {row.handoverBatchRef ?? "Not Submitted"}
                  </p>
                  {row.settlementReference && (
                    <p className="mt-0.5 font-medium text-emerald-700">
                      Admin Settlement Ref: {row.settlementReference}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-sm font-extrabold text-[#0F172A] tabular-nums">
                    {formatPaiseToINR(row.collectedAmountPaise ?? row.codAmountPaise)}
                  </span>
                  <Badge
                    variant={
                      row.settlementStatus === "SETTLED" ||
                      row.settlementStatus === "DISCREPANCY_RESOLVED"
                        ? "emerald"
                        : row.paymentStatus === "RECONCILIATION_REQUIRED" ||
                            row.settlementStatus === "DISCREPANCY_OPEN"
                          ? "danger"
                          : row.handoverSubmittedAt
                            ? "rx"
                            : "sapphire"
                    }
                  >
                    {row.settlementStatus ??
                      (row.handoverSubmittedAt
                        ? "AWAITING ADMIN SETTLEMENT"
                        : (row.paymentStatus ?? "PENDING"))}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
