import { UserRole } from "@prisma/client";
import { DeliveryShell } from "@/components/delivery/delivery-shell";
import { DeliveryTasksView } from "@/components/delivery/delivery-tasks-view";
import { requirePageAuth } from "@/lib/rbac";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export default async function DeliveryActivePage() {
  const actor = await requirePageAuth("/delivery/active", [UserRole.DELIVERY_PARTNER]);
  const [overview, active] = await Promise.all([
    deliveryPartnerService.getOverview(actor),
    deliveryPartnerService.listAssignedDeliveries(actor, "active"),
  ]);

  return (
    <DeliveryShell
      partnerName={actor.name}
      partnerEmail={actor.email}
      availability={overview.availability}
      unreadNotifications={overview.unreadNotificationsCount}
      breadcrumb="Active Route"
      title="Active Deliveries"
      subtitle="Confirm sealed pharmacy pickups, depart for customer doorsteps, and complete OTP + COD handovers."
    >
      <DeliveryTasksView initialTasks={active} scope="active" />
    </DeliveryShell>
  );
}
