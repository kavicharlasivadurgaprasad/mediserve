import { CustomerShell } from "@/components/customer/customer-shell";
import { WishlistPageView } from "@/components/customer/wishlist-page-view";
import { requirePageAuth } from "@/lib/rbac";
import { catalogueServerService } from "@/services/catalogue.server";

export const dynamic = "force-dynamic";

export default async function WishlistPage() {
  const [actor, medicinesResult] = await Promise.all([
    requirePageAuth("/wishlist"),
    catalogueServerService.queryMedicines({ page: 1, pageSize: 50 }),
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
      <WishlistPageView allMedicines={medicinesResult.items} />
    </CustomerShell>
  );
}
