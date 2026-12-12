import Link from "next/link";
import { UserRole } from "@prisma/client";
import { ShieldAlert } from "lucide-react";
import { DeliveryOrderDetailView } from "@/components/delivery/delivery-order-detail-view";
import { DeliveryShell } from "@/components/delivery/delivery-shell";
import { requirePageAuth } from "@/lib/rbac";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export default async function DeliveryOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const actor = await requirePageAuth(`/delivery/orders/${id}`, [UserRole.DELIVERY_PARTNER]);
  const overview = await deliveryPartnerService.getOverview(actor);

  let detail = null;
  let errorMessage: string | null = null;
  try {
    detail = await deliveryPartnerService.getAssignedDeliveryDetail(actor, id);
  } catch (err) {
    errorMessage =
      err instanceof Error ? err.message : "This delivery task is unavailable or unauthorized.";
  }

  return (
    <DeliveryShell
      partnerName={actor.name}
      partnerEmail={actor.email}
      availability={overview.availability}
      unreadNotifications={overview.unreadNotificationsCount}
      breadcrumb="Delivery Detail"
      title={detail ? `Order ${detail.orderNumber}` : "Delivery Access Check"}
      subtitle="Verify sealed pharmacy package, proceed through delivery stages, and confirm doorstep OTP + COD."
    >
      {detail ? (
        <DeliveryOrderDetailView initialDetail={detail} />
      ) : (
        <div className="rounded-3xl border border-rose-200 bg-white p-8 text-center shadow-xs">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-600" />
          <h2 className="font-display mt-3 text-lg font-bold text-[#0F172A]">
            Delivery Task Unavailable
          </h2>
          <p className="mt-1 text-xs text-slate-600">{errorMessage}</p>
          <Link
            href="/delivery/assigned"
            className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-[#2563EB] px-5 text-xs font-bold text-white"
          >
            Return to Assigned Queue
          </Link>
        </div>
      )}
    </DeliveryShell>
  );
}
