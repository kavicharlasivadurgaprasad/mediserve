import { UserRole } from "@prisma/client";
import { DeliveryShell } from "@/components/delivery/delivery-shell";
import { DeliveryWalletView } from "@/components/delivery/delivery-wallet-view";
import { requirePageAuth } from "@/lib/rbac";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export default async function DeliveryWalletPage() {
  const actor = await requirePageAuth("/delivery/wallet", [UserRole.DELIVERY_PARTNER]);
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
      breadcrumb="Cash on Delivery"
      title="COD Cash Wallet"
      subtitle="Track collected doorstep cash and submit handover batches for Administrator settlement verification."
    >
      <DeliveryWalletView initialWallet={wallet} focus="wallet" />
    </DeliveryShell>
  );
}
