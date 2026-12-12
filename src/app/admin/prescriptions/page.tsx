import { UserRole } from "@prisma/client";
import { FileSpreadsheet, Lock, ShieldAlert, UserCheck } from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { Badge } from "@/components/ui/badge";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminPrescriptionOversightPage() {
  const actor = await requirePageAuth("/admin/prescriptions", [UserRole.ADMIN]);
  const [oversight, notifs] = await Promise.all([
    adminServerService.getPrescriptionOversight(actor),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Prescription Oversight"
      title="Clinical Prescription Oversight Metrics"
      subtitle="Aggregated turnaround statistics, pharmacist review load, and Rx-blocked fulfillment exceptions. Clinical decisions and prescription files remain strictly restricted to PHARMACIST accounts."
    >
      <div className="space-y-6">
        <div className="flex items-start gap-3 rounded-3xl border border-[#7DD3FC]/60 bg-white p-5 text-xs text-slate-700 shadow-2xs">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
          <div>
            <p className="font-bold text-[#0F172A]">Separation of Clinical Authority</p>
            <p className="mt-0.5">
              Administrators cannot view uploaded patient prescription documents or issue approval
              decisions on `/api/pharmacist/prescriptions/[id]/decision`. All clinical verification
              remains exclusively assigned to authorized `PHARMACIST` accounts.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Pending Review", val: oversight.counts.PENDING_REVIEW },
            { label: "Under Review", val: oversight.counts.UNDER_REVIEW },
            { label: "Approved", val: oversight.counts.APPROVED },
            { label: "Resubmission Req.", val: oversight.counts.RESUBMISSION_REQUIRED },
            { label: "Rejected", val: oversight.counts.REJECTED },
            {
              label: "Avg Turnaround",
              val: oversight.avgTurnaroundHours !== null ? `${oversight.avgTurnaroundHours}h` : "—",
            },
          ].map((k) => (
            <div key={k.label} className="rounded-2xl border border-[#DCE6F2] bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500">{k.label}</p>
              <p className="font-display mt-1 text-xl font-bold text-[#0F172A] tabular-nums">
                {k.val}
              </p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
              <UserCheck className="h-4 w-4 text-[#2563EB]" />
              Pharmacist Review Workload
            </h2>
            <div className="mt-4 space-y-2.5 text-xs">
              {oversight.workload.map((w) => (
                <div
                  key={w.pharmacistId}
                  className="flex items-center justify-between rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-4 py-3"
                >
                  <span className="font-bold text-[#0F172A]">{w.name}</span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <Badge variant="sapphire">Active: {w.activeAssigned}</Badge>
                    <Badge variant="emerald">Total Reviewed: {w.totalReviewed}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
              <ShieldAlert className="h-4 w-4 text-rose-600" />
              Rx / Fulfillment Exceptions ({oversight.exceptions.length})
            </h2>
            {oversight.exceptions.length === 0 ? (
              <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                <FileSpreadsheet className="h-4 w-4 text-[#2563EB]" />
                No Rx-blocked orders currently pending intervention.
              </p>
            ) : (
              <ul className="mt-4 space-y-2 text-xs">
                {oversight.exceptions.map((e) => (
                  <li
                    key={e.orderId}
                    className="rounded-2xl border border-rose-200 bg-rose-50/70 px-4 py-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0F172A]">{e.orderNumber}</span>
                      <OrderStatusBadge status={e.status} />
                    </div>
                    <p className="mt-1 text-rose-900">{e.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </AdminShell>
  );
}
