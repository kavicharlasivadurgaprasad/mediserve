import bcrypt from "bcryptjs";
import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { recordAuditLog } from "@/lib/audit";
import { authConfig, parseUserRole } from "@/lib/auth.config";
import { isRoleAllowedForWorkspace, normalizeWorkspaceParam } from "@/lib/auth-portal";
import { prisma } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validators/auth";

export class SuspendedAccountError extends CredentialsSignin {
  code = "ACCOUNT_SUSPENDED";
}

export class WorkspaceMismatchError extends CredentialsSignin {
  code = "WORKSPACE_MISMATCH";
}

export async function authenticateWithWorkspace(
  credentials: { email?: unknown; password?: unknown; workspace?: unknown } | undefined,
  request?: Request
) {
  const parsed = loginSchema.safeParse({
    email: credentials?.email,
    password: credentials?.password,
  });

  if (!parsed.success) {
    return null;
  }

  const rawWorkspace = credentials?.workspace;
  const hasRawWorkspace = typeof rawWorkspace === "string" && rawWorkspace.trim().length > 0;
  const selectedWorkspace = normalizeWorkspaceParam(rawWorkspace);
  if (hasRawWorkspace && !selectedWorkspace) {
    return null;
  }

  const { email, password } = parsed.data;
  const ipAddress = request ? getClientIp(request.headers) : "127.0.0.1";
  const userAgent = request?.headers.get("user-agent") ?? null;

  const rateLimit = checkRateLimit(`auth:login:${ipAddress}:${email}`, 10, 15 * 60 * 1000);
  if (!rateLimit.allowed) {
    await recordAuditLog({
      action: "LOGIN_RATE_LIMITED",
      entityType: "User",
      entityId: email,
      metadata: { email, workspace: selectedWorkspace ?? "unified" },
      ipAddress,
      userAgent,
    });
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      role: true,
      isActive: true,
    },
  });

  if (!user) {
    await recordAuditLog({
      action: "LOGIN_FAILED",
      entityType: "User",
      entityId: email,
      metadata: { reason: "invalid_credentials", workspace: selectedWorkspace ?? "unified" },
      ipAddress,
      userAgent,
    });
    return null;
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    await recordAuditLog({
      actorId: user.id,
      actorRole: user.role,
      action: "LOGIN_FAILED",
      entityType: "User",
      entityId: user.id,
      metadata: { reason: "invalid_credentials", workspace: selectedWorkspace ?? "unified" },
      ipAddress,
      userAgent,
    });
    return null;
  }

  if (!user.isActive) {
    await recordAuditLog({
      actorId: user.id,
      actorRole: user.role,
      action: "LOGIN_FAILED",
      entityType: "User",
      entityId: user.id,
      metadata: { reason: "inactive_account", workspace: selectedWorkspace ?? "unified" },
      ipAddress,
      userAgent,
    });
    throw new SuspendedAccountError();
  }

  if (selectedWorkspace && !isRoleAllowedForWorkspace(user.role, selectedWorkspace)) {
    await recordAuditLog({
      actorId: user.id,
      actorRole: user.role,
      action: "LOGIN_WORKSPACE_DENIED",
      entityType: "User",
      entityId: user.id,
      metadata: {
        email: user.email,
        actualRole: user.role,
        selectedWorkspace,
      },
      ipAddress,
      userAgent,
    });
    throw new WorkspaceMismatchError();
  }

  await recordAuditLog({
    actorId: user.id,
    actorRole: user.role,
    action: "LOGIN_SUCCESS",
    entityType: "User",
    entityId: user.id,
    metadata: {
      email: user.email,
      role: user.role,
      workspace: selectedWorkspace ?? "unified",
    },
    ipAddress,
    userAgent,
  });

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "Email and Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        workspace: { label: "Workspace", type: "text" },
      },
      async authorize(credentials, request) {
        return authenticateWithWorkspace(credentials, request);
      },
    }),
  ],
  events: {
    async signOut(message) {
      if ("token" in message && message.token && typeof message.token.id === "string") {
        await recordAuditLog({
          actorId: message.token.id,
          actorRole: parseUserRole(message.token.role),
          action: "USER_LOGOUT",
          entityType: "User",
          entityId: message.token.id,
          metadata: {},
        });
      }
    },
  },
});
