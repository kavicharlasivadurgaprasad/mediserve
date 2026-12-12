"use client";

import * as React from "react";
import { UserRole } from "@prisma/client";
import { ChevronLeft, ChevronRight, Lock, RefreshCw, ScrollText, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminAuditLogRow } from "@/types/admin";

export function AuditLogsViewClient({
  initialData,
}: {
  initialData: {
    items: AdminAuditLogRow[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}) {
  const [data, setData] = React.useState(initialData);
  const [search, setSearch] = React.useState("");
  const [actorRole, setActorRole] = React.useState<"ALL" | UserRole>("ALL");
  const [loading, setLoading] = React.useState(false);

  const load = async (opts?: { page?: number; role?: "ALL" | UserRole }) => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        actorRole: opts?.role ?? actorRole,
        page: String(opts?.page ?? data.page),
        pageSize: "20",
      });
      if (search.trim()) sp.set("search", search.trim());
      const res = await fetch(`/api/admin/audit-logs?${sp.toString()}`, { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 rounded-2xl border border-[#DCE6F2] bg-white px-4 py-3 text-xs text-slate-600">
        <Lock className="h-4 w-4 text-[#2563EB]" />
        <span>
          Read-Only Immutable Ledger: Protected by PostgreSQL append-only trigger
          (`prevent_audit_log_mutation`). Sensitive tokens/hashes are automatically redacted.
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load({ page: 1 });
        }}
        className="grid grid-cols-1 gap-2.5 rounded-3xl border border-[#DCE6F2] bg-white p-4 sm:grid-cols-12"
      >
        <div className="relative sm:col-span-6">
          <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
          <Input
            aria-label="Search audit events"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Action, entityType, or entityId..."
            className="h-10 bg-[#F8FAFC] pl-9 text-xs"
          />
        </div>
        <div className="sm:col-span-4">
          <select
            aria-label="Filter actor role"
            value={actorRole}
            onChange={(e) => {
              const next = e.target.value as "ALL" | UserRole;
              setActorRole(next);
              void load({ role: next, page: 1 });
            }}
            className="h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium"
          >
            <option value="ALL">All Roles</option>
            <option value="ADMIN">ADMIN</option>
            <option value="PHARMACIST">PHARMACIST</option>
            <option value="DELIVERY_PARTNER">DELIVERY_PARTNER</option>
            <option value="CUSTOMER">CUSTOMER</option>
          </select>
        </div>
        <Button type="submit" size="sm" className="h-10 sm:col-span-1">
          Filter
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void load()}
          className="h-10 sm:col-span-1"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </form>

      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
        <h2 className="font-display mb-4 flex items-center gap-2 text-base font-bold text-[#0F172A]">
          <ScrollText className="h-4 w-4 text-[#2563EB]" />
          Platform Audit Trail ({data.total})
        </h2>
        <div className="space-y-2 text-xs">
          {data.items.map((ev) => (
            <div
              key={ev.id}
              data-testid={`audit-row-${ev.id}`}
              className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[#0F172A]">{ev.action}</span>
                  {ev.actorRole && <Badge variant="sapphire">{ev.actorRole}</Badge>}
                  <span className="text-slate-500">
                    {ev.entityType} · {ev.entityId}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {ev.actorName ?? "System"} · {ev.createdAt.slice(0, 19).replace("T", " ")} UTC
                </span>
              </div>
              {Object.keys(ev.metadata).length > 0 && (
                <pre className="mt-2 overflow-x-auto rounded-xl bg-white p-2 font-mono text-[10px] text-slate-600">
                  {JSON.stringify(ev.metadata)}
                </pre>
              )}
            </div>
          ))}
        </div>

        {data.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
            <span>
              Page {data.page} of {data.totalPages}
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
      </section>
    </div>
  );
}
