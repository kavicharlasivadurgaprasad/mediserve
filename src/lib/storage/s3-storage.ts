import crypto from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { DomainError } from "@/lib/domain/errors";
import { getEnv } from "@/lib/env";

export interface StoredObjectMetadata {
  bucket: string;
  key: string;
  contentType?: string;
  contentLength?: number;
  etag?: string;
}

export interface StorageProvider {
  readonly bucket: string;
  generatePrescriptionKey(customerId: string, prescriptionId: string, ext: string): string;
  putPrivateObject(params: {
    key: string;
    body: Buffer;
    contentType: string;
    sha256: string;
  }): Promise<void>;
  getPrivateObjectBytes(key: string): Promise<{ body: Uint8Array; contentType?: string }>;
  headPrivateObject(key: string): Promise<StoredObjectMetadata | null>;
  deletePrivateObject(key: string): Promise<void>;
}

let cachedStorageProvider: StorageProvider | null = null;

function createS3Client(): S3Client {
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

export function getPrescriptionStorage(): StorageProvider {
  if (cachedStorageProvider) {
    return cachedStorageProvider;
  }

  const env = getEnv();
  if (env.S3_ENABLED === "false") {
    throw new DomainError(
      "STORAGE_DISABLED",
      "Private prescription storage is disabled in the current environment.",
      503
    );
  }
  const bucket = env.S3_BUCKET;
  const client = createS3Client();

  cachedStorageProvider = {
    bucket,

    generatePrescriptionKey(customerId: string, prescriptionId: string, ext: string): string {
      const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "bin";
      return `prescriptions/${customerId}/${prescriptionId}/${crypto.randomUUID()}.${safeExt}`;
    },

    async putPrivateObject({ key, body, contentType, sha256 }) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          Metadata: {
            sha256,
            classification: "private-prescription",
          },
        })
      );
    },

    async getPrivateObjectBytes(key: string) {
      const result = await client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );
      if (!result.Body) {
        throw new Error("Empty object body returned from private storage.");
      }
      const bytes = await result.Body.transformToByteArray();
      return {
        body: bytes,
        contentType: result.ContentType,
      };
    },

    async headPrivateObject(key: string) {
      try {
        const res = await client.send(
          new HeadObjectCommand({
            Bucket: bucket,
            Key: key,
          })
        );
        return {
          bucket,
          key,
          contentType: res.ContentType,
          contentLength: res.ContentLength,
          etag: res.ETag,
        };
      } catch {
        return null;
      }
    },

    async deletePrivateObject(key: string) {
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );
    },
  };

  return cachedStorageProvider;
}

export function resetPrescriptionStorageCache(): void {
  cachedStorageProvider = null;
}

/**
 * Lightweight bounded readiness probe for private prescription and product-asset buckets.
 * Never returns credentials, internal endpoint URLs, or raw AWS SDK stack errors.
 */
export async function checkStorageBucketsReady(timeoutMs: number = 2500): Promise<boolean> {
  const env = getEnv();
  const client = createS3Client();
  const buckets = Array.from(new Set([env.S3_BUCKET, env.PRODUCT_ASSETS_BUCKET]));

  try {
    await Promise.all(
      buckets.map((bucketName) =>
        client.send(new HeadBucketCommand({ Bucket: bucketName }), {
          abortSignal: AbortSignal.timeout(timeoutMs),
        })
      )
    );
    return true;
  } catch {
    return false;
  }
}
