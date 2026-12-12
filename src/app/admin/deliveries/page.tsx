import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { DeliveriesAdminView } from "@/components/admin/deliveries-admin-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminDeliveriesPage() {
  const actor = await requirePageAuth("/admin/deliveries", [UserRole.ADMIN]);
  const [board, notifs] = await Promise.all([
    adminServerService.listDeliveryBoard(actor),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Deliveries"
      title="Delivery Partner Assignment Foundation"
      subtitle="Assign verified Delivery Partners to READY_FOR_DISPATCH orders transactionally and inspect active courier workload."
    >
      <DeliveriesAdminView initialBoard={board} />
    </AdminShell>
  );
}
