import { PrescriptionStatus, UserRole } from "@prisma/client";
import { PharmacistReviewPortal } from "@/components/pharmacist/pharmacist-review-portal";
import { PharmacistShell } from "@/components/pharmacist/pharmacist-shell";
import { requirePageAuth } from "@/lib/rbac";
import { catalogueServerService } from "@/services/catalogue.server";
import { pharmacistServerService } from "@/services/pharmacist.server";
import { prescriptionServerService } from "@/services/prescription.server";

export const dynamic = "force-dynamic";

export default async function PharmacistPrescriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ rx?: string; status?: string }>;
}) {
  const actor = await requirePageAuth("/pharmacist/prescriptions", [UserRole.PHARMACIST]);
  const resolved = await searchParams;

  const allowedStatuses = new Set<string>(Object.values(PrescriptionStatus));
  const initialStatus =
    resolved.status && allowedStatuses.has(resolved.status)
      ? (resolved.status as PrescriptionStatus)
      : "ALL";

  const [queueData, rxMedicinesRes, notifData] = await Promise.all([
    prescriptionServerService.queryPharmacistQueue(actor.userId, {
      status: initialStatus,
      page: 1,
      pageSize: 10,
    }),
    catalogueServerService.queryMedicines({ rx: "rx", page: 1, pageSize: 50 }),
    pharmacistServerService.syncAndListNotifications(actor, true),
  ]);

  return (
    <PharmacistShell
      pharmacistName={actor.name}
      pharmacistEmail={actor.email}
      unreadNotifications={notifData.unreadCount}
      breadcrumb="Prescriptions"
      title="Prescription Verification Workbench"
      subtitle="Inspect private customer prescription documents securely, manage assignment locks, and issue scoped clinical decisions."
    >
      <PharmacistReviewPortal
        initialQueue={queueData.items}
        rxMedicines={rxMedicinesRes.items}
        currentPharmacistId={actor.userId}
        initialSelectedRxId={resolved.rx}
        initialStatus={initialStatus}
        initialPagination={{
          total: queueData.total,
          page: queueData.page,
          totalPages: queueData.totalPages,
          counts: queueData.counts,
        }}
      />
    </PharmacistShell>
  );
}
