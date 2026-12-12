import { NextResponse } from "next/server";
import type { z } from "zod";
import { DomainError } from "@/lib/domain/errors";
import { logger } from "@/lib/logger";
import { AuthorizationError } from "@/lib/rbac";

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export function jsonError(
  code: string,
  message: string,
  status: number,
  details?: unknown,
  extraHeaders?: Record<string, string>
): NextResponse<ApiErrorPayload> {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...extraHeaders,
      },
    }
  );
}

export function jsonNoStore<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

const DEFAULT_MAX_JSON_BYTES = 64 * 1024; // 64 KB

export async function readBoundedJson(
  req: Request,
  maxBytes: number = DEFAULT_MAX_JSON_BYTES
): Promise<unknown> {
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new DomainError(
        "PAYLOAD_TOO_LARGE",
        `Request payload exceeds the ${Math.round(maxBytes / 1024)} KB limit.`,
        413
      );
    }
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    throw new DomainError("INVALID_JSON", "Malformed JSON request payload.", 400);
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new DomainError(
      "PAYLOAD_TOO_LARGE",
      `Request payload exceeds the ${Math.round(maxBytes / 1024)} KB limit.`,
      413
    );
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new DomainError("INVALID_JSON", "Malformed JSON request payload.", 400);
  }
}

export async function parseJsonBody<TSchema extends z.ZodTypeAny>(
  req: Request,
  schema: TSchema,
  maxBytes: number = DEFAULT_MAX_JSON_BYTES
): Promise<z.infer<TSchema>> {
  const raw = await readBoundedJson(req, maxBytes);

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new DomainError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid request input.",
      400,
      parsed.error.flatten().fieldErrors
    );
  }

  return parsed.data;
}

export function extractRequestMeta(req: Request): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  const forwarded = req.headers.get("x-forwarded-for");
  const ipAddress = forwarded ? (forwarded.split(",")[0]?.trim() ?? null) : null;
  const userAgent = req.headers.get("user-agent")?.slice(0, 240) ?? null;
  return { ipAddress, userAgent };
}

export function handleRouteError(error: unknown, context: string) {
  if (error instanceof AuthorizationError) {
    return jsonError(error.code, error.message, error.status);
  }
  if (error instanceof DomainError) {
    return jsonError(error.code, error.message, error.status, error.details);
  }

  logger.error(`Route error in ${context}`, {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  return jsonError("INTERNAL_ERROR", "An unexpected error occurred.", 500);
}
