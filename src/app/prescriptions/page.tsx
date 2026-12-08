import { CustomerShell } from "@/components/customer/customer-shell";
import { PrescriptionsView } from "@/components/customer/prescriptions-view";

export default function PrescriptionsPage() {
  return (
    <CustomerShell
      breadcrumb="Prescriptions"
      title="Prescription Upload & Review"
      subtitle="Submit clear prescription documents for licensed pharmacist verification before payment."
    >
      <PrescriptionsView />
    </CustomerShell>
  );
}
