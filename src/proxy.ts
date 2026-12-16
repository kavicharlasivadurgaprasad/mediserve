import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { authConfig, useSecureCookies } from "@/lib/auth.config";
import { buildSanitizedForwardHeaders, validateRequestHost } from "@/lib/request-origin";

const SESSION_COOKIE_NAME = useSecureCookies
  ? "__Secure-authjs.session-token"
  : "authjs.session-token";

const PROTECTED_PATHS = [
  "/shop",
  "/cart",
  "/wishlist",
  "/prescriptions",
  "/pharmacist",
  "/admin",
  "/delivery",
  "/orders",
  "/profile",
  "/checkout",
  "/change-password",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function isAuthApiPath(pathname: string): boolean {
  return pathname === "/api/auth" || pathname.startsWith("/api/auth/");
}

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const authApiRequest = isAuthApiPath(pathname);
  const protectedPageRequest = isProtectedPath(pathname);

  if (!authApiRequest && !protectedPageRequest) {
    return NextResponse.next();
  }

  const hostValidation = validateRequestHost(req.headers, req.nextUrl.protocol, req.nextUrl.host);
  if (!hostValidation.allowed) {
    return NextResponse.json(
      { error: { code: "INVALID_HOST", message: "Untrusted Host header." } },
      { status: 400 }
    );
  }

  const forwardedHeaders = buildSanitizedForwardHeaders(req.headers, hostValidation);

  // Enforce host allowlist on all Auth.js & auth API routes without HTML login redirects.
  if (authApiRequest) {
    return NextResponse.next({
      request: {
        headers: forwardedHeaders,
      },
    });
  }

  const token = await getToken({
    req,
    secret: authConfig.secret,
    cookieName: SESSION_COOKIE_NAME,
    salt: SESSION_COOKIE_NAME,
    secureCookie: useSecureCookies,
  });

  if (!token?.id) {
    const loginUrl = new URL("/login", hostValidation.origin);
    loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next({
    request: {
      headers: forwardedHeaders,
    },
  });
}

export default proxy;

export const config = {
  matcher: [
    "/api/auth/:path*",
    "/shop/:path*",
    "/cart/:path*",
    "/wishlist/:path*",
    "/prescriptions/:path*",
    "/pharmacist/:path*",
    "/admin/:path*",
    "/delivery/:path*",
    "/orders/:path*",
    "/profile/:path*",
    "/checkout/:path*",
    "/change-password/:path*",
  ],
};
