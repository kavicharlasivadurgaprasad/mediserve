import { requirePageAuth } from "@/lib/rbac";
import { WORKSPACE_CONFIG } from "@/lib/auth-portal";
import { ChangePasswordForm } from "@/components/auth/change-password-form";

export const dynamic = "force-dynamic";

export default async function ChangePasswordPage() {
  const actor = await requirePageAuth("/change-password");

  const workspaceBadge =
    actor.role === "ADMIN"
      ? WORKSPACE_CONFIG.admin.badge
      : actor.role === "PHARMACIST"
        ? WORKSPACE_CONFIG.pharmacist.badge
        : actor.role === "DELIVERY_PARTNER"
          ? WORKSPACE_CONFIG.delivery.badge
          : WORKSPACE_CONFIG.patient.badge;

  return (
    <ChangePasswordForm
      userName={actor.name}
      userEmail={actor.email}
      workspaceBadge={workspaceBadge}
      forced={Boolean(actor.mustChangePassword)}
    />
  );
}
