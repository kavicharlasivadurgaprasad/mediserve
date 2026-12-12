import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { MedicinesAdminView } from "@/components/admin/medicines-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminMedicinesPage() {
  const actor = await requirePageAuth("/admin/medicines", [UserRole.ADMIN]);
  const [medicines, categories, notifs] = await Promise.all([
    adminServerService.listAdminMedicines(actor),
    adminServerService.listCategories(actor),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Medicines"
      title="Medicine Catalogue Management"
      subtitle="Create or edit medicine SKUs, upload validated product packaging assets to MinIO, update integer-paise pricing, and manage Rx classification safely."
    >
      <MedicinesAdminView initialMedicines={medicines} categories={categories} />
    </AdminShell>
  );
}
