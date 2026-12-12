interface CacheEntry {
  value: unknown;
  expiresAt: number;
  tags: string[];
}

const MAX_CACHE_ENTRIES = 250;
const responseCache = new Map<string, CacheEntry>();
const syncLastRun = new Map<string, number>();

/**
 * Single-instance tag-invalidatable TTL cache.
 * STRICT POLICY: Never cache private user sessions, customer carts/addresses,
 * prescriptions, OTPs, checkout pricing, inventory locks, orders, or payments.
 */
export async function getOrSetCached<T>(
  key: string,
  ttlMs: number,
  tags: string[],
  loader: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const hit = responseCache.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.value as T;
  }

  const value = await loader();
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    value,
    expiresAt: now + ttlMs,
    tags,
  });
  return value;
}

export function invalidateCacheTags(tags: string[]): void {
  if (tags.length === 0) return;
  const tagSet = new Set(tags);
  for (const [key, entry] of responseCache.entries()) {
    if (entry.tags.some((t) => tagSet.has(t))) {
      responseCache.delete(key);
    }
  }
}

export function shouldRunSyncTask(key: string, minIntervalMs: number): boolean {
  const now = Date.now();
  const prev = syncLastRun.get(key) ?? 0;
  if (now - prev < minIntervalMs) {
    return false;
  }
  syncLastRun.set(key, now);
  return true;
}

export function clearSyncTask(key: string): void {
  syncLastRun.delete(key);
}

export function resetAllCaches(): void {
  responseCache.clear();
  syncLastRun.clear();
}
