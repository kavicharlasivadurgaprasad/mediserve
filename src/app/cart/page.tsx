import { UserRole } from "@prisma/client";
import { CartPageView } from "@/components/customer/cart-page-view";
import { CustomerShell } from "@/components/customer/customer-shell";
import { requirePageAuth } from "@/lib/rbac";
import { cartServerService } from "@/services/cart.server";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export default async function CartPage() {
  const actor = await requirePageAuth("/cart", [UserRole.CUSTOMER]);
  const initialCart = await cartServerService.getCart(actor.userId);
  const initialEligibility = await prescriptionServerService.evaluateCartPrescriptionEligibility(
    actor.userId,
    initialCart
  );

  return (
    <CustomerShell
      breadcrumb="Care Cart"
      title="Your Care Cart"
      subtitle="Review medicine quantities, server-verified prescription eligibility, and totals before checkout."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <CartPageView initialCart={initialCart} initialEligibility={initialEligibility} />
    </CustomerShell>
  );
}
