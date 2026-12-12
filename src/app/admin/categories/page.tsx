import { UserRole } from "@prisma/client";
import { AdminShell } from "@/components/admin/admin-shell";
import { CategoriesAdminView } from "@/components/admin/categories-view";
import { requirePageAuth } from "@/lib/rbac";
import { adminServerService } from "@/services/admin.server";

export const dynamic = "force-dynamic";

export default async function AdminCategoriesPage() {
  const actor = await requirePageAuth("/admin/categories", [UserRole.ADMIN]);
  const [categories, notifs] = await Promise.all([
    adminServerService.listCategories(actor),
    adminServerService.syncAndListAdminNotifications(actor, true),
  ]);

  return (
    <AdminShell
      adminName={actor.name}
      adminEmail={actor.email}
      unreadNotifications={notifs.unreadCount}
      breadcrumb="Categories"
      title="Category Architecture Management"
      subtitle="Organize customer storefront category order, descriptions, and active visibility without breaking linked medicine records."
    >
      <CategoriesAdminView initialCategories={categories} />
    </AdminShell>
  );
}
