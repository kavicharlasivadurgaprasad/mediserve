import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { authConfig, useSecureCookies } from "@/lib/auth.config";
import { resolveSafeRedirectTarget } from "@/lib/request-origin";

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

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (!isProtectedPath(pathname)) {
    return NextResponse.next();
  }

  const token = await getToken({
    req,
    secret: authConfig.secret,
    cookieName: SESSION_COOKIE_NAME,
    salt: SESSION_COOKIE_NAME,
    secureCookie: useSecureCookies,
  });

  const redirectTarget = resolveSafeRedirectTarget(req.headers, req.nextUrl.protocol);
  if (redirectTarget.untrustedHost) {
    return NextResponse.json(
      { error: { code: "INVALID_HOST", message: "Untrusted Host header." } },
      { status: 400 }
    );
  }

  if (!token?.id) {
    const loginUrl = new URL("/login", redirectTarget.origin);
    loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export default proxy;

export const config = {
  matcher: [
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
