import type { UserRole } from "@prisma/client";
import type { NextAuthConfig } from "next-auth";

const appUrl = process.env.AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
export const useSecureCookies = appUrl.startsWith("https://");

export function resolveAuthTrustHost(
  envInput: Record<string, string | undefined> = process.env
): boolean {
  if (envInput.AUTH_TRUST_HOST === "true") return true;
  if (envInput.AUTH_TRUST_HOST === "false") return false;
  return envInput.NODE_ENV !== "production";
}

export function parseUserRole(value: unknown): UserRole | null {
  if (
    value === "CUSTOMER" ||
    value === "PHARMACIST" ||
    value === "ADMIN" ||
    value === "DELIVERY_PARTNER"
  ) {
    return value;
  }
  return null;
}

export const authConfig: NextAuthConfig = {
  secret: process.env.AUTH_SECRET,
  trustHost: resolveAuthTrustHost(),
  useSecureCookies,
  cookies: {
    sessionToken: {
      name: useSecureCookies ? "__Secure-authjs.session-token" : "authjs.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: useSecureCookies,
      },
    },
  },
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 24 * 7,
    updateAge: 60 * 60,
  },
  pages: {
    signIn: "/login",
  },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.name = user.name;
        token.email = user.email;
      }
      return token;
    },
    session({ session, token }) {
      const role = parseUserRole(token.role);
      if (session.user && typeof token.id === "string" && role) {
        session.user.id = token.id;
        session.user.role = role;
        if (typeof token.name === "string") session.user.name = token.name;
        if (typeof token.email === "string") session.user.email = token.email;
      }
      return session;
    },
  },
};
