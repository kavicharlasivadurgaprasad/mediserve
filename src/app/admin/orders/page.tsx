import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { OrdersAdminView } from "@/components/admin/orders-admin-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const actor = await requirePageAuth("/admin/orders", [UserRole.ADMIN]);
  const [data, notifs] = await Promise.all([
    adminServerService.listAdminOrders(actor, { page: 1, pageSize: 12 }),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Orders"
      title="Platform Order Oversight"
      subtitle="Inspect full order lifecycle progression, Rx readiness, and execute audited operational cancellations."
    >
      <OrdersAdminView initialData={data} />
    </AdminShell>
  );
}
