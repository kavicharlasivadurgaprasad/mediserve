import { CartPageView } from "@/components/customer/cart-page-view";
import { CustomerShell } from "@/components/customer/customer-shell";
import { requirePageAuth } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function CartPage() {
  const actor = await requirePageAuth("/cart");

  return (
    <CustomerShell
      breadcrumb="Care Cart"
      title="Your Care Cart"
      subtitle="Review medicine quantities, prescription requirements, and estimated totals before checkout."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <CartPageView />
    </CustomerShell>
  );
}
