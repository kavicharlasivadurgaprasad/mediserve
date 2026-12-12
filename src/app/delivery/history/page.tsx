import { UserRole } from "@prisma/client";
import { DeliveryHistoryView } from "@/components/delivery/delivery-history-view";
import { DeliveryShell } from "@/components/delivery/delivery-shell";
import { requirePageAuth } from "@/lib/rbac";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export default async function DeliveryHistoryPage() {
  const actor = await requirePageAuth("/delivery/history", [UserRole.DELIVERY_PARTNER]);
  const [overview, history] = await Promise.all([
    deliveryPartnerService.getOverview(actor),
    deliveryPartnerService.queryDeliveryHistory(actor, { status: "ALL", page: 1, pageSize: 10 }),
  ]);

  return (
    <DeliveryShell
      partnerName={actor.name}
      partnerEmail={actor.email}
      availability={overview.availability}
      unreadNotifications={overview.unreadNotificationsCount}
      breadcrumb="Completed & Exceptions"
      title="Delivery History"
      subtitle="Audit completed, failed, and returned delivery records with privacy-protected recipient summaries."
    >
      <DeliveryHistoryView initialHistory={history} />
    </DeliveryShell>
  );
}
