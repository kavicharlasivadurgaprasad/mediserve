import { NextRequest, NextResponse } from "next/server";
import { handlers } from "@/lib/auth";
import { buildSanitizedForwardHeaders, validateRequestHost } from "@/lib/request-origin";

function prepareValidatedAuthRequest(
  req: NextRequest
): { errorResponse: NextResponse } | { request: NextRequest } {
  const hostValidation = validateRequestHost(req.headers, req.nextUrl.protocol, req.nextUrl.host);
  if (!hostValidation.allowed) {
    return {
      errorResponse: NextResponse.json(
        { error: { code: "INVALID_HOST", message: "Untrusted Host header." } },
        { status: 400 }
      ),
    };
  }

  const sanitizedHeaders = buildSanitizedForwardHeaders(req.headers, hostValidation);
  const needsHeaderRewrite =
    sanitizedHeaders.get("host") !== req.headers.get("host") ||
    sanitizedHeaders.get("x-forwarded-host") !== req.headers.get("x-forwarded-host") ||
    sanitizedHeaders.get("x-forwarded-proto") !== req.headers.get("x-forwarded-proto") ||
    sanitizedHeaders.get("x-forwarded-for") !== req.headers.get("x-forwarded-for") ||
    sanitizedHeaders.get("x-real-ip") !== req.headers.get("x-real-ip");

  if (!needsHeaderRewrite) {
    return { request: req };
  }

  return {
    request: new NextRequest(req.url, {
      method: req.method,
      headers: sanitizedHeaders,
      ...(req.body && req.method !== "GET" && req.method !== "HEAD"
        ? { body: req.body, duplex: "half" as const }
        : {}),
    }),
  };
}

export async function GET(req: NextRequest) {
  const check = prepareValidatedAuthRequest(req);
  if ("errorResponse" in check) {
    return check.errorResponse;
  }
  return handlers.GET(check.request);
}

export async function POST(req: NextRequest) {
  const check = prepareValidatedAuthRequest(req);
  if ("errorResponse" in check) {
    return check.errorResponse;
  }
  return handlers.POST(check.request);
}
