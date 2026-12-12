import { UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { OrderPrepWorkbench } from "@/components/pharmacist/order-prep-workbench";
import { PharmacistShell } from "@/components/pharmacist/pharmacist-shell";
import { DomainError } from "@/lib/domain/errors";
import { requirePageAuth } from "@/lib/rbac";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export default async function PharmacistOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requirePageAuth("/pharmacist/orders", [UserRole.PHARMACIST]);
  const { id } = await params;

  let order;
  try {
    order = await pharmacistServerService.getFulfillmentOrderDetail(actor, id);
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
      breadcrumb={order.orderNumber}
      title={`Order Preparation · ${order.orderNumber}`}
      subtitle="Verify FEFO batch allocations, complete medicine checklist verification, and stage ready orders for courier dispatch."
    >
      <OrderPrepWorkbench initialOrder={order} />
    </PharmacistShell>
  );
}
