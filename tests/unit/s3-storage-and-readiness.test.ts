// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

const { mockS3Send, capturedClientConfigs, mockDbQueryRaw } = vi.hoisted(() => ({
  mockS3Send: vi.fn(),
  capturedClientConfigs: [] as Array<Record<string, unknown>>,
  mockDbQueryRaw: vi.fn(),
}));

vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/client-s3")>();

  class MockS3Client {
    readonly config: Record<string, unknown>;

    constructor(config: Record<string, unknown>) {
      this.config = config;
      capturedClientConfigs.push(config);
    }

    send(command: unknown, options?: unknown) {
      return mockS3Send(this.config, command, options);
    }
  }

  return {
    ...actual,
    S3Client: MockS3Client,
  };
});

vi.mock("@/lib/db", () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => mockDbQueryRaw(...args),
  },
}));

import { GET as readyGet } from "@/app/api/health/ready/route";
import { parseEnv, resetEnvCache } from "@/lib/env";
import {
  checkStorageBucketsReady,
  getPrescriptionStorage,
  resetPrescriptionStorageCache,
} from "@/lib/storage/s3-storage";
import {
  getProductAssetStorage,
  resetProductAssetBucketCacheForTest,
  shouldAutoCreateProductBucket,
} from "@/lib/storage/product-asset-storage";

describe("S3 private prescription storage (F-01) & IAM/MinIO readiness (F-02)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedClientConfigs.length = 0;
    resetEnvCache();
    resetPrescriptionStorageCache();
    resetProductAssetBucketCacheForTest();
    mockDbQueryRaw.mockResolvedValue([{ "?column?": 1 }]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
    resetPrescriptionStorageCache();
    resetProductAssetBucketCacheForTest();
  });

  it("uploads private prescriptions without sending ACL and preserves download, head, and delete behavior", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_MODE", "full-stack");
    vi.stubEnv("DATABASE_URL", "postgresql://mediserve:pass@rds:5432/mediserve");
    vi.stubEnv("AUTH_SECRET", "prod-auth-secret-minimum-32-characters");
    vi.stubEnv("DELIVERY_OTP_SECRET", "prod-otp-secret-minimum-32-characters!");
    vi.stubEnv("S3_REGION", "ap-south-1");
    vi.stubEnv("S3_BUCKET", "mediserve-prescriptions-prod");
    vi.stubEnv("PRODUCT_ASSETS_BUCKET", "mediserve-product-assets-prod");
    vi.stubEnv("S3_ENDPOINT", "");
    vi.stubEnv("S3_ACCESS_KEY_ID", "");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "");
    vi.stubEnv("S3_FORCE_PATH_STYLE", "");

    const payload = Buffer.from("%PDF-1.4\n%%EOF\n", "latin1");
    mockS3Send.mockImplementation(async (_cfg: unknown, cmd: unknown) => {
      if (cmd instanceof GetObjectCommand) {
        return {
          ContentType: "application/pdf",
          Body: {
            transformToByteArray: async () => new Uint8Array(payload),
          },
        };
      }
      if (cmd instanceof HeadObjectCommand) {
        return {
          ContentType: "application/pdf",
          ContentLength: payload.length,
          ETag: '"etag-123"',
        };
      }
      return {};
    });

    const storage = getPrescriptionStorage();
    const key = storage.generatePrescriptionKey("cust-1", "rx-1", "pdf");
    await storage.putPrivateObject({
      key,
      body: payload,
      contentType: "application/pdf",
      sha256: "abc123",
    });

    expect(mockS3Send).toHaveBeenCalledTimes(1);
    const putCommand = mockS3Send.mock.calls[0]?.[1];
    expect(putCommand).toBeInstanceOf(PutObjectCommand);
    const putInput = (putCommand as PutObjectCommand).input;
    expect("ACL" in putInput).toBe(false);
    expect(putInput.ACL).toBeUndefined();
    expect(putInput).toMatchObject({
      Bucket: "mediserve-prescriptions-prod",
      Key: key,
      ContentType: "application/pdf",
      Metadata: {
        sha256: "abc123",
        classification: "private-prescription",
      },
    });

    const head = await storage.headPrivateObject(key);
    expect(head).toEqual({
      bucket: "mediserve-prescriptions-prod",
      key,
      contentType: "application/pdf",
      contentLength: payload.length,
      etag: '"etag-123"',
    });

    const downloaded = await storage.getPrivateObjectBytes(key);
    expect(Buffer.from(downloaded.body).equals(payload)).toBe(true);
    expect(downloaded.contentType).toBe("application/pdf");

    await storage.deletePrivateObject(key);
    const deleteCommand = mockS3Send.mock.calls[3]?.[1];
    expect(deleteCommand).toBeInstanceOf(DeleteObjectCommand);
    expect((deleteCommand as DeleteObjectCommand).input).toEqual({
      Bucket: "mediserve-prescriptions-prod",
      Key: key,
    });
  });

  it("verifies S3 readiness using AWS SDK default IAM role credential chain when static keys and S3_ENDPOINT are omitted", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_MODE", "full-stack");
    vi.stubEnv("DATABASE_URL", "postgresql://mediserve:pass@rds:5432/mediserve");
    vi.stubEnv("AUTH_SECRET", "prod-auth-secret-minimum-32-characters");
    vi.stubEnv("DELIVERY_OTP_SECRET", "prod-otp-secret-minimum-32-characters!");
    vi.stubEnv("S3_REGION", "ap-south-1");
    vi.stubEnv("S3_BUCKET", "mediserve-prescriptions-prod");
    vi.stubEnv("PRODUCT_ASSETS_BUCKET", "mediserve-product-assets-prod");
    vi.stubEnv("S3_ENDPOINT", "");
    vi.stubEnv("S3_ACCESS_KEY_ID", "");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "");
    vi.stubEnv("S3_FORCE_PATH_STYLE", "");

    mockS3Send.mockResolvedValue({});

    const res = await readyGet();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      checks: { database: string; storage: string };
    };
    expect(body.status).toBe("ready");
    expect(body.checks).toEqual({ database: "ok", storage: "ok" });

    expect(capturedClientConfigs).toHaveLength(1);
    expect(capturedClientConfigs[0]).toEqual({
      region: "ap-south-1",
      forcePathStyle: false,
    });
    expect("credentials" in capturedClientConfigs[0]!).toBe(false);
    expect("endpoint" in capturedClientConfigs[0]!).toBe(false);

    const probedBuckets = mockS3Send.mock.calls.map((call) => {
      const cmd = call[1] as HeadBucketCommand;
      expect(cmd).toBeInstanceOf(HeadBucketCommand);
      return cmd.input.Bucket;
    });
    expect(probedBuckets).toEqual([
      "mediserve-prescriptions-prod",
      "mediserve-product-assets-prod",
    ]);
  });

  it("verifies S3 readiness with static credentials and respects virtual-hosted path style", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_MODE", "full-stack");
    vi.stubEnv("DATABASE_URL", "postgresql://mediserve:pass@rds:5432/mediserve");
    vi.stubEnv("AUTH_SECRET", "prod-auth-secret-minimum-32-characters");
    vi.stubEnv("S3_REGION", "ap-south-1");
    vi.stubEnv("S3_BUCKET", "mediserve-prescriptions-stage");
    vi.stubEnv("PRODUCT_ASSETS_BUCKET", "mediserve-product-assets-stage");
    vi.stubEnv("S3_ENDPOINT", "");
    vi.stubEnv("S3_ACCESS_KEY_ID", "AKIATESTSTATIC");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "secret-test-key");
    vi.stubEnv("S3_FORCE_PATH_STYLE", "false");

    mockS3Send.mockResolvedValue({});

    const res = await readyGet();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      checks: { database: string; storage: string };
    };
    expect(body).toMatchObject({
      status: "ready",
      checks: { database: "ok", storage: "ok" },
    });

    expect(capturedClientConfigs[0]).toEqual({
      region: "ap-south-1",
      forcePathStyle: false,
      credentials: {
        accessKeyId: "AKIATESTSTATIC",
        secretAccessKey: "secret-test-key",
      },
    });
  });

  it("preserves local MinIO readiness with custom endpoint and path-style access", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_MODE", "full-stack");
    vi.stubEnv("DATABASE_URL", "postgresql://mediserve:pass@127.0.0.1:5433/mediserve");
    vi.stubEnv("AUTH_SECRET", "local-auth-secret-minimum-32-chars");
    vi.stubEnv("S3_ENDPOINT", "http://127.0.0.1:9000");
    vi.stubEnv("S3_REGION", "ap-south-1");
    vi.stubEnv("S3_BUCKET", "mediserve-prescriptions-dev");
    vi.stubEnv("PRODUCT_ASSETS_BUCKET", "mediserve-product-assets-dev");
    vi.stubEnv("S3_ACCESS_KEY_ID", "minio-local-user");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "minio-local-pass");
    vi.stubEnv("S3_FORCE_PATH_STYLE", "");

    mockS3Send.mockResolvedValue({});

    const res = await readyGet();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      checks: { database: string; storage: string };
    };
    expect(body.checks).toEqual({ database: "ok", storage: "ok" });
    expect(capturedClientConfigs[0]).toEqual({
      region: "ap-south-1",
      endpoint: "http://127.0.0.1:9000",
      forcePathStyle: true,
      credentials: {
        accessKeyId: "minio-local-user",
        secretAccessKey: "minio-local-pass",
      },
    });
  });

  it("returns 503 not_ready without leaking credentials or endpoints when S3 connectivity fails", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_MODE", "full-stack");
    vi.stubEnv("DATABASE_URL", "postgresql://mediserve:pass@rds:5432/mediserve");
    vi.stubEnv("AUTH_SECRET", "prod-auth-secret-minimum-32-characters");
    vi.stubEnv("DELIVERY_OTP_SECRET", "prod-otp-secret-minimum-32-characters!");
    vi.stubEnv("S3_ENDPOINT", "");
    vi.stubEnv("S3_ACCESS_KEY_ID", "AKIA-MUST-NOT-LEAK");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "SECRET-MUST-NOT-LEAK");

    mockS3Send.mockRejectedValue(
      new Error("AccessDenied against s3://mediserve-prescriptions-prod with AKIA-MUST-NOT-LEAK")
    );

    const readyBool = await checkStorageBucketsReady(500);
    expect(readyBool).toBe(false);

    const res = await readyGet();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    const parsed = JSON.parse(text) as {
      status: string;
      checks: { database: string; storage: string };
    };
    expect(parsed.status).toBe("not_ready");
    expect(parsed.checks).toEqual({ database: "ok", storage: "error" });
    expect(text).not.toContain("AKIA-MUST-NOT-LEAK");
    expect(text).not.toContain("SECRET-MUST-NOT-LEAK");
    expect(text).not.toContain("AccessDenied");
  });

  it("returns 503 not_ready when storage is disabled in full-stack mode and preserves frontend-preview skips", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_MODE", "full-stack");
    vi.stubEnv("DATABASE_URL", "postgresql://mediserve:pass@rds:5432/mediserve");
    vi.stubEnv("AUTH_SECRET", "prod-auth-secret-minimum-32-characters");
    vi.stubEnv("S3_ENABLED", "false");
    vi.stubEnv("S3_BUCKET", "mediserve-prescriptions-secret-name");

    const disabledRes = await readyGet();
    expect(disabledRes.status).toBe(503);
    expect(disabledRes.headers.get("cache-control")).toBe("no-store");
    const disabledText = await disabledRes.text();
    const disabledBody = JSON.parse(disabledText) as {
      status: string;
      checks: { database: string; storage: string };
    };
    expect(disabledBody.status).toBe("not_ready");
    expect(disabledBody.checks).toEqual({ database: "ok", storage: "disabled" });
    expect(disabledText).not.toContain("mediserve-prescriptions-secret-name");
    expect(mockS3Send).not.toHaveBeenCalled();

    resetEnvCache();
    vi.stubEnv("NEXT_PUBLIC_APP_MODE", "frontend-preview");
    vi.stubEnv("S3_ENABLED", "true");

    const previewRes = await readyGet();
    expect(previewRes.status).toBe(200);
    const previewBody = (await previewRes.json()) as {
      status: string;
      checks: { database: string; storage: string };
    };
    expect(previewBody.status).toBe("ready");
    expect(previewBody.checks).toEqual({ database: "skipped", storage: "skipped" });
    expect(mockS3Send).not.toHaveBeenCalled();
  });

  it("rejects partial static S3 credentials cleanly in parseEnv", () => {
    expect(() =>
      parseEnv({
        NEXT_PUBLIC_APP_MODE: "full-stack",
        DATABASE_URL: "postgresql://mediserve:pass@rds:5432/mediserve",
        AUTH_SECRET: "prod-auth-secret-minimum-32-characters",
        S3_ACCESS_KEY_ID: "only-key-id-set",
      })
    ).toThrow(/S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY/i);
  });

  it("never permits automatic product bucket creation in production and restricts it strictly to local dev/test MinIO", async () => {
    // Production cases must ALWAYS return false regardless of endpoint or S3_AUTO_CREATE_BUCKETS flag
    for (const prodCase of [
      { S3_ENDPOINT: "http://minio:9000", S3_AUTO_CREATE_BUCKETS: "true" as const },
      { S3_ENDPOINT: "http://localhost:9000", S3_AUTO_CREATE_BUCKETS: "true" as const },
      { S3_ENDPOINT: "http://127.0.0.1:9000", S3_AUTO_CREATE_BUCKETS: "true" as const },
      { S3_ENDPOINT: "http://127.0.0.1:9000", S3_AUTO_CREATE_BUCKETS: "false" as const },
      {
        S3_ENDPOINT: "https://bucket.vpce-123.s3.ap-south-1.vpce.amazonaws.com",
        S3_AUTO_CREATE_BUCKETS: "true" as const,
      },
      { S3_ENDPOINT: undefined, S3_AUTO_CREATE_BUCKETS: "true" as const },
    ]) {
      expect(
        shouldAutoCreateProductBucket({
          NODE_ENV: "production",
          ...prodCase,
        })
      ).toBe(false);
    }

    expect(
      shouldAutoCreateProductBucket({
        NODE_ENV: "development",
        S3_ENDPOINT: "http://127.0.0.1:9000",
        S3_AUTO_CREATE_BUCKETS: undefined,
      })
    ).toBe(true);

    // Production with minio + S3_AUTO_CREATE_BUCKETS=true must still NEVER issue CreateBucketCommand
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_MODE", "full-stack");
    vi.stubEnv("DATABASE_URL", "postgresql://mediserve:pass@rds:5432/mediserve");
    vi.stubEnv("AUTH_SECRET", "prod-auth-secret-minimum-32-characters");
    vi.stubEnv("DELIVERY_OTP_SECRET", "prod-otp-secret-minimum-32-characters!");
    vi.stubEnv("S3_ENDPOINT", "http://minio:9000");
    vi.stubEnv("S3_AUTO_CREATE_BUCKETS", "true");
    vi.stubEnv("PRODUCT_ASSETS_BUCKET", "mediserve-product-assets-prod");
    resetEnvCache();

    mockS3Send.mockImplementation(async (_cfg: unknown, cmd: unknown) => {
      if (cmd instanceof HeadBucketCommand) {
        throw new Error("NotFound");
      }
      return {};
    });

    const prodStorage = getProductAssetStorage();
    await prodStorage.putProductImage({
      key: prodStorage.generateProductImageKey("calciwell", "webp"),
      body: Buffer.from("RIFF\x00\x00\x00\x00WEBP"),
      contentType: "image/webp",
      sha256: "abc",
    });

    expect(mockS3Send.mock.calls.some(([, cmd]) => cmd instanceof CreateBucketCommand)).toBe(false);

    // Local development MinIO preserves automatic CreateBucketCommand when missing
    mockS3Send.mockClear();
    resetEnvCache();
    resetProductAssetBucketCacheForTest();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("S3_ENDPOINT", "http://127.0.0.1:9000");
    vi.stubEnv("S3_AUTO_CREATE_BUCKETS", "");
    vi.stubEnv("S3_ACCESS_KEY_ID", "minio-dev-key");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "minio-dev-secret");

    const devStorage = getProductAssetStorage();
    await devStorage.putProductImage({
      key: devStorage.generateProductImageKey("calciwell", "webp"),
      body: Buffer.from("RIFF\x00\x00\x00\x00WEBP"),
      contentType: "image/webp",
      sha256: "abc",
    });

    expect(mockS3Send.mock.calls.some(([, cmd]) => cmd instanceof CreateBucketCommand)).toBe(true);
  });
});
