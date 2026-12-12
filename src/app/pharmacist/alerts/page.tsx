import { UserRole } from "@prisma/client";
import { AlertsViewClient } from "@/components/pharmacist/alerts-view";
import { PharmacistShell } from "@/components/pharmacist/pharmacist-shell";
import { requirePageAuth } from "@/lib/rbac";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export default async function PharmacistAlertsPage() {
  const actor = await requirePageAuth("/pharmacist/alerts", [UserRole.PHARMACIST]);

  const [alertsData, notifData] = await Promise.all([
    pharmacistServerService.listOperationalAlerts(actor),
    pharmacistServerService.syncAndListNotifications(actor, true),
  ]);

  return (
    <PharmacistShell
      pharmacistName={actor.name}
      pharmacistEmail={actor.email}
      unreadNotifications={notifData.unreadCount}
      breadcrumb="Expiry & Stock Alerts"
      title="Low-Stock & Batch Expiry Alerts"
      subtitle="Database-backed operational safety flags across expired, near-expiry, quarantined, out-of-stock, and blocked order records."
    >
      <AlertsViewClient initialData={alertsData} />
    </PharmacistShell>
  );
}
