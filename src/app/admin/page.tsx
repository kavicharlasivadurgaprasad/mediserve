import { UserRole } from "@prisma/client";
import { AdminOverviewDashboard } from "@/components/admin/admin-overview";
import { AdminShell } from "@/components/admin/admin-shell";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const actor = await requirePageAuth("/admin", [UserRole.ADMIN]);
  const overview = await adminServerService.getOverviewStats(actor, 30);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={overview.unreadNotificationsCount}
      breadcrumb="Dashboard Overview"
      title="Enterprise Operations Control"
      subtitle="Monitor customer accounts, pharmacy & delivery capacity, FEFO inventory health, and separated Cash on Delivery financial metrics."
    >
      <AdminOverviewDashboard initialOverview={overview} />
    </AdminShell>
  );
}
