import { UserRole } from "@prisma/client";
import { NotificationsViewClient } from "@/components/pharmacist/notifications-view";
import { PharmacistShell } from "@/components/pharmacist/pharmacist-shell";
import { requirePageAuth } from "@/lib/rbac";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export default async function PharmacistNotificationsPage() {
  const actor = await requirePageAuth("/pharmacist/notifications", [UserRole.PHARMACIST]);
  const data = await pharmacistServerService.syncAndListNotifications(actor, false);

  return (
    <PharmacistShell
      pharmacistName={actor.name}
      pharmacistEmail={actor.email}
      unreadNotifications={data.unreadCount}
      breadcrumb="Notifications"
      title="Pharmacist Operational Notifications"
      subtitle="Event-deduplicated alerts triggered by real prescription uploads, resubmissions, confirmed orders, low stock, and expiry windows."
    >
      <NotificationsViewClient initialData={data} />
    </PharmacistShell>
  );
}
