import bcrypt from "bcryptjs";
import {
  extractRequestMeta,
  handleRouteError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/api-response";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import { checkRateLimit } from "@/lib/rate-limit";
import { assertSameOriginRequest, getDefaultHomeForRole, requireAuth } from "@/lib/rbac";
import { changePasswordSchema } from "@/lib/validators/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireAuth();
    const rl = checkRateLimit(`profile:password:${actor.userId}`, 10, 15 * 60_000);
    if (!rl.allowed) {
      throw new DomainError("RATE_LIMITED", "Too many password update attempts.", 429);
    }

    const body = await parseJsonBody(req, changePasswordSchema);
    const meta = extractRequestMeta(req);

    const user = await prisma.user.findUnique({
      where: { id: actor.userId },
      select: {
        id: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        passwordHash: true,
      },
    });

    if (!user || !user.isActive) {
      throw new DomainError("UNAUTHORIZED", "Account is unavailable.", 401);
    }

    const matches = await bcrypt.compare(body.currentPassword, user.passwordHash);
    if (!matches) {
      await recordAuditLog({
        actorId: user.id,
        actorRole: user.role,
        action: "USER_PASSWORD_CHANGE_FAILED",
        entityType: "User",
        entityId: user.id,
        metadata: { reason: "invalid_current_password" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new DomainError("INVALID_CURRENT_PASSWORD", "Current password is incorrect.", 400);
    }

    const nextHash = await bcrypt.hash(body.newPassword, 12);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: nextHash,
          mustChangePassword: false,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          actorRole: user.role,
          action: "USER_PASSWORD_UPDATED",
          entityType: "User",
          entityId: user.id,
          metadata: {
            completedInitialRequirement: user.mustChangePassword,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });
    });

    return jsonNoStore({
      updated: true,
      defaultRedirect: getDefaultHomeForRole(user.role),
    });
  } catch (error) {
    return handleRouteError(error, "POST /api/profile/password");
  }
}
