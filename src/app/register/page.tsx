import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/register-form";
import { getOptionalActor } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const actor = await getOptionalActor();

  if (actor) {
    redirect("/shop");
  }

  return <RegisterForm />;
}
