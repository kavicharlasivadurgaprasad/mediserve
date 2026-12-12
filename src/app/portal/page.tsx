import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalGateway } from "@/components/auth/portal-gateway";
import { getDefaultHomeForRole, getOptionalActor } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Access Portals | MediServe — Healthcare at Your Doorstep",
  description:
    "Choose the Patient Portal for medicine delivery and prescriptions or select your authorized Employee Workspace.",
};

export default async function PortalPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const actor = await getOptionalActor();
  if (actor) {
    redirect(actor.mustChangePassword ? "/change-password" : getDefaultHomeForRole(actor.role));
  }

  const resolved = await searchParams;
  const initialView = resolved.view === "employee" ? "employee" : "portals";

  return <PortalGateway key={initialView} initialView={initialView} />;
}
