import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminNotificationsClient } from "@/components/admin/notifications-admin-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  const actor = await requirePageAuth("/admin/notifications", [UserRole.ADMIN]);
  const data = await adminServerService.syncAndListAdminNotifications(actor, false);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={data.unreadCount}
      breadcrumb="Notifications"
      title="Administrator Operational Notifications"
      subtitle="Deduplicated operational notifications covering low inventory, expiring batches, ready-to-dispatch orders, Rx backlogs, and pending COD settlements."
    >
      <AdminNotificationsClient initialData={data} />
    </AdminShell>
  );
}
