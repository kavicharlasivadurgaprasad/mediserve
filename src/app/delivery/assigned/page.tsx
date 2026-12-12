import { UserRole } from "@prisma/client";
import { DeliveryShell } from "@/components/delivery/delivery-shell";
import { DeliveryTasksView } from "@/components/delivery/delivery-tasks-view";
import { requirePageAuth } from "@/lib/rbac";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export default async function DeliveryAssignedPage() {
  const actor = await requirePageAuth("/delivery/assigned", [UserRole.DELIVERY_PARTNER]);
  const [overview, assigned] = await Promise.all([
    deliveryPartnerService.getOverview(actor),
    deliveryPartnerService.listAssignedDeliveries(actor, "assigned"),
  ]);

  return (
    <DeliveryShell
      partnerName={actor.name}
      partnerEmail={actor.email}
      availability={overview.availability}
      unreadNotifications={overview.unreadNotificationsCount}
      breadcrumb="Assigned Queue"
      title="Assigned Deliveries"
      subtitle="Review newly dispatched orders, accept your route stops, or decline before pickup."
    >
      <DeliveryTasksView initialTasks={assigned} scope="assigned" />
    </DeliveryShell>
  );
}
