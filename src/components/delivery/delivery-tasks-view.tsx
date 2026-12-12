"use client";

import * as React from "react";
import Link from "next/link";
import { DeliveryStatus } from "@prisma/client";
import { ArrowRight, MapPin, PackageCheck, Truck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPaiseToINR } from "@/lib/utils";
import type { DeliveryTaskCard } from "@/types/delivery";

export function DeliveryTasksView({
  initialTasks,
  scope,
}: {
  initialTasks: DeliveryTaskCard[];
  scope: "assigned" | "active";
}) {
  const [tasks, setTasks] = React.useState(initialTasks);
  const [busyOrderId, setBusyOrderId] = React.useState<string | null>(null);
  const [declineTask, setDeclineTask] = React.useState<DeliveryTaskCard | null>(null);
  const [declineReason, setDeclineReason] = React.useState("");

  const reload = React.useCallback(async () => {
    const res = await fetch(`/api/delivery/assignments?scope=${scope}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { assignments?: DeliveryTaskCard[] };
    if (data.assignments) setTasks(data.assignments);
  }, [scope]);

  const runAction = async (orderId: string, actionPath: string, successMessage: string) => {
    setBusyOrderId(orderId);
    try {
      const res = await fetch(
        `/api/delivery/assignments/${encodeURIComponent(orderId)}/${actionPath}`,
        { method: "POST" }
      );
      const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!res.ok) {
        toast.error(data?.error?.message ?? "Operation failed.");
        return;
      }
      toast.success(successMessage);
      await reload();
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleDecline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!declineTask) return;
    setBusyOrderId(declineTask.orderId);
    try {
      const res = await fetch(
        `/api/delivery/assignments/${encodeURIComponent(declineTask.orderId)}/decline`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: declineReason }),
        }
      );
      const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!res.ok) {
        toast.error(data?.error?.message ?? "Could not decline task.");
        return;
      }
      toast.success("Assignment declined and returned to Admin Dispatch.");
      setDeclineTask(null);
      setDeclineReason("");
      await reload();
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-4">
      {tasks.length === 0 ? (
        <div className="rounded-3xl border border-[#DCE6F2] bg-white p-10 text-center shadow-xs">
          {scope === "assigned" ? (
            <PackageCheck className="mx-auto h-10 w-10 text-slate-400" />
          ) : (
            <Truck className="mx-auto h-10 w-10 text-slate-400" />
          )}
          <h2 className="font-display mt-3 text-lg font-bold text-[#0F172A]">
            {scope === "assigned" ? "No New Assigned Tasks" : "No Active Deliveries in Transit"}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {scope === "assigned"
              ? "Assigned tasks awaiting your acceptance appear here."
              : "Accepted, picked-up, and out-for-delivery stops appear here."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {tasks.map((task) => (
            <article
              key={task.deliveryId}
              data-testid={`task-card-${task.orderNumber}`}
              className="flex flex-col justify-between rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs font-bold text-[#2563EB]">{task.orderNumber}</p>
                    <h3 className="font-display mt-0.5 text-base font-bold text-[#0F172A]">
                      {task.recipientName}
                    </h3>
                  </div>
                  <Badge variant="sapphire">{task.deliveryStatus.replace(/_/g, " ")}</Badge>
                </div>

                <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
                    {task.city}, {task.state} &bull; {task.postalCode}
                  </p>
                  <p>Pickup: {task.pickupLocation}</p>
                  <p>
                    Package: <strong className="text-[#0F172A]">{task.packageSummary}</strong> (
                    {task.itemCount} items)
                  </p>
                  <p>
                    COD Payable:{" "}
                    <strong className="text-[#0F172A] tabular-nums">
                      {formatPaiseToINR(task.codAmountPaise)}
                    </strong>
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                {task.deliveryStatus === DeliveryStatus.ASSIGNED && (
                  <>
                    <Button
                      size="sm"
                      disabled={busyOrderId === task.orderId}
                      onClick={() => void runAction(task.orderId, "accept", "Assignment accepted.")}
                      className="min-h-[44px] flex-1"
                      data-testid={`accept-btn-${task.orderNumber}`}
                    >
                      Accept Assignment
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyOrderId === task.orderId}
                      onClick={() => setDeclineTask(task)}
                      className="min-h-[44px]"
                    >
                      <XCircle className="mr-1 h-4 w-4 text-rose-600" />
                      Decline
                    </Button>
                  </>
                )}

                {task.deliveryStatus === DeliveryStatus.ACCEPTED && (
                  <Button
                    size="sm"
                    disabled={busyOrderId === task.orderId}
                    onClick={() =>
                      void runAction(
                        task.orderId,
                        "pickup",
                        "Pharmacy pickup confirmed. Customer OTP issued."
                      )
                    }
                    className="min-h-[44px] flex-1"
                    data-testid={`pickup-btn-${task.orderNumber}`}
                  >
                    Confirm Pharmacy Pickup
                  </Button>
                )}

                {task.deliveryStatus === DeliveryStatus.PICKED_UP && (
                  <Button
                    size="sm"
                    disabled={busyOrderId === task.orderId}
                    onClick={() =>
                      void runAction(task.orderId, "out-for-delivery", "Marked Out for Delivery.")
                    }
                    className="min-h-[44px] flex-1"
                    data-testid={`dispatch-btn-${task.orderNumber}`}
                  >
                    Start Out for Delivery
                  </Button>
                )}

                <Link
                  href={`/delivery/orders/${task.orderId}`}
                  data-testid={`open-order-${task.orderNumber}`}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-4 text-xs font-bold text-[#0F172A] hover:bg-[#EEF4F8]"
                >
                  Open Details
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {declineTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#080D19]/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleDecline}
            className="w-full max-w-md rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-[#0F172A]">
              Decline {declineTask.orderNumber}
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Your access to this order will end immediately and it returns to Admin Dispatch.
            </p>
            <textarea
              required
              minLength={5}
              maxLength={240}
              rows={3}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="Explain why you are declining this assignment..."
              className="mt-3 w-full rounded-2xl border border-[#DCE6F2] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => {
                  setDeclineTask(null);
                  setDeclineReason("");
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busyOrderId === declineTask.orderId || declineReason.trim().length < 5}
                className="min-h-[44px] bg-rose-600 text-white hover:bg-rose-700"
              >
                Submit Decline
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
