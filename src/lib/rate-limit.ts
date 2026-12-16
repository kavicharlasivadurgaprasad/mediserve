import { isIP } from "node:net";
import { DomainError } from "@/lib/domain/errors";
import { parseTrustedProxyHops } from "@/lib/request-origin";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const MAX_RATE_LIMIT_BUCKETS = 10_000;
const requestTimestamps = new Map<string, number[]>();

function pruneStaleBuckets(now: number, maxAgeMs: number): void {
  const cutoff = now - maxAgeMs;
  for (const [key, timestamps] of requestTimestamps.entries()) {
    const active = timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      requestTimestamps.delete(key);
    } else if (active.length !== timestamps.length) {
      requestTimestamps.set(key, active);
    }
  }
  while (requestTimestamps.size >= MAX_RATE_LIMIT_BUCKETS) {
    const oldestKey = requestTimestamps.keys().next().value;
    if (!oldestKey) break;
    requestTimestamps.delete(oldestKey);
  }
}

export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;

  if (!requestTimestamps.has(key) && requestTimestamps.size >= MAX_RATE_LIMIT_BUCKETS) {
    pruneStaleBuckets(now, windowMs);
  }

  const existing = requestTimestamps.get(key) ?? [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= limit) {
    const oldest = active[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    requestTimestamps.set(key, active);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  active.push(now);
  requestTimestamps.set(key, active);

  return {
    allowed: true,
    remaining: Math.max(0, limit - active.length),
    retryAfterSeconds: 0,
  };
}

export function enforceRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  message = "Too many requests. Please wait before trying again."
): void {
  const result = checkRateLimit(key, limit, windowMs);
  if (!result.allowed) {
    throw new DomainError("RATE_LIMITED", message, 429, {
      retryAfterSeconds: result.retryAfterSeconds,
    });
  }
}

/**
 * Extracts a client IP address from reverse-proxy headers ONLY when `TRUST_PROXY=true`.
 * Walks `x-forwarded-for` from the right (`trustedProxyHops`) so client-prepended
 * values cannot spoof rate-limit buckets or audit logs.
 */
export function parseTrustedClientIp(
  headers: Headers,
  options?: { trustProxy?: boolean; trustedProxyHops?: number }
): string | null {
  const trustProxy = options?.trustProxy ?? process.env.TRUST_PROXY === "true";
  if (!trustProxy) {
    return null;
  }

  const hops =
    options?.trustedProxyHops !== undefined
      ? Number.isInteger(options.trustedProxyHops) &&
        options.trustedProxyHops >= 1 &&
        options.trustedProxyHops <= 5
        ? options.trustedProxyHops
        : null
      : parseTrustedProxyHops(process.env);
  if (hops === null) {
    return null;
  }

  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const validIps = forwardedFor
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0 && isIP(part) > 0);

    if (validIps.length > 0) {
      const targetIndex = Math.max(0, validIps.length - hops);
      return validIps[targetIndex] ?? null;
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp && isIP(realIp) > 0) {
    return realIp;
  }

  return null;
}

export function getClientIp(headers: Headers): string {
  return parseTrustedClientIp(headers) ?? "127.0.0.1";
}

export function resetRateLimitStore(): void {
  requestTimestamps.clear();
}
