import { UserRole } from "@prisma/client";
import { handleRouteError, jsonNoStore, readBoundedMultipartFormData } from "@/lib/api-response";
import { recordAuditLog } from "@/lib/audit";
import { DomainError } from "@/lib/domain/errors";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { assertSameOriginRequest, requireRole } from "@/lib/rbac";
import {
  getProductAssetStorage,
  MAX_PRODUCT_IMAGE_BYTES,
  validateProductImageBuffer,
} from "@/lib/storage/product-asset-storage";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    assertSameOriginRequest(req);
    const actor = await requireRole([UserRole.ADMIN]);
    const rl = checkRateLimit(`admin:product-asset:${actor.userId}`, 30, 15 * 60_000);
    if (!rl.allowed) {
      throw new DomainError(
        "RATE_LIMITED",
        "Too many product image uploads. Wait before retrying.",
        429
      );
    }

    const formData = await readBoundedMultipartFormData(
      req,
      MAX_PRODUCT_IMAGE_BYTES + 64 * 1024,
      "Product image must not exceed 3 MB."
    );
    const file = formData.get("file");
    const slugRaw = String(formData.get("medicineSlug") ?? "medicine");
    if (!(file instanceof File)) {
      throw new DomainError("MISSING_IMAGE_FILE", "Attach an image file under 'file'.", 400);
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const validated = validateProductImageBuffer(buf);
    const storage = getProductAssetStorage();
    const key = storage.generateProductImageKey(slugRaw, validated.ext);

    await storage.putProductImage({
      key,
      body: buf,
      contentType: validated.mimeType,
      sha256: validated.sha256,
    });

    const imageUrl = storage.buildPublicProxyUrl(key);

    await recordAuditLog({
      actorId: actor.userId,
      actorRole: actor.role,
      action: "PRODUCT_IMAGE_UPLOADED",
      entityType: "ProductAsset",
      entityId: key,
      metadata: {
        bucket: storage.bucket,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        sha256: validated.sha256,
      },
      ipAddress: getClientIp(req.headers),
      userAgent: req.headers.get("user-agent") ?? null,
    });

    return jsonNoStore(
      {
        imageUrl,
        storageKey: key,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
      },
      201
    );
  } catch (error) {
    return handleRouteError(error, "POST /api/admin/product-assets");
  }
}
