import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { AnalyticsAdminView } from "@/components/admin/analytics-admin-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminAnalyticsPage() {
  const actor = await requirePageAuth("/admin/analytics", [UserRole.ADMIN]);
  const [report, notifs] = await Promise.all([
    adminServerService.getAnalyticsReport(actor, 30),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Analytics & Reports"
      title="Operational Analytics & Scoped Exports"
      subtitle="PostgreSQL-backed business metrics, staff throughput, and formula-safe CSV exports excluding PHI and private prescription assets."
    >
      <AnalyticsAdminView initialReport={report} />
    </AdminShell>
  );
}
