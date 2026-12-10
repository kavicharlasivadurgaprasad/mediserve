import { UserRole } from "@prisma/client";
import { CustomerShell } from "@/components/customer/customer-shell";
import { PharmacistReviewPortal } from "@/components/pharmacist/pharmacist-review-portal";
import { requirePageAuth } from "@/lib/rbac";
import { catalogueServerService } from "@/services/catalogue.server";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export default async function PharmacistPortalPage() {
  const actor = await requirePageAuth("/pharmacist", [UserRole.PHARMACIST]);

  const [initialQueue, rxMedicinesRes] = await Promise.all([
    prescriptionServerService.listPharmacistQueue(),
    catalogueServerService.queryMedicines({ rx: "rx", page: 1, pageSize: 50 }),
  ]);

  return (
    <CustomerShell
      breadcrumb="Pharmacist Review"
      title="Prescription Verification Queue"
      subtitle="Manually inspect uploaded customer prescriptions, stream private documents securely, and scope approved Rx medicines and quantities."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <PharmacistReviewPortal
        initialQueue={initialQueue}
        rxMedicines={rxMedicinesRes.items}
        currentPharmacistId={actor.userId}
      />
    </CustomerShell>
  );
}
