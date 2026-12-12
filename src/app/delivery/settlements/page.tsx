import { UserRole } from "@prisma/client";
import { DeliveryShell } from "@/components/delivery/delivery-shell";
import { DeliveryWalletView } from "@/components/delivery/delivery-wallet-view";
import { requirePageAuth } from "@/lib/rbac";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export default async function DeliverySettlementsPage() {
  const actor = await requirePageAuth("/delivery/settlements", [UserRole.DELIVERY_PARTNER]);
  const [overview, wallet] = await Promise.all([
    deliveryPartnerService.getOverview(actor),
    deliveryPartnerService.getCashWallet(actor),
  ]);

  return (
    <DeliveryShell
      partnerName={actor.name}
      partnerEmail={actor.email}
      availability={overview.availability}
      unreadNotifications={overview.unreadNotificationsCount}
      breadcrumb="Reconciliation"
      title="Cash Settlement Status"
      subtitle="Verify handover batches awaiting finance review and completed Administrator settlements."
    >
      <DeliveryWalletView initialWallet={wallet} focus="settlements" />
    </DeliveryShell>
  );
}
