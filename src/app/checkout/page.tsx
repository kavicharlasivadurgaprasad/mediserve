import { CheckoutView } from "@/components/customer/checkout-view";
import { CustomerShell } from "@/components/customer/customer-shell";
import { requirePageAuth } from "@/lib/rbac";
import { accountServerService } from "@/services/account.server";
import { cartServerService } from "@/services/cart.server";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const actor = await requirePageAuth("/checkout");

  const [initialCart, addresses] = await Promise.all([
    cartServerService.getCart(actor.userId),
    accountServerService.listAddresses(actor.userId),
  ]);

  const initialEligibility = await prescriptionServerService.evaluateCartPrescriptionEligibility(
    actor.userId,
    initialCart
  );

  const defaultAddress = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;

  return (
    <CustomerShell
      breadcrumb="Checkout"
      title="Checkout & Prescription Gate"
      subtitle="Review medicines, server-enforced pharmacist prescription eligibility, and your default delivery address."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <CheckoutView
        initialCart={initialCart}
        defaultAddress={defaultAddress}
        initialEligibility={initialEligibility}
      />
    </CustomerShell>
  );
}
