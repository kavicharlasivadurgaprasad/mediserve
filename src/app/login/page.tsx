import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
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
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const resolved = await searchParams;
  const { url: safeCallbackUrl, hasExplicitCallback } = resolveSafeCallbackUrl(
    resolved.callbackUrl
  );
  const actor = await getOptionalActor();

  if (actor) {
    redirect(hasExplicitCallback ? safeCallbackUrl : getDefaultHomeForRole(actor.role));
  }

  return <LoginForm callbackUrl={safeCallbackUrl} hasExplicitCallback={hasExplicitCallback} />;
}
