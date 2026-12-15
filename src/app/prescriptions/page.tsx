import { UserRole } from "@prisma/client";
import { CustomerShell } from "@/components/customer/customer-shell";
import { PrescriptionsView } from "@/components/customer/prescriptions-view";
import { getEnv, getPrescriptionMaxBytes } from "@/lib/env";
import { requirePageAuth } from "@/lib/rbac";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export default async function PrescriptionsPage() {
  const actor = await requirePageAuth("/prescriptions", [UserRole.CUSTOMER]);
  const env = getEnv();
  const initialPrescriptions = await prescriptionServerService.listCustomerPrescriptions(
    actor.userId
  );

  return (
    <CustomerShell
      breadcrumb="Prescriptions"
      title="Prescription Upload & Review"
      subtitle="Submit clear prescription documents into private object storage for licensed pharmacist review prior to payment."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <PrescriptionsView
        initialPrescriptions={initialPrescriptions}
        customerName={actor.name}
        maxBytes={getPrescriptionMaxBytes(env)}
      />
    </CustomerShell>
  );
}
