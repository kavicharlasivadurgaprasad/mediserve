import { UserRole } from "@prisma/client";
import { PharmacistProfileView } from "@/components/pharmacist/pharmacist-profile-view";
import { PharmacistShell } from "@/components/pharmacist/pharmacist-shell";
import { requirePageAuth } from "@/lib/rbac";
import { accountServerService } from "@/services/account.server";
import { pharmacistServerService } from "@/services/pharmacist.server";

export const dynamic = "force-dynamic";

export default async function PharmacistProfilePage() {
  const actor = await requirePageAuth("/pharmacist/profile", [UserRole.PHARMACIST]);

  const [profile, recentActivity, notifData] = await Promise.all([
    accountServerService.getProfile(actor.userId),
    pharmacistServerService.getPharmacistActivityHistory(actor),
    pharmacistServerService.syncAndListNotifications(actor, true),
  ]);

  return (
    <PharmacistShell
      pharmacistName={actor.name}
      pharmacistEmail={actor.email}
      unreadNotifications={notifData.unreadCount}
      breadcrumb="Profile"
      title="Pharmacist Account & Audit Activity"
      subtitle="Manage permitted operational contact details and inspect recent verified clinical decisions."
    >
      <PharmacistProfileView initialProfile={profile} recentActivity={recentActivity} />
    </PharmacistShell>
  );
}
