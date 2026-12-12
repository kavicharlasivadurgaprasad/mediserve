import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { AuditLogsViewClient } from "@/components/admin/audit-logs-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  const actor = await requirePageAuth("/admin/audit-logs", [UserRole.ADMIN]);
  const [logs, notifs] = await Promise.all([
    adminServerService.queryAuditLogs(actor, { page: 1, pageSize: 20 }),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Audit Logs"
      title="Immutable Security & Operations Audit Log"
      subtitle="Read-only inspection of authentication events, catalogue price updates, stock adjustments, dispatch assignments, and COD settlements."
    >
      <AuditLogsViewClient initialData={logs} />
    </AdminShell>
  );
}
