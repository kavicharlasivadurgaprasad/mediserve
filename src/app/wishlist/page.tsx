import { CustomerShell } from "@/components/customer/customer-shell";
import { WishlistPageView } from "@/components/customer/wishlist-page-view";
import { medicineService } from "@/services/medicine.service";

export default async function WishlistPage() {
  const allMedicines = await medicineService.listMedicines();

  return (
    <CustomerShell
      breadcrumb="Wishlist"
      title="Saved Medicines & Essentials"
      subtitle="Quick access to saved wellness products and monthly care refills."
    >
      <WishlistPageView allMedicines={allMedicines} />
    </CustomerShell>
  );
}
