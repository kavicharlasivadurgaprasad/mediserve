"use client";

import * as React from "react";
import Image from "next/image";
import { Boxes, History, Loader2, Plus, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminInventoryBatchRow, AdminInventoryMovementRow } from "@/types/admin";

export function InventoryAdminView({
  initialData,
}: {
  initialData: {
    batches: AdminInventoryBatchRow[];
    movements: AdminInventoryMovementRow[];
    medicines: Array<{ id: string; name: string; packSize: string }>;
    lowStockThreshold: number;
  };
}) {
  const [data, setData] = React.useState(initialData);
  const [medicineId, setMedicineId] = React.useState(initialData.medicines[0]?.id ?? "");
  const [batchNumber, setBatchNumber] = React.useState("");
  const [quantityAvailable, setQuantityAvailable] = React.useState(25);
  const [expiryDate, setExpiryDate] = React.useState("2028-06-30");
  const [receiptReason, setReceiptReason] = React.useState("Verified distributor intake");
  const [submittingBatch, setSubmittingBatch] = React.useState(false);

  const [adjustDeltas, setAdjustDeltas] = React.useState<Record<string, string>>({});
  const [adjustModes, setAdjustModes] = React.useState<
    Record<string, "STOCK_RECEIVED" | "MANUAL_ADJUSTMENT" | "DAMAGED_WRITE_OFF">
  >({});
  const [adjustReasons, setAdjustReasons] = React.useState<Record<string, string>>({});

  const reload = async () => {
    const res = await fetch("/api/admin/inventory", { cache: "no-store" });
    if (res.ok) setData(await res.json());
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingBatch(true);
    try {
      const res = await fetch("/api/admin/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          medicineId,
          batchNumber: batchNumber.trim().toUpperCase(),
          quantityAvailable: Number(quantityAvailable),
          expiryDate,
          reason: receiptReason.trim(),
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        toast.error(json.error?.message ?? "Failed to add batch");
        return;
      }
      toast.success("Inventory batch received & movement logged");
      setBatchNumber("");
      await reload();
    } finally {
      setSubmittingBatch(false);
    }
  };

  const handleAdjust = async (batchId: string) => {
    const mode = adjustModes[batchId] ?? "MANUAL_ADJUSTMENT";
    const rawDelta = Number(adjustDeltas[batchId] ?? 0);
    const reason = (adjustReasons[batchId] ?? "").trim();
    if (!Number.isInteger(rawDelta) || rawDelta === 0) {
      toast.error("Enter non-zero integer delta (e.g. +10 or -2)");
      return;
    }
    if (reason.length < 5) {
      toast.error("Enter audit reason (min 5 characters)");
      return;
    }
    const res = await fetch(`/api/admin/inventory/${batchId}/adjust`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, quantityDelta: rawDelta, reason }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      toast.error(json.error?.message ?? "Adjustment blocked by safety guard");
      return;
    }
    toast.success("Stock adjusted transactionally with movement log");
    setAdjustDeltas((p) => ({ ...p, [batchId]: "" }));
    setAdjustReasons((p) => ({ ...p, [batchId]: "" }));
    await reload();
  };

  const handleFlag = async (batchId: string, action: "QUARANTINE" | "UNQUARANTINE" | "RECALL") => {
    const reason = (adjustReasons[batchId] ?? "").trim() || `Admin ${action.toLowerCase()} action`;
    const res = await fetch(`/api/admin/inventory/${batchId}/flag`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reason: reason.length >= 5 ? reason : `${reason} verified` }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      toast.error(json.error?.message ?? "Flag update failed");
      return;
    }
    toast.success(`Batch updated (${action})`);
    await reload();
  };

  return (
    <div className="space-y-6">
      {/* Add Batch Form */}
      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
        <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
          <Plus className="h-4 w-4 text-[#2563EB]" />
          Receive New Inventory Batch
        </h2>
        <form
          onSubmit={handleCreateBatch}
          className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-12"
        >
          <div className="sm:col-span-3">
            <label htmlFor="batch-med" className="block font-semibold text-[#14243D]">
              Medicine SKU
            </label>
            <select
              id="batch-med"
              value={medicineId}
              onChange={(e) => setMedicineId(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 font-medium"
            >
              {data.medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.packSize})
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="batch-no" className="block font-semibold text-[#14243D]">
              Batch Number
            </label>
            <Input
              id="batch-no"
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value.toUpperCase())}
              placeholder="BATCH-2027A"
              required
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="batch-qty" className="block font-semibold text-[#14243D]">
              Quantity
            </label>
            <Input
              id="batch-qty"
              type="number"
              min={1}
              value={quantityAvailable}
              onChange={(e) => setQuantityAvailable(Number(e.target.value) || 1)}
              required
              className="mt-1 bg-[#F8FAFC] tabular-nums"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="batch-exp" className="block font-semibold text-[#14243D]">
              Expiry Date
            </label>
            <Input
              id="batch-exp"
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              required
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="batch-reason" className="block font-semibold text-[#14243D]">
              Receipt Note
            </label>
            <Input
              id="batch-reason"
              value={receiptReason}
              onChange={(e) => setReceiptReason(e.target.value)}
              required
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>
          <div className="flex items-end sm:col-span-1">
            <Button
              type="submit"
              disabled={submittingBatch}
              data-testid="admin-create-batch-btn"
              className="h-10 w-full"
            >
              {submittingBatch ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add"}
            </Button>
          </div>
        </form>
      </section>

      {/* Batch Ledger & Transactional Adjustments */}
      <section className="space-y-3 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
            <Boxes className="h-4 w-4 text-[#2563EB]" />
            Inventory Batches ({data.batches.length})
          </h2>
          <span className="text-xs text-slate-500">
            Protected reserved quantities & negative stock blocked by SQL locks
          </span>
        </div>

        <div className="space-y-3">
          {data.batches.map((b) => (
            <div
              key={b.id}
              data-testid={`admin-batch-${b.batchNumber}`}
              className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="relative h-10 w-10 overflow-hidden rounded-xl border border-white bg-white">
                    <Image
                      src={b.medicineImageUrl}
                      alt={b.medicineName}
                      fill
                      sizes="40px"
                      className="object-cover"
                    />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#0F172A]">{b.medicineName}</span>
                      <span className="font-mono font-semibold text-[#2563EB]">
                        {b.batchNumber}
                      </span>
                      <Badge
                        variant={
                          b.isQuarantined || b.isRecalled || b.classification === "EXPIRED"
                            ? "danger"
                            : "emerald"
                        }
                      >
                        {b.classificationLabel}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-slate-600 tabular-nums">
                      On-hand: <strong>{b.quantityAvailable}</strong> · Reserved:{" "}
                      <strong>{b.quantityReserved}</strong> · Net Sellable:{" "}
                      <strong>{b.netAvailableUnits}</strong> · Exp: {b.expiryDate.slice(0, 10)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Adjustment type for ${b.batchNumber}`}
                    value={adjustModes[b.id] ?? "MANUAL_ADJUSTMENT"}
                    onChange={(e) =>
                      setAdjustModes((p) => ({
                        ...p,
                        [b.id]: e.target.value as
                          "STOCK_RECEIVED" | "MANUAL_ADJUSTMENT" | "DAMAGED_WRITE_OFF",
                      }))
                    }
                    className="h-9 rounded-lg border border-[#DCE6F2] bg-white px-2 text-[11px]"
                  >
                    <option value="STOCK_RECEIVED">Stock Receipt (+)</option>
                    <option value="MANUAL_ADJUSTMENT">Manual Adj (+/-)</option>
                    <option value="DAMAGED_WRITE_OFF">Damaged Write-Off (-)</option>
                  </select>
                  <Input
                    aria-label={`Delta for ${b.batchNumber}`}
                    type="number"
                    value={adjustDeltas[b.id] ?? ""}
                    onChange={(e) => setAdjustDeltas((p) => ({ ...p, [b.id]: e.target.value }))}
                    placeholder="Δ Qty"
                    className="h-9 w-20 bg-white text-[11px] tabular-nums"
                  />
                  <Input
                    aria-label={`Reason for ${b.batchNumber}`}
                    value={adjustReasons[b.id] ?? ""}
                    onChange={(e) => setAdjustReasons((p) => ({ ...p, [b.id]: e.target.value }))}
                    placeholder="Reason (min 5 chars)"
                    className="h-9 w-40 bg-white text-[11px]"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleAdjust(b.id)}
                    data-testid={`adjust-btn-${b.batchNumber}`}
                  >
                    Apply
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void handleFlag(b.id, b.isQuarantined ? "UNQUARANTINE" : "QUARANTINE")
                    }
                    className="border-amber-200 text-amber-800"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>{b.isQuarantined ? "Clear Hold" : "Quarantine"}</span>
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Inventory Movement History */}
      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
        <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
          <History className="h-4 w-4 text-[#2563EB]" />
          Inventory Movement Ledger ({data.movements.length})
        </h2>
        {data.movements.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No manual adjustments or batch fulfillment movements recorded yet.
          </p>
        ) : (
          <div className="mt-4 space-y-2 text-xs">
            {data.movements.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3.5 py-2.5"
              >
                <div>
                  <span className="font-bold text-[#0F172A]">{m.medicineName}</span> ·{" "}
                  <span className="font-mono text-[#2563EB]">{m.batchNumber}</span> ·{" "}
                  <Badge variant="sapphire">{m.movementType}</Badge>{" "}
                  <span className="text-slate-600">— {m.reason}</span>
                </div>
                <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                  {m.previousQuantity} → {m.resultingQuantity} ({m.quantityChange >= 0 ? "+" : ""}
                  {m.quantityChange})
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
