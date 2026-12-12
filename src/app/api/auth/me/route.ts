import { NextResponse } from "next/server";
import { getDefaultHomeForRole, handleAuthError, requireAuth } from "@/lib/rbac";

export async function GET() {
  try {
    const actor = await requireAuth();
    return NextResponse.json(
      {
        user: {
          id: actor.userId,
          name: actor.name,
          email: actor.email,
          role: actor.role,
          mustChangePassword: actor.mustChangePassword,
          defaultRedirect: actor.mustChangePassword
            ? "/change-password"
            : getDefaultHomeForRole(actor.role),
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    return handleAuthError(error);
  }
}
