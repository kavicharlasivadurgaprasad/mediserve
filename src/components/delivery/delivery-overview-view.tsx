"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DeliveryPartnerAvailability, DeliveryStatus } from "@prisma/client";
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, formatPaiseToINR } from "@/lib/utils";
import type { DeliveryPartnerOverview, DeliveryTaskCard } from "@/types/delivery";

const AVAILABILITY_OPTIONS: Array<{
  value: DeliveryPartnerAvailability;
  label: string;
  hint: string;
}> = [
  { value: DeliveryPartnerAvailability.AVAILABLE, label: "Available", hint: "Ready for dispatch" },
  { value: DeliveryPartnerAvailability.BUSY, label: "Busy", hint: "Completing active stop" },
  { value: DeliveryPartnerAvailability.OFFLINE, label: "Offline", hint: "Shift paused" },
];

export function DeliveryOverviewView({
  initialOverview,
}: {
  initialOverview: DeliveryPartnerOverview;
}) {
  const router = useRouter();
  const [overview, setOverview] = React.useState(initialOverview);
  const [updatingAvail, setUpdatingAvail] = React.useState(false);
  const [busyOrderId, setBusyOrderId] = React.useState<string | null>(null);
  const [declineOrder, setDeclineOrder] = React.useState<DeliveryTaskCard | null>(null);
  const [declineReason, setDeclineReason] = React.useState("");

  const refresh = React.useCallback(async () => {
    const res = await fetch("/api/delivery/overview", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { overview?: DeliveryPartnerOverview };
    if (data.overview) setOverview(data.overview);
  }, []);

  const handleAvailabilityChange = async (availability: DeliveryPartnerAvailability) => {
    if (availability === overview.availability) return;
    setUpdatingAvail(true);
    try {
      const res = await fetch("/api/delivery/availability", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ availability }),
      });
      const data = (await res.json().catch(() => null)) as {
        availability?: DeliveryPartnerAvailability;
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.availability) {
        toast.error(data?.error?.message ?? "Unable to update availability.");
        return;
      }
      setOverview((prev) => ({ ...prev, availability: data.availability! }));
      router.refresh();
      toast.success(`Availability updated to ${data.availability}`);
    } finally {
      setUpdatingAvail(false);
    }
  };

  const handleAccept = async (orderId: string) => {
    setBusyOrderId(orderId);
    try {
      const res = await fetch(`/api/delivery/assignments/${encodeURIComponent(orderId)}/accept`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        toast.error(data?.error?.message ?? "Could not accept assignment.");
        return;
      }
      toast.success("Assignment accepted. Proceed to pharmacy counter for pickup.");
      await refresh();
      router.refresh();
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleConfirmDecline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!declineOrder) return;
    setBusyOrderId(declineOrder.orderId);
    try {
      const res = await fetch(
        `/api/delivery/assignments/${encodeURIComponent(declineOrder.orderId)}/decline`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: declineReason }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        toast.error(data?.error?.message ?? "Could not decline assignment.");
        return;
      }
      toast.success("Assignment returned to dispatch queue.");
      setDeclineOrder(null);
      setDeclineReason("");
      await refresh();
      router.refresh();
    } finally {
      setBusyOrderId(null);
    }
  };

  const kpis = [
    {
      label: "Awaiting Acceptance",
      value: overview.assignedCount,
      icon: PackageCheck,
      tone: "text-[#2563EB] bg-[#2563EB]/10",
    },
    {
      label: "Active Route Stops",
      value: overview.activeCount,
      icon: Truck,
      tone: "text-sky-700 bg-sky-100",
    },
    {
      label: "Completed Today",
      value: overview.todayCompletedCount,
      icon: CheckCircle2,
      tone: "text-emerald-700 bg-emerald-100",
    },
    {
      label: "COD Collected Today",
      value: formatPaiseToINR(overview.cashCollectedTodayPaise),
      icon: Banknote,
      tone: "text-emerald-700 bg-emerald-100",
    },
    {
      label: "Pending Handover",
      value: formatPaiseToINR(overview.cashAwaitingHandoverPaise),
      icon: Clock,
      tone: "text-amber-700 bg-amber-100",
    },
    {
      label: "Admin Settled",
      value: formatPaiseToINR(overview.cashSettledPaise),
      icon: ShieldCheck,
      tone: "text-[#14243D] bg-slate-100",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Partner Shift Availability Strip */}
      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-wider text-[#2563EB] uppercase">
              Dispatch Shift Control
            </p>
            <h2 className="font-display mt-1 text-lg font-bold text-[#0F172A]">
              Partner Availability Status
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Synchronized live with the Administrator Dispatch Board.
            </p>
          </div>
          <div
            className="grid grid-cols-3 gap-2"
            role="group"
            aria-label="Availability status"
            data-testid="availability-switcher"
          >
            {AVAILABILITY_OPTIONS.map((opt) => {
              const active = overview.availability === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={updatingAvail}
                  onClick={() => void handleAvailabilityChange(opt.value)}
                  data-testid={`availability-${opt.value}`}
                  className={cn(
                    "flex min-h-[44px] flex-col items-center justify-center rounded-2xl border px-3 py-2 text-center transition",
                    active
                      ? "border-[#2563EB] bg-[#2563EB] text-white shadow-sm"
                      : "border-[#DCE6F2] bg-[#F8FAFC] text-[#0F172A] hover:border-[#7DD3FC]"
                  )}
                >
                  <span className="text-xs font-bold">{opt.label}</span>
                  <span className={cn("text-[10px]", active ? "text-[#BAE6FD]" : "text-slate-500")}>
                    {opt.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* KPI Metrics */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="flex items-center justify-between rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs"
            >
              <div>
                <p className="text-xs font-semibold text-slate-500">{kpi.label}</p>
                <p className="mt-1.5 text-2xl font-extrabold text-[#0F172A] tabular-nums">
                  {kpi.value}
                </p>
              </div>
              <span
                className={cn("flex h-11 w-11 items-center justify-center rounded-2xl", kpi.tone)}
              >
                <Icon className="h-5 w-5" />
              </span>
            </div>
          );
        })}
      </section>

      {/* Priority Active Delivery */}
      {overview.activeDelivery && (
        <section
          className="rounded-3xl border border-[#2563EB]/30 bg-gradient-to-br from-[#080D19] to-[#14243D] p-6 text-white shadow-md"
          data-testid="active-delivery-spotlight"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2563EB]/30 px-3 py-1 text-[11px] font-bold text-[#BAE6FD]">
                <Truck className="h-3.5 w-3.5" /> Priority Active Delivery &middot;{" "}
                {overview.activeDelivery.deliveryStatus.replace(/_/g, " ")}
              </span>
              <h2 className="font-display mt-3 text-xl font-bold">
                {overview.activeDelivery.orderNumber} &mdash;{" "}
                {overview.activeDelivery.recipientName}
              </h2>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-300">
                <MapPin className="h-3.5 w-3.5 text-[#7DD3FC]" />
                {overview.activeDelivery.addressLine1}, {overview.activeDelivery.city} &bull;{" "}
                {overview.activeDelivery.postalCode}
              </p>
              <p className="mt-2 text-xs text-slate-300">
                Package:{" "}
                <strong className="text-white">{overview.activeDelivery.packageSummary}</strong>{" "}
                &middot; COD to Collect:{" "}
                <strong className="text-[#7DD3FC] tabular-nums">
                  {formatPaiseToINR(overview.activeDelivery.codAmountPaise)}
                </strong>
              </p>
            </div>
            <Link
              href={`/delivery/orders/${overview.activeDelivery.orderId}`}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#1D4ED8]"
            >
              Open Stop Controls
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      )}

      {/* Assigned & In-Progress Deliveries */}
      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">
              Assigned &amp; Active Deliveries
            </h2>
            <p className="text-xs text-slate-500">
              Accept incoming dispatches, confirm pharmacy counter pickup, or open route stops.
            </p>
          </div>
          <Link
            href="/delivery/assigned"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DCE6F2] px-4 py-2 text-xs font-bold text-[#2563EB] hover:bg-[#EEF4F8]"
          >
            View All Tasks
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {overview.assignedDeliveries.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-[#DCE6F2] bg-[#F8FAFC] p-8 text-center">
            <PackageCheck className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-[#0F172A]">
              No active deliveries assigned yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Keep your shift status Available to receive dispatched orders from Admin.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {overview.assignedDeliveries.map((task) => (
              <div
                key={task.deliveryId}
                className="flex flex-col justify-between rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4"
                data-testid={`overview-task-${task.orderNumber}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-bold text-[#2563EB]">
                        {task.orderNumber}
                      </p>
                      <h3 className="mt-0.5 text-sm font-bold text-[#0F172A]">
                        {task.recipientName}
                      </h3>
                    </div>
                    <Badge variant="sapphire">{task.deliveryStatus.replace(/_/g, " ")}</Badge>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">
                    {task.city}, {task.state} &bull; {task.postalCode}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    {task.packageSummary} &middot; COD:{" "}
                    <strong className="text-[#0F172A] tabular-nums">
                      {formatPaiseToINR(task.codAmountPaise)}
                    </strong>
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {task.deliveryStatus === DeliveryStatus.ASSIGNED && (
                    <>
                      <Button
                        size="sm"
                        disabled={busyOrderId === task.orderId}
                        onClick={() => void handleAccept(task.orderId)}
                        className="min-h-[44px] flex-1"
                        data-testid={`accept-task-${task.orderNumber}`}
                      >
                        Accept Task
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyOrderId === task.orderId}
                        onClick={() => setDeclineOrder(task)}
                        className="min-h-[44px]"
                      >
                        <XCircle className="mr-1 h-4 w-4 text-rose-600" />
                        Decline
                      </Button>
                    </>
                  )}
                  <Link
                    href={`/delivery/orders/${task.orderId}`}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#DCE6F2] bg-white px-4 text-xs font-bold text-[#0F172A] hover:bg-slate-50"
                  >
                    Open Order
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {declineOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#080D19]/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleConfirmDecline}
            className="w-full max-w-md rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-[#0F172A]">
              Decline {declineOrder.orderNumber}
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Provide a clear dispatch reason. The order returns immediately to Admin Dispatch.
            </p>
            <textarea
              required
              minLength={5}
              maxLength={240}
              rows={3}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="Vehicle unavailable, route conflict, shift ending..."
              className="mt-3 w-full rounded-2xl border border-[#DCE6F2] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => {
                  setDeclineOrder(null);
                  setDeclineReason("");
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busyOrderId === declineOrder.orderId || declineReason.trim().length < 5}
                className="min-h-[44px] bg-rose-600 text-white hover:bg-rose-700"
              >
                Confirm Decline
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
