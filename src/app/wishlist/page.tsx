import { UserRole } from "@prisma/client";
import { CustomerShell } from "@/components/customer/customer-shell";
import { WishlistPageView } from "@/components/customer/wishlist-page-view";
import { requirePageAuth } from "@/lib/rbac";
import { wishlistServerService } from "@/services/wishlist.server";

export const dynamic = "force-dynamic";

export default async function WishlistPage() {
  const actor = await requirePageAuth("/wishlist", [UserRole.CUSTOMER]);
  const initialWishlist = await wishlistServerService.listWishlist(actor.userId);

  return (
    <CustomerShell
      breadcrumb="Wishlist"
      title="Saved Medicines & Essentials"
      subtitle="Quick access to saved wellness products and monthly care refills persisted to your account."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <WishlistPageView initialWishlist={initialWishlist} />
    </CustomerShell>
  );
}
