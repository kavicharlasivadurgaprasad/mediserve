"use client";

import * as React from "react";
import {
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPaiseToINR } from "@/lib/utils";
import type { AdminCustomerDetail, AdminCustomerRow } from "@/types/admin";

export function CustomersViewClient({
  initialData,
}: {
  initialData: {
    items: AdminCustomerRow[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}) {
  const [data, setData] = React.useState(initialData);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<"ALL" | "ACTIVE" | "SUSPENDED">("ALL");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [selectedDetail, setSelectedDetail] = React.useState<AdminCustomerDetail | null>(null);
  const [reason, setReason] = React.useState("");
  const [togglingId, setTogglingId] = React.useState<string | null>(null);

  const load = async (opts?: { page?: number; status?: "ALL" | "ACTIVE" | "SUSPENDED" }) => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        status: opts?.status ?? status,
        page: String(opts?.page ?? data.page),
        pageSize: "12",
      });
      if (search.trim()) sp.set("search", search.trim());
      if (dateFrom) sp.set("dateFrom", dateFrom);
      if (dateTo) sp.set("dateTo", dateTo);
      const res = await fetch(`/api/admin/customers?${sp.toString()}`, { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  const inspectCustomer = async (id: string) => {
    const res = await fetch(`/api/admin/customers/${id}`, { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { customer: AdminCustomerDetail };
      setSelectedDetail(json.customer);
    }
  };

  const toggleStatus = async (customer: AdminCustomerRow) => {
    if (reason.trim().length < 5) {
      toast.error("Provide an audit reason (min 5 characters)");
      return;
    }
    setTogglingId(customer.id);
    try {
      const res = await fetch(`/api/admin/customers/${customer.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !customer.isActive, reason: reason.trim() }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        toast.error(json.error?.message ?? "Failed to update account status");
        return;
      }
      toast.success(
        `${customer.name} ${customer.isActive ? "suspended (active sessions revoked)" : "re-activated"}`
      );
      setReason("");
      await load({ page: data.page });
      if (selectedDetail?.id === customer.id) await inspectCustomer(customer.id);
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-3xl border border-[#DCE6F2] bg-white p-4 shadow-2xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load({ page: 1 });
          }}
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-12"
        >
          <div className="relative sm:col-span-4">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search customers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer name or email..."
              className="h-10 bg-[#F8FAFC] pl-9 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <select
              aria-label="Filter account status"
              value={status}
              onChange={(e) => {
                const next = e.target.value as "ALL" | "ACTIVE" | "SUSPENDED";
                setStatus(next);
                void load({ status: next, page: 1 });
              }}
              className="h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Accounts</option>
              <option value="SUSPENDED">Suspended Accounts</option>
            </select>
          </div>
          <Input
            type="date"
            aria-label="Registered from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-10 bg-[#F8FAFC] text-xs sm:col-span-2"
          />
          <Input
            type="date"
            aria-label="Registered to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-10 bg-[#F8FAFC] text-xs sm:col-span-2"
          />
          <Button type="submit" size="sm" className="h-10 sm:col-span-1">
            Filter
          </Button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-1 items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#2563EB]" />
            <Input
              aria-label="Suspension or activation reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Audit reason required before suspending or activating a customer (min 5 chars)..."
              className="h-9 max-w-lg bg-[#F8FAFC] text-xs"
            />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-3xl border border-[#DCE6F2] bg-white shadow-xs lg:col-span-8">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-[#DCE6F2] bg-[#F8FAFC] text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-3 py-3 text-right">Orders</th>
                  <th className="px-3 py-3 text-right">Total Value</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Governance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((c) => (
                  <tr
                    key={c.id}
                    data-testid={`admin-customer-row-${c.email}`}
                    className="hover:bg-[#F8FAFC]/80"
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void inspectCustomer(c.id)}
                        className="text-left hover:text-[#2563EB]"
                      >
                        <p className="font-bold text-[#0F172A]">{c.name}</p>
                        <p className="text-[11px] text-slate-500">{c.email}</p>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {c.orderCount} ({c.prescriptionCount} Rx)
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">
                      {formatPaiseToINR(c.totalSpentPaise)}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={c.isActive ? "emerald" : "danger"}>
                        {c.isActive ? "Active" : "Suspended"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={togglingId === c.id}
                        onClick={() => void toggleStatus(c)}
                        data-testid={`toggle-customer-${c.email}`}
                        className={
                          c.isActive
                            ? "border-rose-200 text-rose-700"
                            : "border-emerald-200 text-emerald-700"
                        }
                      >
                        {c.isActive ? (
                          <UserX className="h-3.5 w-3.5" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5" />
                        )}
                        <span>{c.isActive ? "Suspend" : "Activate"}</span>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs">
              <span className="text-slate-500 tabular-nums">
                Page {data.page} of {data.totalPages} ({data.total} customers)
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={data.page <= 1}
                  onClick={() => void load({ page: data.page - 1 })}
                >
                  <ChevronLeft className="h-4 w-4" /> Prev
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={data.page >= data.totalPages}
                  onClick={() => void load({ page: data.page + 1 })}
                >
                  Next <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>

        <aside className="rounded-3xl border border-[#DCE6F2] bg-white p-5 text-xs shadow-xs lg:col-span-4">
          {!selectedDetail ? (
            <p className="py-10 text-center text-slate-500">
              Select a customer row to inspect recent order & activity summary (private prescription
              files and credentials remain redacted).
            </p>
          ) : (
            <div className="space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <p className="font-display text-base font-bold text-[#0F172A]">
                  {selectedDetail.name}
                </p>
                <p className="text-slate-500">{selectedDetail.email}</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Phone: {selectedDetail.phone ?? "Not provided"} · Joined{" "}
                  {selectedDetail.createdAt.slice(0, 10)}
                </p>
              </div>
              <div>
                <p className="font-bold text-[#0F172A]">
                  Recent Orders ({selectedDetail.recentOrders.length})
                </p>
                <ul className="mt-2 space-y-1.5">
                  {selectedDetail.recentOrders.map((o) => (
                    <li
                      key={o.id}
                      className="flex justify-between rounded-xl bg-[#F8FAFC] px-3 py-2"
                    >
                      <span className="font-mono font-semibold">{o.orderNumber}</span>
                      <span className="tabular-nums">{formatPaiseToINR(o.totalPaise)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-bold text-[#0F172A]">Recent Account Activity</p>
                <ul className="mt-2 space-y-1">
                  {selectedDetail.recentActivity.map((a) => (
                    <li key={a.id} className="text-[11px] text-slate-600">
                      {a.action.replace(/_/g, " ")} · {a.createdAt.slice(0, 10)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
