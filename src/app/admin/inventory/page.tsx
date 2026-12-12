import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { InventoryAdminView } from "@/components/admin/inventory-admin-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage() {
  const actor = await requirePageAuth("/admin/inventory", [UserRole.ADMIN]);
  const [data, notifs] = await Promise.all([
    adminServerService.listInventoryBatchesAndMovements(actor),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Inventory"
      title="Inventory Control & Movement Ledger"
      subtitle="Receive new FEFO batches, execute audited stock adjustments respecting reserved protections, and manage batch quarantine/recall status."
    >
      <InventoryAdminView initialData={data} />
    </AdminShell>
  );
}
