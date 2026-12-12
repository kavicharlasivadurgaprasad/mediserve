import { UserRole } from "@prisma/client";
import { DeliveryNotificationsView } from "@/components/delivery/delivery-notifications-view";
import { DeliveryShell } from "@/components/delivery/delivery-shell";
import { requirePageAuth } from "@/lib/rbac";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export default async function DeliveryNotificationsPage() {
  const actor = await requirePageAuth("/delivery/notifications", [UserRole.DELIVERY_PARTNER]);
  const [overview, notifications] = await Promise.all([
    deliveryPartnerService.getOverview(actor),
    deliveryPartnerService.syncAndListDeliveryNotifications(actor, false),
  ]);

  return (
    <DeliveryShell
      partnerName={actor.name}
      partnerEmail={actor.email}
      availability={overview.availability}
      unreadNotifications={notifications.unreadCount}
      breadcrumb="Alerts"
      title="Delivery Notifications"
      subtitle="Real-time alerts for new dispatches, pharmacy counter readiness, and COD settlement outcomes."
    >
      <DeliveryNotificationsView initialData={notifications} />
    </DeliveryShell>
  );
}
