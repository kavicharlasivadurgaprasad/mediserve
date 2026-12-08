import { CartPageView } from "@/components/customer/cart-page-view";
import { CustomerShell } from "@/components/customer/customer-shell";

export default function CartPage() {
  return (
    <CustomerShell
      breadcrumb="Care Cart"
      title="Your Care Cart"
      subtitle="Review medicine quantities, prescription requirements, and estimated totals before checkout."
    >
      <CartPageView />
    </CustomerShell>
  );
}
