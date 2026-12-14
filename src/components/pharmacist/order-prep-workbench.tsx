"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  History,
  Loader2,
  MapPin,
  PackageCheck,
  Play,
  ShieldAlert,
  ShieldCheck,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/orders/order-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPaiseToINR } from "@/lib/utils";
import type { PharmacistOrderDetail } from "@/types/pharmacist";

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export function OrderPrepWorkbench({ initialOrder }: { initialOrder: PharmacistOrderDetail }) {
  const [order, setOrder] = React.useState<PharmacistOrderDetail>(initialOrder);
  const [savingChecklist, setSavingChecklist] = React.useState(false);
  const [submittingAction, setSubmittingAction] = React.useState(false);
  const [exceptionReason, setExceptionReason] = React.useState("");
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const toggleChecklistItem = async (itemId: string) => {
    const currentlyChecked = new Set(order.preparationChecklist.checkedItemIds);
    if (currentlyChecked.has(itemId)) {
      currentlyChecked.delete(itemId);
    } else {
      currentlyChecked.add(itemId);
    }

    setSavingChecklist(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/pharmacist/orders/${encodeURIComponent(order.id)}/checklist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkedItemIds: Array.from(currentlyChecked) }),
      });
      const payload = (await res.json()) as {
        order?: PharmacistOrderDetail;
        error?: { message?: string };
      };
      if (!res.ok || !payload.order) {
        toast.error("Checklist update blocked", {
          description: payload.error?.message ?? "Unable to save checklist.",
        });
        return;
      }
      setOrder(payload.order);
    } catch {
      toast.error("Network error while saving checklist");
    } finally {
      setSavingChecklist(false);
    }
  };

  const runFulfillmentAction = async (
    action:
      | "START_PROCESSING"
      | "MARK_PACKED"
      | "MARK_READY_FOR_DISPATCH"
      | "BLOCK_FULFILLMENT"
      | "CANCEL_INVALID_RX",
    note?: string
  ) => {
    setSubmittingAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/pharmacist/orders/${encodeURIComponent(order.id)}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(note ? { note } : {}) }),
      });
      const payload = (await res.json()) as {
        order?: PharmacistOrderDetail;
        error?: { message?: string };
      };
      if (!res.ok || !payload.order) {
        const msg = payload.error?.message ?? "Fulfillment action blocked by server policy.";
        setErrorMsg(msg);
        toast.error("Fulfillment action blocked", { description: msg });
        return;
      }
      setOrder(payload.order);
      setExceptionReason("");
      toast.success(`Order ${payload.order.orderNumber} updated`, {
        description: `Status is now ${payload.order.status.replace(/_/g, " ")}.`,
      });
    } catch {
      setErrorMsg("Network error while updating fulfillment state.");
      toast.error("Network error while updating fulfillment state");
    } finally {
      setSubmittingAction(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/pharmacist/orders"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Fulfillment Queue
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-bold text-[#0F172A]">{order.orderNumber}</span>
          <OrderStatusBadge status={order.status} />
          {order.paymentStatus && <PaymentStatusBadge status={order.paymentStatus} />}
        </div>
      </div>

      {/* Live Revalidation Alert */}
      {(!order.validation.rxEligible ||
        !order.validation.inventoryEligible ||
        order.status === "FULFILLMENT_BLOCKED") && (
        <div
          role="alert"
          data-testid="fulfillment-validation-blocker"
          className="flex items-start gap-3 rounded-3xl border border-rose-200 bg-rose-50 p-5 text-rose-950"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div className="space-y-1 text-xs">
            <p className="text-sm font-bold">Fulfillment Safety Block Active</p>
            {!order.validation.rxEligible && <p>Rx Check: {order.validation.rxReason}</p>}
            {!order.validation.inventoryEligible && (
              <p>Inventory Check: {order.validation.inventoryReason}</p>
            )}
            {order.fulfillmentBlockedReason && (
              <p>Recorded Hold Note: {order.fulfillmentBlockedReason}</p>
            )}
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950"
        >
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Checklist, Batch Allocation & Prescription Gate */}
        <div className="space-y-6 lg:col-span-8">
          <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
                  <ClipboardCheck className="h-4 w-4 text-[#2563EB]" />
                  Medicine Preparation & FEFO Batch Checklist
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Confirm physical pack label, batch number, and expiry before sealing.
                </p>
              </div>
              <Badge variant={order.preparationChecklist.allChecked ? "emerald" : "sapphire"}>
                {order.preparationChecklist.checkedItemIds.length} / {order.items.length} Verified
              </Badge>
            </div>

            <div className="mt-4 space-y-3">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  data-testid={`prep-item-${item.id}`}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3.5">
                    <button
                      type="button"
                      disabled={
                        savingChecklist ||
                        !["CONFIRMED", "PROCESSING", "PACKING", "PACKED"].includes(order.status)
                      }
                      onClick={() => void toggleChecklistItem(item.id)}
                      data-testid={`checklist-toggle-${item.medicineSlug}`}
                      aria-pressed={item.checked}
                      aria-label={`Verify ${item.medicineName} batch ${item.batchNumber ?? "allocated"}`}
                      className={`mt-0.5 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
                        item.checked
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-slate-300 bg-white text-slate-400 hover:border-[#2563EB]"
                      } disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      <CheckCircle2 className="h-5 w-5" />
                    </button>

                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-white bg-white shadow-2xs">
                      <Image
                        src={item.imageUrl}
                        alt={item.medicineName}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/pharmacist/inventory/${item.medicineSlug}`}
                          className="text-sm font-bold text-[#0F172A] hover:text-[#2563EB] hover:underline"
                        >
                          {item.medicineName}
                        </Link>
                        {item.requiresPrescription ? (
                          <Badge variant="rx">Rx</Badge>
                        ) : (
                          <Badge variant="neutral">OTC</Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-600">
                        {item.packSize} · Quantity:{" "}
                        <strong className="text-[#0F172A] tabular-nums">{item.quantity}</strong> ·
                        Line total: {formatPaiseToINR(item.lineTotalPaise)}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                        <span className="rounded-md bg-white px-2 py-0.5 font-mono font-semibold text-[#14243D] ring-1 ring-[#DCE6F2]">
                          FEFO Batch: {item.batchNumber ?? "Unassigned"}
                        </span>
                        <span className="text-slate-500">
                          Exp:{" "}
                          {item.batchExpiryDate
                            ? new Date(item.batchExpiryDate).toLocaleDateString("en-IN", {
                                month: "short",
                                year: "numeric",
                                timeZone: "UTC",
                              })
                            : "—"}
                        </span>
                        <Badge variant={item.isBatchEligible ? "emerald" : "danger"}>
                          {item.batchStatusLabel}
                        </Badge>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Linked Prescriptions Verification */}
          {order.requiresPrescription && (
            <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
                  <FileCheck2 className="h-4 w-4 text-[#2563EB]" />
                  Prescription Gate Revalidation
                </h2>
                <Badge variant={order.validation.rxEligible ? "emerald" : "danger"}>
                  {order.validation.rxEligible ? "Approved & Active" : "Verification Blocked"}
                </Badge>
              </div>
              {order.linkedPrescriptions.length === 0 ? (
                <p className="mt-3 text-xs text-rose-700">{order.validation.rxReason}</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {order.linkedPrescriptions.map((rx) => (
                    <div
                      key={rx.id}
                      className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          href={`/pharmacist/prescriptions?rx=${rx.id}`}
                          className="font-mono font-bold text-[#2563EB] hover:underline"
                        >
                          {rx.referenceCode}
                        </Link>
                        <div className="flex items-center gap-2">
                          <Badge variant={rx.isCurrentlyValid ? "emerald" : "danger"}>
                            {rx.status.replace(/_/g, " ")}
                          </Badge>
                          <span className="text-slate-500">
                            Expires {formatDateTime(rx.expiresAt)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {rx.approvedMedicines.map((am) => (
                          <span
                            key={am.medicineId}
                            className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] ring-1 ring-[#DCE6F2]"
                          >
                            {am.medicineName} (Approved max {am.approvedQuantity})
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right: Actions Panel, Minimal Fulfillment Destination, Audit History */}
        <div className="space-y-6 lg:col-span-4">
          <section className="space-y-4 rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
              <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
              Fulfillment Actions
            </h2>

            <div className="space-y-2.5">
              {(order.status === "CONFIRMED" || order.status === "FULFILLMENT_BLOCKED") && (
                <Button
                  type="button"
                  disabled={submittingAction || !order.validation.canStartProcessing}
                  onClick={() =>
                    void runFulfillmentAction(
                      "START_PROCESSING",
                      "Pharmacist started order preparation and batch inspection."
                    )
                  }
                  data-testid="btn-start-processing"
                  className="h-11 w-full gap-2"
                >
                  {submittingAction ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  <span>Start Processing (PROCESSING)</span>
                </Button>
              )}

              {(order.status === "PROCESSING" || order.status === "PACKING") && (
                <Button
                  type="button"
                  disabled={submittingAction || !order.validation.canMarkPacked}
                  onClick={() =>
                    void runFulfillmentAction(
                      "MARK_PACKED",
                      "All items verified against FEFO batches and tamper-sealed."
                    )
                  }
                  data-testid="btn-mark-packed"
                  className="h-11 w-full gap-2 bg-emerald-700 hover:bg-emerald-800"
                >
                  <PackageCheck className="h-4 w-4" />
                  <span>Mark Order Packed (PACKED)</span>
                </Button>
              )}

              {order.status === "PACKED" && (
                <Button
                  type="button"
                  disabled={submittingAction || !order.validation.canMarkReadyForDispatch}
                  onClick={() =>
                    void runFulfillmentAction(
                      "MARK_READY_FOR_DISPATCH",
                      "Staged at pharmacy dispatch desk for courier handoff."
                    )
                  }
                  data-testid="btn-ready-dispatch"
                  className="h-11 w-full gap-2 bg-[#0284C7] hover:bg-[#0369A1]"
                >
                  <Truck className="h-4 w-4" />
                  <span>Ready for Dispatch</span>
                </Button>
              )}

              {!order.preparationChecklist.allChecked &&
                (order.status === "PROCESSING" || order.status === "PACKING") && (
                  <p className="text-[11px] font-medium text-amber-800">
                    Check all {order.items.length} preparation item(s) on the left to enable{" "}
                    <strong>Mark Order Packed</strong>.
                  </p>
                )}
            </div>

            {order.validation.canBlockFulfillment && (
              <div className="space-y-2.5 border-t border-slate-100 pt-4">
                <label
                  htmlFor="fulfillment-exception-note"
                  className="block text-xs font-semibold text-[#14243D]"
                >
                  Hold / Exception Reason
                </label>
                <Input
                  id="fulfillment-exception-note"
                  value={exceptionReason}
                  onChange={(e) => setExceptionReason(e.target.value)}
                  placeholder="e.g., Expired batch discovered or Rx verification mismatch"
                  className="bg-[#F8FAFC] text-xs"
                />
                <div className="flex flex-col gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submittingAction || exceptionReason.trim().length < 5}
                    onClick={() => void runFulfillmentAction("BLOCK_FULFILLMENT", exceptionReason)}
                    data-testid="btn-block-fulfillment"
                    className="h-10 gap-1.5 border-amber-300 bg-amber-50 text-xs text-amber-950 hover:bg-amber-100"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Place on Fulfillment Hold</span>
                  </Button>

                  {order.validation.canCancelInvalidRx && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submittingAction || exceptionReason.trim().length < 5}
                      onClick={() =>
                        void runFulfillmentAction("CANCEL_INVALID_RX", exceptionReason)
                      }
                      data-testid="btn-cancel-invalid-rx"
                      className="h-10 gap-1.5 border-rose-300 bg-rose-50 text-xs text-rose-800 hover:bg-rose-100"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Cancel Invalid Rx Order</span>
                    </Button>
                  )}
                </div>
              </div>
            )}

            <p className="rounded-xl bg-[#F8FAFC] px-3 py-2 text-[11px] text-slate-500">
              Note: Delivery partner handoff (`OUT_FOR_DELIVERY` / `DELIVERED`) and COD collection
              are restricted to Delivery Partner & Admin workflows.
            </p>
          </section>

          {/* Minimal Fulfillment-Only Recipient Card */}
          <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 text-xs shadow-xs">
            <h3 className="font-display flex items-center gap-2 text-sm font-bold text-[#0F172A]">
              <MapPin className="h-4 w-4 text-[#2563EB]" />
              Label & Zone Summary
            </h3>
            <div className="mt-3 space-y-1 text-slate-600">
              <p className="font-semibold text-[#0F172A]">
                {order.customerFulfillmentInfo.recipientName}
              </p>
              <p>
                {order.customerFulfillmentInfo.city}, {order.customerFulfillmentInfo.state}{" "}
                {order.customerFulfillmentInfo.postalCode}
              </p>
              <p className="pt-1 text-[11px] text-slate-500">
                COD Collection Target: {formatPaiseToINR(order.pricing.totalPaise)}
              </p>
            </div>
          </section>

          {/* Timeline */}
          <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 text-xs shadow-xs">
            <h3 className="font-display flex items-center gap-2 text-sm font-bold text-[#0F172A]">
              <History className="h-4 w-4 text-[#2563EB]" />
              Status History ({order.timeline.length})
            </h3>
            <ul className="mt-3 space-y-2">
              {order.timeline.map((ev) => (
                <li
                  key={ev.id}
                  className="rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 py-2"
                >
                  <p className="font-semibold text-[#0F172A]">{ev.toStatus.replace(/_/g, " ")}</p>
                  <p className="text-[11px] text-slate-500">
                    {ev.actorRole} · {formatDateTime(ev.createdAt)}
                  </p>
                  {ev.note && <p className="mt-0.5 text-[11px] text-slate-600">{ev.note}</p>}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
