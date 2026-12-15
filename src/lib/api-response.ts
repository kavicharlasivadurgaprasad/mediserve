import { NextResponse } from "next/server";
import type { z } from "zod";
import { DomainError } from "@/lib/domain/errors";
import { logger } from "@/lib/logger";
import { parseTrustedClientIp } from "@/lib/rate-limit";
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

/**
 * Streams and bounds raw multipart request bodies before `FormData` parsing so
 * chunked uploads or oversized non-file form fields cannot trigger unbounded memory buffering.
 */
export async function readBoundedMultipartFormData(
  req: Request,
  maxTotalBytes: number,
  tooLargeMessage: string
): Promise<FormData> {
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const trimmed = contentLengthHeader.trim();
    if (!/^\d+$/.test(trimmed)) {
      throw new DomainError("INVALID_CONTENT_LENGTH", "Invalid Content-Length header.", 400);
    }
    const declaredLength = Number(trimmed);
    if (!Number.isFinite(declaredLength) || declaredLength > maxTotalBytes) {
      throw new DomainError("FILE_TOO_LARGE", tooLargeMessage, 413);
    }
  }

  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    throw new DomainError("INVALID_MULTIPART", "Expected multipart form data upload.", 400);
  }

  let boundedBody: Uint8Array;
  if (req.body) {
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxTotalBytes) {
          await reader
            .cancel("Multipart body exceeds maximum allowed size.")
            .catch(() => undefined);
          throw new DomainError("FILE_TOO_LARGE", tooLargeMessage, 413);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    boundedBody = new Uint8Array(Buffer.concat(chunks, totalBytes));
  } else {
    let ab: ArrayBuffer;
    try {
      ab = await req.arrayBuffer();
    } catch {
      throw new DomainError("INVALID_MULTIPART", "Expected multipart form data upload.", 400);
    }
    if (ab.byteLength > maxTotalBytes) {
      throw new DomainError("FILE_TOO_LARGE", tooLargeMessage, 413);
    }
    boundedBody = new Uint8Array(ab);
  }

  try {
    return await new Response(boundedBody.buffer as ArrayBuffer, {
      headers: { "content-type": contentType },
    }).formData();
  } catch {
    throw new DomainError("INVALID_MULTIPART", "Expected multipart form data upload.", 400);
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
  const ipAddress = parseTrustedClientIp(req.headers);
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
