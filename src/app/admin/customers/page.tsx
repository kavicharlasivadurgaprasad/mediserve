import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { CustomersViewClient } from "@/components/admin/customers-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminCustomersPage() {
  const actor = await requirePageAuth("/admin/customers", [UserRole.ADMIN]);
  const [customers, notifs] = await Promise.all([
    adminServerService.listCustomers(actor, { page: 1, pageSize: 12 }),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Customers"
      title="Customer Account Governance"
      subtitle="Search registered customers, inspect order summaries, and activate or suspend accounts safely without breaking audit history."
    >
      <CustomersViewClient initialData={customers} />
    </AdminShell>
  );
}
