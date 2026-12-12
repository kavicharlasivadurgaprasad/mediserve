import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { StaffViewClient } from "@/components/admin/staff-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminStaffPage() {
  const actor = await requirePageAuth("/admin/staff", [UserRole.ADMIN]);
  const [staff, notifs] = await Promise.all([
    adminServerService.listStaff(actor),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Staff"
      title="Staff & Role Management"
      subtitle="Provision synthetic Pharmacist and Delivery Partner accounts, enforce last-admin protection, and audit status changes."
    >
      <StaffViewClient initialStaff={staff} currentAdminId={actor.userId} />
    </AdminShell>
  );
}
