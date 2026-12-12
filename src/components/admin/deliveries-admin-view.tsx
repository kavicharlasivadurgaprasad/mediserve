"use client";

import * as React from "react";
import { RefreshCw, ShieldAlert, Truck, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPaiseToINR } from "@/lib/utils";
import type { AdminDeliveryPartnerWorkload, AdminDeliveryQueueRow } from "@/types/admin";

export function DeliveriesAdminView({
  initialBoard,
}: {
  initialBoard: {
    queue: AdminDeliveryQueueRow[];
    partners: AdminDeliveryPartnerWorkload[];
  };
}) {
  const [board, setBoard] = React.useState(initialBoard);
  const [selectedPartner, setSelectedPartner] = React.useState<Record<string, string>>(() => {
    const activeDefault = initialBoard.partners.find((p) => p.isActive)?.id ?? "";
    const map: Record<string, string> = {};
    for (const q of initialBoard.queue) {
      map[q.orderId] = q.partnerId ?? activeDefault;
    }
    return map;
  });
  const [assigningId, setAssigningId] = React.useState<string | null>(null);

  const reload = async () => {
    const res = await fetch("/api/admin/deliveries", { cache: "no-store" });
    if (res.ok) setBoard(await res.json());
  };

  const assignPartner = async (orderId: string) => {
    const partnerId = selectedPartner[orderId];
    if (!partnerId) {
      toast.error("Select an active delivery partner first.");
      return;
    }
    setAssigningId(orderId);
    try {
      const res = await fetch("/api/admin/deliveries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, partnerId, note: "Assigned via Admin Dispatch Board" }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        toast.error(json.error?.message ?? "Assignment blocked");
        return;
      }
      toast.success("Delivery partner assigned atomically");
      await reload();
    } finally {
      setAssigningId(null);
    }
  };

  const activePartners = board.partners.filter((p) => p.isActive);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Ready-for-Dispatch Queue */}
      <section className="space-y-4 lg:col-span-8">
        <div className="flex items-center justify-between rounded-2xl border border-[#DCE6F2] bg-white px-5 py-3.5">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
            <Truck className="h-4 w-4 text-[#2563EB]" />
            Dispatch-Ready & Active Deliveries ({board.queue.length})
          </h2>
          <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>

        {board.queue.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#DCE6F2] bg-white p-10 text-center text-xs text-slate-500">
            No orders currently staged in READY_FOR_DISPATCH or transit states.
          </div>
        ) : (
          <div className="space-y-3">
            {board.queue.map((item) => {
              const eligible = item.rxEligible && item.inventoryEligible;
              return (
                <article
                  key={item.orderId}
                  data-testid={`delivery-queue-${item.orderNumber}`}
                  className="rounded-3xl border border-[#DCE6F2] bg-white p-5 text-xs shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#0F172A]">
                          {item.orderNumber}
                        </span>
                        <OrderStatusBadge status={item.orderStatus} />
                        <Badge variant="sapphire">{item.deliveryStatus}</Badge>
                        {!eligible && (
                          <Badge variant="danger" className="gap-1">
                            <ShieldAlert className="h-3 w-3" /> Check Blocked
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-slate-600">
                        Zone: {item.city || "—"}, {item.state || "—"} · COD Target:{" "}
                        <strong className="tabular-nums">
                          {formatPaiseToINR(item.codAmountPaise)}
                        </strong>{" "}
                        · Partner: <strong>{item.partnerName ?? "Unassigned"}</strong>
                      </p>
                    </div>

                    {(item.orderStatus === "READY_FOR_DISPATCH" ||
                      item.orderStatus === "ASSIGNED_FOR_DELIVERY") && (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Select delivery partner for ${item.orderNumber}`}
                          value={selectedPartner[item.orderId] ?? ""}
                          onChange={(e) =>
                            setSelectedPartner((p) => ({
                              ...p,
                              [item.orderId]: e.target.value,
                            }))
                          }
                          className="h-10 rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium"
                        >
                          <option value="">Select partner...</option>
                          {activePartners.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.activeAssignedCount} active)
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          disabled={assigningId === item.orderId || !eligible}
                          onClick={() => void assignPartner(item.orderId)}
                          data-testid={`assign-partner-btn-${item.orderNumber}`}
                        >
                          Assign
                        </Button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Delivery Partner Workload */}
      <aside className="space-y-3 rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs lg:col-span-4">
        <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
          <UserCheck className="h-4 w-4 text-[#2563EB]" />
          Delivery Partner Workload
        </h2>
        <div className="space-y-2.5 text-xs">
          {board.partners.map((p) => (
            <div key={p.id} className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#0F172A]">{p.name}</span>
                <div className="flex items-center gap-1.5">
                  <Badge
                    variant={
                      p.deliveryAvailability === "AVAILABLE"
                        ? "emerald"
                        : p.deliveryAvailability === "BUSY"
                          ? "rx"
                          : "neutral"
                    }
                  >
                    {p.deliveryAvailability}
                  </Badge>
                  <Badge variant={p.isActive ? "emerald" : "danger"}>
                    {p.isActive ? "Active" : "Suspended"}
                  </Badge>
                </div>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">{p.email}</p>
              <p className="mt-1.5 font-medium text-[#14243D] tabular-nums">
                Active Assigned: <strong>{p.activeAssignedCount}</strong> · Delivered:{" "}
                <strong>{p.deliveredCount}</strong>
              </p>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
