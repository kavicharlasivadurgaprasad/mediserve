import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/lib/auth.config";

const { auth } = NextAuth(authConfig);

const PROTECTED_PATHS = [
  "/shop",
  "/cart",
  "/wishlist",
  "/prescriptions",
  "/orders",
  "/profile",
  "/checkout",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  const isAuthenticated = Boolean(req.auth?.user?.id);

  if (isProtectedPath(pathname) && !isAuthenticated) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
    const requestOrigin = host ? `${proto}://${host}` : req.nextUrl.origin;

    const loginUrl = new URL("/login", requestOrigin);
    loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/shop/:path*",
    "/cart/:path*",
    "/wishlist/:path*",
    "/prescriptions/:path*",
    "/orders/:path*",
    "/profile/:path*",
    "/checkout/:path*",
  ],
};
