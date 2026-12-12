import { DomainError } from "@/lib/domain/errors";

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

export function getClientIp(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "127.0.0.1";
}

export function resetRateLimitStore(): void {
  requestTimestamps.clear();
}
