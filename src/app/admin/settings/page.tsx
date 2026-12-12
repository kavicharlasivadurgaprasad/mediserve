import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { SettingsAdminView } from "@/components/admin/settings-admin-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const actor = await requirePageAuth("/admin/settings", [UserRole.ADMIN]);
  const [settings, notifs] = await Promise.all([
    adminServerService.getPlatformSettings(actor),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Platform Settings"
      title="Platform Configuration & Policy"
      subtitle="Manage delivery charges, FEFO & reservation timing, alert thresholds, and cancellation policy without compromising clinical safety invariants."
    >
      <SettingsAdminView initialSettings={settings} />
    </AdminShell>
  );
}
