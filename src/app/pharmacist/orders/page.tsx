import { UserRole } from "@prisma/client";
import { OrdersFulfillmentQueue } from "@/components/pharmacist/orders-fulfillment-queue";
import { PharmacistShell } from "@/components/pharmacist/pharmacist-shell";
import { requirePageAuth } from "@/lib/rbac";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export default async function PharmacistOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const actor = await requirePageAuth("/pharmacist/orders", [UserRole.PHARMACIST]);
  const resolved = await searchParams;

  const validStatuses = new Set([
    "ACTIVE",
    "AWAITING_PREP",
    "PROCESSING",
    "PACKED",
    "READY_FOR_DISPATCH",
    "FULFILLMENT_BLOCKED",
    "COMPLETED",
    "ALL",
  ]);
  const initialStatus =
    resolved.status && validStatuses.has(resolved.status)
      ? (resolved.status as
          | "ACTIVE"
          | "AWAITING_PREP"
          | "PROCESSING"
          | "PACKED"
          | "READY_FOR_DISPATCH"
          | "FULFILLMENT_BLOCKED"
          | "COMPLETED"
          | "ALL")
      : "ACTIVE";

  const [ordersData, notifData] = await Promise.all([
    pharmacistServerService.queryFulfillmentOrders(actor, {
      status: initialStatus,
      rxFilter: "ALL",
      sort: "CREATED_ASC",
      page: 1,
      pageSize: 10,
    }),
    pharmacistServerService.syncAndListNotifications(actor, true),
  ]);

  return (
    <PharmacistShell
      pharmacistName={actor.name}
      pharmacistEmail={actor.email}
      unreadNotifications={notifData.unreadCount}
      breadcrumb="Orders Fulfillment"
      title="Pharmacy Order Fulfillment Queue"
      subtitle="Verify FEFO batch allocations, revalidate linked prescription approvals, and stage verified Cash on Delivery orders for dispatch."
    >
      <OrdersFulfillmentQueue initialData={ordersData} initialStatus={initialStatus} />
    </PharmacistShell>
  );
}
