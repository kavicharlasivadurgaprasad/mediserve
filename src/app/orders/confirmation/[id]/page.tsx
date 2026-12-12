import { UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { CustomerShell } from "@/components/customer/customer-shell";
import { OrderConfirmationView } from "@/components/customer/order-confirmation-view";
import { DomainError } from "@/lib/domain/errors";
import { AuthorizationError, requirePageAuth } from "@/lib/rbac";
import { orderServerService } from "@/services/order.server";

export const dynamic = "force-dynamic";

export default async function OrderConfirmationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const actor = await requirePageAuth(`/orders/confirmation/${id}`, [UserRole.CUSTOMER]);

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
      breadcrumb="Order Confirmation"
      title={`Order Confirmed (${order.orderNumber})`}
      subtitle="Cash on Delivery confirmed with committed FEFO inventory reservation."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <OrderConfirmationView order={order} />
    </CustomerShell>
  );
}
