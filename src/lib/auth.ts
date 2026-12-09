import bcrypt from "bcryptjs";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { recordAuditLog } from "@/lib/audit";
import { authConfig, parseUserRole } from "@/lib/auth.config";
import { prisma } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validators/auth";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "Email and Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const parsed = loginSchema.safeParse({
          email: credentials?.email,
          password: credentials?.password,
        });

        if (!parsed.success) {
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
            metadata: { email },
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

        if (!user || !user.isActive) {
          await recordAuditLog({
            action: "LOGIN_FAILED",
            entityType: "User",
            entityId: email,
            metadata: { reason: user ? "inactive_account" : "invalid_credentials" },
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
            metadata: { reason: "invalid_credentials" },
            ipAddress,
            userAgent,
          });
          return null;
        }

        await recordAuditLog({
          actorId: user.id,
          actorRole: user.role,
          action: "LOGIN_SUCCESS",
          entityType: "User",
          entityId: user.id,
          metadata: { email: user.email, role: user.role },
          ipAddress,
          userAgent,
        });

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        };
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
