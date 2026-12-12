import { UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { CustomerShell } from "@/components/customer/customer-shell";
import { OrderDetailViewClient } from "@/components/customer/order-detail-view";
import { DomainError } from "@/lib/domain/errors";
import { AuthorizationError, requirePageAuth } from "@/lib/rbac";
import { orderServerService } from "@/services/order.server";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePageAuth(`/orders/${id}`, [UserRole.CUSTOMER]);

  let order;
  try {
    order = await orderServerService.getOrderDetail(actor, id);
  } catch (err) {
    if (err instanceof DomainError && err.status === 404) {
      notFound();
    }
    if (err instanceof AuthorizationError) {
      notFound();
    }
    throw err;
  }

  return (
    <CustomerShell
      breadcrumb={`Order ${order.orderNumber}`}
      title={`Order ${order.orderNumber}`}
      subtitle="Live database-verified pharmacy preparation and Cash on Delivery tracking timeline."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <OrderDetailViewClient initialOrder={order} />
    </CustomerShell>
  );
}
