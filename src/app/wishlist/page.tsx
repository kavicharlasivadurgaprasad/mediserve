import { CustomerShell } from "@/components/customer/customer-shell";
import { WishlistPageView } from "@/components/customer/wishlist-page-view";
import { requirePageAuth } from "@/lib/rbac";
import { medicineService } from "@/services/medicine.service";

export const dynamic = "force-dynamic";

export default async function WishlistPage() {
  const [actor, allMedicines] = await Promise.all([
    requirePageAuth("/wishlist"),
    medicineService.listMedicines(),
  ]);

  return (
    <CustomerShell
      breadcrumb="Wishlist"
      title="Saved Medicines & Essentials"
      subtitle="Quick access to saved wellness products and monthly care refills."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <WishlistPageView allMedicines={allMedicines} />
    </CustomerShell>
  );
}
