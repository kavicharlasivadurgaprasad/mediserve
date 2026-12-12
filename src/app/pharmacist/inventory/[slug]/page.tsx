import { UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { MedicineBatchDetailView } from "@/components/pharmacist/medicine-batch-detail";
import { PharmacistShell } from "@/components/pharmacist/pharmacist-shell";
import { DomainError } from "@/lib/domain/errors";
import { requirePageAuth } from "@/lib/rbac";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export default async function PharmacistMedicineBatchPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const actor = await requirePageAuth("/pharmacist/inventory", [UserRole.PHARMACIST]);
  const { slug } = await params;

  let detail;
  try {
    detail = await pharmacistServerService.getMedicineBatchDetail(actor, slug);
  } catch (error) {
    if (error instanceof DomainError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  const notifData = await pharmacistServerService.syncAndListNotifications(actor, true);

  return (
    <PharmacistShell
      pharmacistName={actor.name}
      pharmacistEmail={actor.email}
      unreadNotifications={notifData.unreadCount}
      breadcrumb={detail.medicine.name}
      title={`Batch Ledger · ${detail.medicine.name}`}
      subtitle="FEFO priority batches, active temporary checkout holds, committed order allocations, and audit history."
    >
      <MedicineBatchDetailView detail={detail} />
    </PharmacistShell>
  );
}
