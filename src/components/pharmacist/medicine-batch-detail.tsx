import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Boxes, History, Lock, PackageCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatPaiseToINR } from "@/lib/utils";
import type { PharmacistMedicineBatchDetail } from "@/types/pharmacist";

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function MedicineBatchDetailView({ detail }: { detail: PharmacistMedicineBatchDetail }) {
  const { medicine, stockSummary, batches, auditHistory } = detail;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/pharmacist/inventory"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Inventory Ledger
        </Link>
        <div className="flex items-center gap-1.5 rounded-full border border-[#DCE6F2] bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600">
          <Lock className="h-3.5 w-3.5 text-[#2563EB]" />
          Pricing & Stock Adjustment Restricted to ADMIN
        </div>
      </div>

      {/* Product Overview Card */}
      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[#DCE6F2] bg-[#EEF4F8]">
              <Image
                src={medicine.imageUrl}
                alt={medicine.name}
                fill
                sizes="80px"
                className="object-cover"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-[#0F172A]">{medicine.name}</h2>
                {medicine.requiresPrescription ? (
                  <Badge variant="rx">Rx Required</Badge>
                ) : (
                  <Badge variant="neutral">OTC</Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {medicine.genericName} · {medicine.manufacturer} · {medicine.categoryName}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {medicine.form} · {medicine.strength} · {medicine.packSize} · Unit Price:{" "}
                <strong className="text-[#0F172A] tabular-nums">
                  {formatPaiseToINR(medicine.pricePaise)}
                </strong>
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Storage: {medicine.storageInstructions}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-4 py-3 text-center">
              <p className="text-[11px] font-semibold text-slate-500">On Hand</p>
              <p className="font-display mt-0.5 text-xl font-bold text-[#0F172A] tabular-nums">
                {stockSummary.onHandTotal}
              </p>
            </div>
            <div className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-4 py-3 text-center">
              <p className="text-[11px] font-semibold text-slate-500">Reserved</p>
              <p className="font-display mt-0.5 text-xl font-bold text-[#0F172A] tabular-nums">
                {stockSummary.reservedTotal}
              </p>
            </div>
            <div className="rounded-2xl border border-[#DCE6F2] bg-[#EEF4F8] px-4 py-3 text-center">
              <p className="text-[11px] font-semibold text-[#2563EB]">Sellable FEFO</p>
              <p className="font-display mt-0.5 text-xl font-bold text-[#0F172A] tabular-nums">
                {stockSummary.availableUnits}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Batches Sorted by FEFO */}
      <section className="space-y-3 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
            <Boxes className="h-4 w-4 text-[#2563EB]" />
            Inventory Batches (FEFO Allocation Order)
          </h3>
          <span className="text-xs text-slate-500">{batches.length} total batches</span>
        </div>

        <div className="space-y-3">
          {batches.map((b) => (
            <div
              key={b.id}
              data-testid={`batch-card-${b.batchNumber}`}
              className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#0F172A]">
                    {b.batchNumber}
                  </span>
                  {b.fefoPriority !== null ? (
                    <Badge variant="sapphire">FEFO Priority #{b.fefoPriority}</Badge>
                  ) : (
                    <Badge variant="danger">Excluded from FEFO</Badge>
                  )}
                  <Badge variant={b.isSellable ? "emerald" : "danger"}>
                    {b.classificationLabel}
                  </Badge>
                  {b.isQuarantined && <Badge variant="danger">Quarantined</Badge>}
                  {b.isRecalled && <Badge variant="danger">Recalled</Badge>}
                </div>
                <span className="text-xs font-medium text-slate-600 tabular-nums">
                  Expiry: <strong>{formatShortDate(b.expiryDate)}</strong> (
                  {b.daysUntilExpiry > 0 ? `${b.daysUntilExpiry}d left` : "Expired"})
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-[#DCE6F2]">
                  <span className="text-slate-500">On-Hand:</span>{" "}
                  <strong className="tabular-nums">{b.quantityAvailable}</strong>
                </div>
                <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-[#DCE6F2]">
                  <span className="text-slate-500">Reserved:</span>{" "}
                  <strong className="tabular-nums">{b.quantityReserved}</strong>
                </div>
                <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-[#DCE6F2]">
                  <span className="text-slate-500">Net Sellable:</span>{" "}
                  <strong className="tabular-nums">{b.netAvailableUnits}</strong>
                </div>
              </div>

              {(b.activeReservations.length > 0 || b.committedOrders.length > 0) && (
                <div className="mt-3 grid grid-cols-1 gap-2 pt-1 text-[11px] sm:grid-cols-2">
                  {b.activeReservations.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                      <p className="font-bold text-amber-950">Active Temporary Reservations</p>
                      <ul className="mt-1 space-y-0.5 text-amber-900">
                        {b.activeReservations.map((res) => (
                          <li key={res.reservationId}>
                            {res.checkoutNumber}: {res.quantity} unit(s) (expires{" "}
                            {formatShortDate(res.expiresAt)})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {b.committedOrders.length > 0 && (
                    <div className="rounded-xl border border-[#BAE6FD] bg-sky-50/70 px-3 py-2">
                      <p className="flex items-center gap-1 font-bold text-[#14243D]">
                        <PackageCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                        Committed Order Allocations
                      </p>
                      <ul className="mt-1 space-y-0.5">
                        {b.committedOrders.map((ord) => (
                          <li key={ord.orderId}>
                            <Link
                              href={`/pharmacist/orders/${ord.orderId}`}
                              className="font-mono font-semibold text-[#2563EB] hover:underline"
                            >
                              {ord.orderNumber}
                            </Link>{" "}
                            · {ord.quantity} unit(s) ({ord.status.replace(/_/g, " ")})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Audit History */}
      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
        <h3 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
          <History className="h-4 w-4 text-[#2563EB]" />
          Inventory Audit History ({auditHistory.length})
        </h3>
        {auditHistory.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No batch audit events recorded yet.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-xs">
            {auditHistory.map((ev) => (
              <li
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3.5 py-2.5"
              >
                <span className="font-medium text-[#0F172A]">{ev.summary}</span>
                <span className="text-[11px] text-slate-500">
                  {ev.actorRole ?? "SYSTEM"} · {formatShortDate(ev.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
