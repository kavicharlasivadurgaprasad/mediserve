import { CartPageView } from "@/components/customer/cart-page-view";
import { CustomerShell } from "@/components/customer/customer-shell";
import { requirePageAuth } from "@/lib/rbac";
import { cartServerService } from "@/services/cart.server";

export const dynamic = "force-dynamic";

export default async function CartPage() {
  const actor = await requirePageAuth("/cart");
  const initialCart = await cartServerService.getCart(actor.userId);

  return (
    <CustomerShell
      breadcrumb="Care Cart"
      title="Your Care Cart"
      subtitle="Review medicine quantities, prescription requirements, and server-verified totals before checkout."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <CartPageView initialCart={initialCart} />
    </CustomerShell>
  );
}
