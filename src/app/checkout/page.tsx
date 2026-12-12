import { UserRole } from "@prisma/client";
import { CheckoutView } from "@/components/customer/checkout-view";
import { CustomerShell } from "@/components/customer/customer-shell";
import { requirePageAuth } from "@/lib/rbac";
import { checkoutServerService } from "@/services/checkout.server";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const actor = await requirePageAuth("/checkout", [UserRole.CUSTOMER]);
  const initialContext = await checkoutServerService.getCustomerCheckoutContext(actor.userId);

  return (
    <CustomerShell
      breadcrumb="Checkout"
      title="Checkout & Stock Reservation"
      subtitle="Verify delivery details, pharmacist prescription clearance, and FEFO inventory reservation before payment integration."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <CheckoutView initialContext={initialContext} />
    </CustomerShell>
  );
}
