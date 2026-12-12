import { UserRole } from "@prisma/client";
import { DeliveryOverviewView } from "@/components/delivery/delivery-overview-view";
import { DeliveryShell } from "@/components/delivery/delivery-shell";
import { requirePageAuth } from "@/lib/rbac";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export default async function DeliveryOverviewPage() {
  const actor = await requirePageAuth("/delivery", [UserRole.DELIVERY_PARTNER]);
  const overview = await deliveryPartnerService.getOverview(actor);

  return (
    <DeliveryShell
      partnerName={actor.name}
      partnerEmail={actor.email}
      availability={overview.availability}
      unreadNotifications={overview.unreadNotificationsCount}
      breadcrumb="Courier Dashboard"
      title="Delivery Partner Workspace"
      subtitle="Manage shift availability, pharmacy counter pickups, doorstep OTP verification, and COD wallet handovers."
    >
      <DeliveryOverviewView initialOverview={overview} />
    </DeliveryShell>
  );
}
