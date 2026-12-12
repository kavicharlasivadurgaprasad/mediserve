import { UserRole } from "@prisma/client";
import { CustomerShell } from "@/components/customer/customer-shell";
import { OrdersHistoryView } from "@/components/customer/orders-history-view";
import { requirePageAuth } from "@/lib/rbac";
import { orderServerService } from "@/services/order.server";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const actor = await requirePageAuth("/orders", [UserRole.CUSTOMER]);
  const initialData = await orderServerService.listCustomerOrders(actor.userId, {
    page: 1,
    pageSize: 10,
  });

  return (
    <CustomerShell
      breadcrumb="Orders"
      title="Orders & Delivery Tracking"
      subtitle="Manage confirmed Cash on Delivery orders, real-time pharmacy preparation, and delivery tracking."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <OrdersHistoryView initialData={initialData} customerName={actor.name} />
    </CustomerShell>
  );
}
