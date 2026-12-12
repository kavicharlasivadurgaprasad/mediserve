import { UserRole } from "@prisma/client";
import { InventoryOverviewClient } from "@/components/pharmacist/inventory-overview";
import { PharmacistShell } from "@/components/pharmacist/pharmacist-shell";
import { requirePageAuth } from "@/lib/rbac";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export default async function PharmacistInventoryPage() {
  const actor = await requirePageAuth("/pharmacist/inventory", [UserRole.PHARMACIST]);

  const [inventoryData, notifData] = await Promise.all([
    pharmacistServerService.queryInventory(actor, { page: 1, pageSize: 12 }),
    pharmacistServerService.syncAndListNotifications(actor, true),
  ]);

  return (
    <PharmacistShell
      pharmacistName={actor.name}
      pharmacistEmail={actor.email}
      unreadNotifications={notifData.unreadCount}
      breadcrumb="Inventory"
      title="Pharmacy FEFO Inventory Ledger"
      subtitle="Monitor on-hand stock, committed reservations, expired batch exclusions, and low-stock products aligned with checkout rules."
    >
      <InventoryOverviewClient initialData={inventoryData} />
    </PharmacistShell>
  );
}
