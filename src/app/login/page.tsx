import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { resolveLoginWorkspace } from "@/lib/auth-portal";
import { getDefaultHomeForRole, getOptionalActor } from "@/lib/rbac";

export const dynamic = "force-dynamic";

function resolveSafeCallbackUrl(raw?: string): { url: string; hasExplicitCallback: boolean } {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return { url: "/shop", hasExplicitCallback: false };
  }
  return { url: raw, hasExplicitCallback: true };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; portal?: string; workspace?: string }>;
}) {
  const resolved = await searchParams;
  const { url: safeCallbackUrl, hasExplicitCallback } = resolveSafeCallbackUrl(
    resolved.callbackUrl
  );
  const actor = await getOptionalActor();

  if (actor) {
    if (actor.mustChangePassword) {
      redirect("/change-password");
    }
    redirect(hasExplicitCallback ? safeCallbackUrl : getDefaultHomeForRole(actor.role));
  }

  if (resolved.portal?.trim().toLowerCase() === "employee" && !resolved.workspace) {
    redirect("/portal?view=employee");
  }

  const workspace = resolveLoginWorkspace({
    portal: resolved.portal,
    workspace: resolved.workspace,
    callbackUrl: hasExplicitCallback ? safeCallbackUrl : undefined,
  });

  return (
    <LoginForm
      callbackUrl={safeCallbackUrl}
      hasExplicitCallback={hasExplicitCallback}
      workspace={workspace}
    />
  );
}
