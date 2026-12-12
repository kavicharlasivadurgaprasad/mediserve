import { handleRouteError } from "@/lib/api-response";
import { DomainError } from "@/lib/domain/errors";
import {
  getProductAssetStorage,
  isValidProductAssetKey,
} from "@/lib/storage/product-asset-storage";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ key: string[] }> }) {
  try {
    const { key } = await context.params;
    const joinedKey = key.join("/");
    if (!isValidProductAssetKey(joinedKey)) {
      throw new DomainError("NOT_FOUND", "Product image asset not found.", 404);
    }
    const storage = getProductAssetStorage();
    const obj = await storage.getProductImageBytes(joinedKey);
    return new Response(Buffer.from(obj.body), {
      status: 200,
      headers: {
        "Content-Type": obj.contentType ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    return handleRouteError(error, "GET /api/product-assets/[...key]");
  }
}
