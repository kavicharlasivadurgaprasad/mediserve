import { UserRole } from "@prisma/client";
import { DeliveryShell } from "@/components/delivery/delivery-shell";
import { PharmacistProfileView } from "@/components/pharmacist/pharmacist-profile-view";
import { prisma } from "@/lib/db";
import { requirePageAuth } from "@/lib/rbac";
import { accountServerService } from "@/services/account.server";
import { deliveryPartnerService } from "@/services/delivery-partner.server";

export const dynamic = "force-dynamic";

export default async function DeliveryProfilePage() {
  const actor = await requirePageAuth("/delivery/profile", [UserRole.DELIVERY_PARTNER]);
  const [overview, profile, logs] = await Promise.all([
    deliveryPartnerService.getOverview(actor),
    accountServerService.getProfile(actor.userId),
    prisma.auditLog.findMany({
      where: { actorId: actor.userId },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);

  return (
    <DeliveryShell
      partnerName={actor.name}
      partnerEmail={actor.email}
      availability={overview.availability}
      unreadNotifications={overview.unreadNotificationsCount}
      breadcrumb="Profile"
      title="Delivery Partner Profile"
      subtitle="Manage contact details and review your recent delivery audit trail."
    >
      <PharmacistProfileView
        initialProfile={profile}
        recentActivity={logs.map((l) => ({
          id: l.id,
          action: l.action,
          entityType: l.entityType,
          entityId: l.entityId,
          summary: `${l.entityType}: ${l.action.replace(/_/g, " ").toLowerCase()} (${l.entityId})`,
          createdAt: l.createdAt.toISOString(),
        }))}
      />
    </DeliveryShell>
  );
}
