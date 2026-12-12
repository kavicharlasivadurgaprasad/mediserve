import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { NextResponse } from "next/server";
import { handleRouteError, jsonError, readBoundedJson } from "@/lib/api-response";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { assertSameOriginRequest } from "@/lib/rbac";
import { registerRequestSchema } from "@/lib/validators/auth";

export async function POST(request: Request) {
  try {
    assertSameOriginRequest(request);
  } catch (error) {
    return handleRouteError(error, "POST /api/auth/register");
  }

  const ipAddress = getClientIp(request.headers);
  const rateLimit = checkRateLimit(`auth:register:${ipAddress}`, 10, 15 * 60 * 1000);

  if (!rateLimit.allowed) {
    return jsonError(
      "RATE_LIMITED",
      "Too many registration attempts. Please try again later.",
      429,
      { retryAfterSeconds: rateLimit.retryAfterSeconds },
      { "Retry-After": String(rateLimit.retryAfterSeconds) }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await readBoundedJson(request, 16 * 1024);
  } catch (error) {
    return handleRouteError(error, "POST /api/auth/register");
  }

  const parsed = registerRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      "Please check your registration details and try again.",
      400,
      parsed.error.flatten().fieldErrors
    );
  }

  const { name, email, password } = parsed.data;
  const clientProvidedRoleAttempt =
    typeof rawBody === "object" && rawBody !== null && "role" in rawBody;

  try {
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      return jsonError(
        "EMAIL_ALREADY_EXISTS",
        "An account with this email address already exists.",
        409
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const userAgent = request.headers.get("user-agent") ?? null;

    const createdUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name,
          email,
          passwordHash,
          // Mandatory security invariant: self-registration always assigns CUSTOMER role
          role: UserRole.CUSTOMER,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
        },
      });

      await tx.cart.create({
        data: {
          userId: user.id,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          actorRole: UserRole.CUSTOMER,
          action: "USER_REGISTERED",
          entityType: "User",
          entityId: user.id,
          metadata: {
            email: user.email,
            assignedRole: UserRole.CUSTOMER,
            ignoredClientRoleField: clientProvidedRoleAttempt,
          },
          ipAddress,
          userAgent,
        },
      });

      return user;
    });

    return NextResponse.json(
      {
        user: createdUser,
      },
      {
        status: 201,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    logger.error("Customer registration failed", {
      reason: err instanceof Error ? err.message : "unknown_error",
    });
    return jsonError("REGISTRATION_FAILED", "Unable to complete registration right now.", 500);
  }
}
