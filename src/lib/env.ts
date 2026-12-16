import { z } from "zod";
import {
  parseStrictCommaList,
  parseTrustedProxyHops,
  validateAndNormalizeHost,
  validateExplicitProxyAllowedHosts,
  validateUpstreamHostList,
} from "@/lib/request-origin";

export const DEFAULT_PRESCRIPTION_MAX_BYTES = 5 * 1024 * 1024; // 5 MB policy cap per AGENTS.md

const serverEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    NEXT_PUBLIC_APP_NAME: z.string().min(1).default("MediServe"),
    NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
    NEXT_PUBLIC_APP_MODE: z.enum(["frontend-preview", "full-stack"]).default("frontend-preview"),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
    DATABASE_URL: z.string().min(1).optional(),
    DATABASE_SSL_MODE: z.enum(["disable", "verify-full"]).optional(),
    DATABASE_SSL_CA_PATH: z.string().min(1).optional(),
    AUTH_SECRET: z.string().min(16).optional(),
    DELIVERY_OTP_SECRET: z.string().min(16).optional(),
    AUTH_URL: z.string().url().optional(),
    AUTH_TRUST_HOST: z.enum(["true", "false"]).optional(),
    ALLOWED_HOSTS: z.string().optional(),
    TRUSTED_PROXY_UPSTREAM_HOSTS: z.string().optional(),
    TRUST_PROXY: z.enum(["true", "false"]).default("false"),
    TRUSTED_PROXY_HOPS: z.string().optional(),
    S3_ENDPOINT: z.string().url().optional(),
    S3_REGION: z.string().min(1).default("ap-south-1"),
    S3_ENABLED: z.enum(["true", "false"]).default("true"),
    S3_AUTO_CREATE_BUCKETS: z.enum(["true", "false"]).optional(),
    S3_BUCKET: z.string().min(1).default("mediserve-prescriptions-dev"),
    PRODUCT_ASSETS_BUCKET: z.string().min(1).default("mediserve-product-assets-dev"),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("false"),
    PRESCRIPTION_MAX_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .max(25 * 1024 * 1024)
      .default(DEFAULT_PRESCRIPTION_MAX_BYTES),
    PG_POOL_MAX: z.coerce.number().int().min(2).max(50).default(10),
    CHECKOUT_RESERVATION_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
    FEFO_MIN_SHELF_LIFE_DAYS: z.coerce.number().int().min(0).max(90).default(7),
  })
  .superRefine((val, ctx) => {
    if (val.NEXT_PUBLIC_APP_MODE === "full-stack") {
      if (!val.DATABASE_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["DATABASE_URL"],
          message: "DATABASE_URL is required when NEXT_PUBLIC_APP_MODE=full-stack",
        });
      }
      if (!val.AUTH_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["AUTH_SECRET"],
          message:
            "AUTH_SECRET (minimum 16 characters) is required when NEXT_PUBLIC_APP_MODE=full-stack",
        });
      } else if (val.NODE_ENV === "production" && val.AUTH_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["AUTH_SECRET"],
          message: "AUTH_SECRET must be at least 32 characters in production full-stack mode",
        });
      }

      if (val.NODE_ENV === "production") {
        if (!val.DELIVERY_OTP_SECRET) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["DELIVERY_OTP_SECRET"],
            message:
              "DELIVERY_OTP_SECRET (minimum 32 characters) is required in production full-stack mode",
          });
        } else if (val.DELIVERY_OTP_SECRET.length < 32) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["DELIVERY_OTP_SECRET"],
            message:
              "DELIVERY_OTP_SECRET must be at least 32 characters in production full-stack mode",
          });
        } else if (
          val.AUTH_SECRET &&
          (val.DELIVERY_OTP_SECRET === val.AUTH_SECRET ||
            val.DELIVERY_OTP_SECRET.trim() === val.AUTH_SECRET.trim())
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["DELIVERY_OTP_SECRET"],
            message: "DELIVERY_OTP_SECRET must not reuse AUTH_SECRET in production full-stack mode",
          });
        }
      }
    }

    if (Boolean(val.S3_ACCESS_KEY_ID) !== Boolean(val.S3_SECRET_ACCESS_KEY)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [val.S3_ACCESS_KEY_ID ? "S3_SECRET_ACCESS_KEY" : "S3_ACCESS_KEY_ID"],
        message:
          "S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must either both be set (static credentials) or both be omitted (AWS IAM default credential chain)",
      });
    }

    if (val.ALLOWED_HOSTS !== undefined) {
      const parts = parseStrictCommaList(val.ALLOWED_HOSTS);
      if (!parts || parts.some((part) => validateAndNormalizeHost(part) === null)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["ALLOWED_HOSTS"],
          message:
            "ALLOWED_HOSTS must be a comma-separated list of valid non-empty hostnames/ports.",
        });
      }
    }

    if (val.TRUSTED_PROXY_UPSTREAM_HOSTS !== undefined) {
      const upstreamCheck = validateUpstreamHostList(val.TRUSTED_PROXY_UPSTREAM_HOSTS);
      if (!upstreamCheck.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["TRUSTED_PROXY_UPSTREAM_HOSTS"],
          message:
            upstreamCheck.reason ??
            "TRUSTED_PROXY_UPSTREAM_HOSTS must contain only valid non-loopback hostnames/ports.",
        });
      }
    }

    if (
      val.TRUSTED_PROXY_HOPS !== undefined &&
      !(val.TRUST_PROXY === "false" && val.TRUSTED_PROXY_HOPS === "")
    ) {
      if (parseTrustedProxyHops({ TRUSTED_PROXY_HOPS: val.TRUSTED_PROXY_HOPS }) === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["TRUSTED_PROXY_HOPS"],
          message: "TRUSTED_PROXY_HOPS must be an integer between 1 and 5.",
        });
      }
    }

    if (val.TRUST_PROXY === "true") {
      if (parseTrustedProxyHops({ TRUSTED_PROXY_HOPS: val.TRUSTED_PROXY_HOPS }) === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["TRUSTED_PROXY_HOPS"],
          message: "TRUSTED_PROXY_HOPS (integer 1-5) is explicitly required when TRUST_PROXY=true.",
        });
      }

      if (val.NODE_ENV === "production") {
        const allowlistCheck = validateExplicitProxyAllowedHosts(val.ALLOWED_HOSTS);
        if (!allowlistCheck.valid) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["ALLOWED_HOSTS"],
            message:
              allowlistCheck.reason ??
              "TRUST_PROXY=true in production requires an explicit non-loopback ALLOWED_HOSTS list.",
          });
        }
      }
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseEnv(input: Record<string, string | undefined>): ServerEnv {
  const parsed = serverEnvSchema.safeParse({
    NODE_ENV: input.NODE_ENV,
    NEXT_PUBLIC_APP_NAME: input.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_APP_URL: input.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_APP_MODE: input.NEXT_PUBLIC_APP_MODE,
    LOG_LEVEL: input.LOG_LEVEL,
    DATABASE_URL: input.DATABASE_URL || undefined,
    DATABASE_SSL_MODE: input.DATABASE_SSL_MODE || undefined,
    DATABASE_SSL_CA_PATH: input.DATABASE_SSL_CA_PATH || undefined,
    AUTH_SECRET: input.AUTH_SECRET || undefined,
    DELIVERY_OTP_SECRET: input.DELIVERY_OTP_SECRET || undefined,
    AUTH_URL: input.AUTH_URL || undefined,
    AUTH_TRUST_HOST: input.AUTH_TRUST_HOST || undefined,
    ALLOWED_HOSTS: input.ALLOWED_HOSTS !== undefined ? input.ALLOWED_HOSTS : undefined,
    TRUSTED_PROXY_UPSTREAM_HOSTS:
      input.TRUSTED_PROXY_UPSTREAM_HOSTS !== undefined
        ? input.TRUSTED_PROXY_UPSTREAM_HOSTS
        : undefined,
    TRUST_PROXY: input.TRUST_PROXY || undefined,
    TRUSTED_PROXY_HOPS:
      input.TRUSTED_PROXY_HOPS !== undefined ? input.TRUSTED_PROXY_HOPS : undefined,
    S3_ENDPOINT: input.S3_ENDPOINT || undefined,
    S3_REGION: input.S3_REGION || undefined,
    S3_ENABLED: input.S3_ENABLED || undefined,
    S3_AUTO_CREATE_BUCKETS: input.S3_AUTO_CREATE_BUCKETS || undefined,
    S3_BUCKET: input.S3_BUCKET || undefined,
    PRODUCT_ASSETS_BUCKET: input.PRODUCT_ASSETS_BUCKET || undefined,
    S3_ACCESS_KEY_ID: input.S3_ACCESS_KEY_ID || undefined,
    S3_SECRET_ACCESS_KEY: input.S3_SECRET_ACCESS_KEY || undefined,
    S3_FORCE_PATH_STYLE: input.S3_FORCE_PATH_STYLE || (input.S3_ENDPOINT ? "true" : "false"),
    PRESCRIPTION_MAX_BYTES: input.PRESCRIPTION_MAX_BYTES || undefined,
    PG_POOL_MAX: input.PG_POOL_MAX || undefined,
    CHECKOUT_RESERVATION_MINUTES: input.CHECKOUT_RESERVATION_MINUTES || undefined,
    FEFO_MIN_SHELF_LIFE_DAYS: input.FEFO_MIN_SHELF_LIFE_DAYS || undefined,
  });

  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  return parsed.data;
}

let cachedEnv: ServerEnv | null = null;

export function getEnv(): ServerEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function getPrescriptionMaxBytes(env: ServerEnv = getEnv()): number {
  return Math.min(env.PRESCRIPTION_MAX_BYTES, DEFAULT_PRESCRIPTION_MAX_BYTES);
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
