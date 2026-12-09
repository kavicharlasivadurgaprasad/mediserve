import { CheckoutView } from "@/components/customer/checkout-view";
import { CustomerShell } from "@/components/customer/customer-shell";
import { requirePageAuth } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const actor = await requirePageAuth("/checkout");

  return (
    <CustomerShell
      breadcrumb="Checkout"
      title="Checkout & Prescription Gate"
      subtitle="Review medicines, prescription approval requirements, and delivery details."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <CheckoutView />
    </CustomerShell>
  );
}
