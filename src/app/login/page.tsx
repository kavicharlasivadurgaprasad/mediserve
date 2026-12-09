import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { getOptionalActor } from "@/lib/rbac";

export const dynamic = "force-dynamic";

function resolveSafeCallbackUrl(raw?: string): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/shop";
  }
  return raw;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const resolved = await searchParams;
  const safeCallbackUrl = resolveSafeCallbackUrl(resolved.callbackUrl);
  const actor = await getOptionalActor();

  if (actor) {
    redirect(safeCallbackUrl);
  }

  return <LoginForm callbackUrl={safeCallbackUrl} />;
}
