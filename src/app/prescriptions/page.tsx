import { CustomerShell } from "@/components/customer/customer-shell";
import { PrescriptionsView } from "@/components/customer/prescriptions-view";
import { requirePageAuth } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function PrescriptionsPage() {
  const actor = await requirePageAuth("/prescriptions");

  return (
    <CustomerShell
      breadcrumb="Prescriptions"
      title="Prescription Upload & Review"
      subtitle="Submit clear prescription documents for licensed pharmacist verification before payment."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <PrescriptionsView />
    </CustomerShell>
  );
}
