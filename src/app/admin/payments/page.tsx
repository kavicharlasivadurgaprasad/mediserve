import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { PaymentsAdminView } from "@/components/admin/payments-admin-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage() {
  const actor = await requirePageAuth("/admin/payments", [UserRole.ADMIN]);
  const [data, notifs] = await Promise.all([
    adminServerService.listCodPayments(actor),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="COD Payments"
      title="Cash on Delivery Financial Reconciliation"
      subtitle="Distinguish unpaid COD orders, partner cash collection, and idempotent platform settlements in integer paise."
    >
      <PaymentsAdminView initialData={data} />
    </AdminShell>
  );
}
