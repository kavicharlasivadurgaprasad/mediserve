import crypto from "node:crypto";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { DomainError } from "@/lib/domain/errors";
import { getEnv, type ServerEnv } from "@/lib/env";

export const MAX_PRODUCT_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB

export const ALLOWED_PRODUCT_IMAGE_TYPES = new Set(["image/webp", "image/png", "image/jpeg"]);

function detectImageMime(buffer: Buffer): "image/webp" | "image/png" | "image/jpeg" | null {
  if (buffer.length < 12) return null;

  // Reject HTML / SVG markup explicitly even if renamed
  const headText = buffer.subarray(0, 256).toString("utf8").trimStart().toLowerCase();
  if (
    headText.startsWith("<svg") ||
    headText.startsWith("<?xml") ||
    headText.startsWith("<!doctype") ||
    headText.startsWith("<html")
  ) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export function validateProductImageBuffer(buffer: Buffer): {
  mimeType: "image/webp" | "image/png" | "image/jpeg";
  ext: "webp" | "png" | "jpg";
  sizeBytes: number;
  sha256: string;
} {
  if (buffer.length === 0) {
    throw new DomainError("EMPTY_IMAGE_FILE", "Uploaded product image is empty.", 400);
  }
  if (buffer.length > MAX_PRODUCT_IMAGE_BYTES) {
    throw new DomainError("IMAGE_TOO_LARGE", "Product image must not exceed 3 MB.", 413);
  }
  const detected = detectImageMime(buffer);
  if (!detected) {
    throw new DomainError(
      "INVALID_IMAGE_FORMAT",
      "Only valid WebP, PNG, or JPEG product images are allowed (SVG/HTML strictly blocked).",
      400
    );
  }
  const ext = detected === "image/webp" ? "webp" : detected === "image/png" ? "png" : "jpg";
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  return { mimeType: detected, ext, sizeBytes: buffer.length, sha256 };
}

export function isValidProductAssetKey(key: string): boolean {
  return /^products\/[a-z0-9-]+\/[a-f0-9-]+\.(webp|png|jpg)$/.test(key);
}

function createProductS3Client(): S3Client {
  const env = getEnv();
  const hasStaticKeys = Boolean(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY);
  return new S3Client({
    region: env.S3_REGION,
    ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
    forcePathStyle: env.S3_FORCE_PATH_STYLE === "true",
    ...(hasStaticKeys
      ? {
          credentials: {
            accessKeyId: env.S3_ACCESS_KEY_ID!,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
          },
        }
      : {}),
  });
}

const LOCAL_MINIO_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "minio"]);
const readyBuckets = new Set<string>();

export function isLocalMinioEndpoint(endpoint: string | undefined): boolean {
  if (!endpoint) return false;
  try {
    const parsed = new URL(endpoint);
    const hostname = parsed.hostname.replace(/^\[(.+)\]$/, "$1").toLowerCase();
    return LOCAL_MINIO_HOSTS.has(hostname);
  } catch {
    return false;
  }
}

/**
 * Restricts automatic bucket creation strictly to local MinIO dev/test environments.
 * Production deployments must never auto-create buckets regardless of endpoint or flags.
 */
export function shouldAutoCreateProductBucket(
  env: Pick<ServerEnv, "NODE_ENV" | "S3_ENDPOINT" | "S3_AUTO_CREATE_BUCKETS">
): boolean {
  if (env.NODE_ENV === "production") return false;
  if (env.S3_AUTO_CREATE_BUCKETS === "false") return false;
  return isLocalMinioEndpoint(env.S3_ENDPOINT);
}

export function resetProductAssetBucketCacheForTest(): void {
  readyBuckets.clear();
}

async function ensureProductBucket(
  client: S3Client,
  bucket: string,
  cacheKey: string,
  allowAutoCreate: boolean
) {
  if (readyBuckets.has(cacheKey)) return;
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    readyBuckets.add(cacheKey);
  } catch {
    if (!allowAutoCreate) return;
    try {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
      readyBuckets.add(cacheKey);
    } catch {
      // Ignore if bucket creation restricted on managed endpoint; PutObject will still attempt against provisioned bucket
    }
  }
}

/**
 * Isolated product image storage abstraction.
 * Strictly uses PRODUCT_ASSETS_BUCKET (never private prescription S3_BUCKET).
 */
export function getProductAssetStorage() {
  const env = getEnv();
  if (env.S3_ENABLED === "false") {
    throw new DomainError(
      "STORAGE_DISABLED",
      "Product asset object storage is disabled in the current environment.",
      503
    );
  }
  const bucket = env.PRODUCT_ASSETS_BUCKET;
  const allowAutoCreate = shouldAutoCreateProductBucket(env);
  const bucketCacheKey = `${env.S3_ENDPOINT ?? "aws"}::${bucket}`;
  const client = createProductS3Client();

  return {
    bucket,

    generateProductImageKey(medicineSlug: string, ext: "webp" | "png" | "jpg"): string {
      const safeSlug =
        medicineSlug
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "-")
          .replace(/-+/g, "-")
          .slice(0, 50) || "medicine";
      return `products/${safeSlug}/${crypto.randomUUID()}.${ext}`;
    },

    buildPublicProxyUrl(key: string): string {
      return `/api/product-assets/${key}`;
    },

    async putProductImage(params: {
      key: string;
      body: Buffer;
      contentType: string;
      sha256: string;
    }): Promise<void> {
      if (!isValidProductAssetKey(params.key)) {
        throw new DomainError("INVALID_ASSET_KEY", "Invalid product image storage key.", 400);
      }
      await ensureProductBucket(client, bucket, bucketCacheKey, allowAutoCreate);
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: params.key,
          Body: params.body,
          ContentType: params.contentType,
          Metadata: {
            sha256: params.sha256,
            classification: "catalog-product-asset",
          },
        })
      );
    },

    async getProductImageBytes(key: string): Promise<{ body: Uint8Array; contentType?: string }> {
      if (!isValidProductAssetKey(key)) {
        throw new DomainError("NOT_FOUND", "Product image not found.", 404);
      }
      const res = await client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );
      if (!res.Body) {
        throw new DomainError("NOT_FOUND", "Product image payload is empty.", 404);
      }
      return {
        body: await res.Body.transformToByteArray(),
        contentType: res.ContentType,
      };
    },

    async deleteProductImage(key: string): Promise<void> {
      if (!isValidProductAssetKey(key)) return;
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );
    },
  };
}
