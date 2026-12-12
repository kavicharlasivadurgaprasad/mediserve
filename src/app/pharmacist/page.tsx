import { UserRole } from "@prisma/client";
import { PharmacistOverviewDashboard } from "@/components/pharmacist/pharmacist-overview";
import { PharmacistShell } from "@/components/pharmacist/pharmacist-shell";
import { requirePageAuth } from "@/lib/rbac";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export default async function PharmacistOverviewPage() {
  const actor = await requirePageAuth("/pharmacist", [UserRole.PHARMACIST]);
  const overview = await pharmacistServerService.getOverviewStats(actor);

  return (
    <PharmacistShell
      pharmacistName={actor.name}
      pharmacistEmail={actor.email}
      unreadNotifications={overview.unreadNotificationsCount}
      breadcrumb="Dashboard Overview"
      title="Clinical & Fulfillment Control Center"
      subtitle="Monitor prescription verification queues, active Cash on Delivery preparation, FEFO inventory health, and batch expiry risks."
    >
      <PharmacistOverviewDashboard initialOverview={overview} />
    </PharmacistShell>
  );
}
