import { CheckoutView } from "@/components/customer/checkout-view";
import { CustomerShell } from "@/components/customer/customer-shell";

export default function CheckoutPage() {
  return (
    <CustomerShell
      breadcrumb="Checkout"
      title="Checkout & Prescription Gate"
      subtitle="Review medicines, prescription approval requirements, and delivery details."
    >
      <CheckoutView />
    </CustomerShell>
  );
}
