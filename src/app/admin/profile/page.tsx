import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { PharmacistProfileView } from "@/components/pharmacist/pharmacist-profile-view";
import { requirePageAuth } from "@/lib/rbac";
import { accountServerService } from "@/services/account.server";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminProfilePage() {
  const actor = await requirePageAuth("/admin/profile", [UserRole.ADMIN]);
  const [profile, auditData, notifs] = await Promise.all([
    accountServerService.getProfile(actor.userId),
    adminServerService.queryAuditLogs(actor, { actorRole: UserRole.ADMIN, page: 1, pageSize: 15 }),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Profile"
      title="Administrator Account Profile"
      subtitle="Update permitted contact information and inspect recent administrator governance actions."
    >
      <PharmacistProfileView
        initialProfile={profile}
        recentActivity={auditData.items.map((a) => ({
          id: a.id,
          action: a.action,
          entityType: a.entityType,
          entityId: a.entityId,
          summary: `${a.entityType}: ${a.action.replace(/_/g, " ").toLowerCase()} (${a.entityId})`,
          createdAt: a.createdAt,
        }))}
      />
    </AdminShell>
  );
}
