import { cache } from "react";
import { UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import { jsonError } from "@/lib/api-response";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { validateRequestHost } from "@/lib/request-origin";

export interface AuthenticatedActor {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  mustChangePassword?: boolean;
}

export class AuthorizationError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const getOptionalActor = cache(async (): Promise<AuthenticatedActor | null> => {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      mustChangePassword: true,
    },
  });

  if (!user || !user.isActive) {
    return null;
  }

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
  };
});

export async function requireAuth(): Promise<AuthenticatedActor> {
  const actor = await getOptionalActor();
  if (!actor) {
    throw new AuthorizationError("UNAUTHORIZED", "Authentication required.", 401);
  }
  return actor;
}

export async function requireRole(allowedRoles: UserRole[]): Promise<AuthenticatedActor> {
  const actor = await requireAuth();
  if (!allowedRoles.includes(actor.role)) {
    throw new AuthorizationError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
      403
    );
  }
  return actor;
}

export function assertOwnerOrRole(
  actor: AuthenticatedActor,
  ownerId: string,
  elevatedRoles: UserRole[] = [UserRole.ADMIN]
): void {
  if (actor.userId === ownerId) return;
  if (elevatedRoles.includes(actor.role)) return;
  throw new AuthorizationError("FORBIDDEN", "Access denied for this resource.", 403);
}

export function getDefaultHomeForRole(role: UserRole): string {
  if (role === UserRole.ADMIN) {
    return "/admin";
  }
  if (role === UserRole.PHARMACIST) {
    return "/pharmacist";
  }
  if (role === UserRole.DELIVERY_PARTNER) {
    return "/delivery";
  }
  return "/shop";
}

export async function requirePageAuth(
  callbackPath: string,
  allowedRoles?: UserRole[]
): Promise<AuthenticatedActor> {
  const actor = await getOptionalActor();
  if (!actor) {
    redirect(`/login?callbackUrl=${encodeURIComponent(callbackPath)}`);
  }
  if (actor.mustChangePassword && callbackPath !== "/change-password") {
    redirect("/change-password");
  }
  if (allowedRoles && !allowedRoles.includes(actor.role)) {
    redirect(getDefaultHomeForRole(actor.role));
  }
  return actor;
}

export function assertSameOriginRequest(req: Request): void {
  const origin = req.headers.get("origin");
  if (!origin) return;

  let reqUrl: URL | null = null;
  try {
    reqUrl = new URL(req.url);
  } catch {
    reqUrl = null;
  }

  const hostValidation = validateRequestHost(
    req.headers,
    reqUrl?.protocol ?? "http:",
    reqUrl?.host ?? null
  );
  if (!hostValidation.allowed || !hostValidation.host) {
    throw new AuthorizationError("CSRF_ORIGIN_MISMATCH", "Untrusted request host.", 403);
  }

  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.host.toLowerCase() !== hostValidation.host.toLowerCase()) {
      throw new AuthorizationError("CSRF_ORIGIN_MISMATCH", "Cross-origin request blocked.", 403);
    }
  } catch (error) {
    if (error instanceof AuthorizationError) throw error;
    throw new AuthorizationError("CSRF_ORIGIN_MISMATCH", "Invalid request origin.", 403);
  }
}

export function handleAuthError(error: unknown) {
  if (error instanceof AuthorizationError) {
    return jsonError(error.code, error.message, error.status);
  }
  return jsonError("INTERNAL_ERROR", "An unexpected error occurred.", 500);
}
