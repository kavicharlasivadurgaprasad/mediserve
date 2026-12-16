interface CacheEntry {
  value: unknown;
  expiresAt: number;
  tags: string[];
}

interface InFlightSyncEntry {
  promise: Promise<void>;
  epoch: number;
  generation: number;
}

const MAX_CACHE_ENTRIES = 250;
const responseCache = new Map<string, CacheEntry>();
const syncLastRun = new Map<string, number>();
const syncInFlight = new Map<string, InFlightSyncEntry>();
const syncGeneration = new Map<string, number>();
let syncEpoch = 0;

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
  const prev = syncLastRun.get(key);
  if (prev !== undefined && now - prev < minIntervalMs) {
    return false;
  }
  syncLastRun.set(key, now);
  return true;
}

export function getDeliveryAlertsSyncKey(partnerId: string): string {
  return `sync:delivery-alerts:${partnerId}`;
}

export function clearSyncTask(key: string): void {
  syncLastRun.delete(key);
  syncInFlight.delete(key);
  syncGeneration.set(key, (syncGeneration.get(key) ?? 0) + 1);
}

/**
 * Coalesces concurrent sync calls onto one shared in-flight promise per generation
 * and debounces completed runs for `minIntervalMs`, ensuring parallel readers wait
 * until DB writes finish while preventing stale pre-invalidation or pre-reset tasks
 * from blocking fresh runs or restoring stale debounce state.
 */
export async function runDebouncedSingleFlight(
  key: string,
  minIntervalMs: number,
  task: () => Promise<void>
): Promise<void> {
  const currentGen = syncGeneration.get(key) ?? 0;
  const existing = syncInFlight.get(key);
  if (existing && existing.epoch === syncEpoch && existing.generation === currentGen) {
    await existing.promise;
    return;
  }

  const prev = syncLastRun.get(key);
  if (prev !== undefined && Date.now() - prev < minIntervalMs) {
    return;
  }

  const epochAtStart = syncEpoch;
  const genAtStart = currentGen;
  let settled = false;
  const entry: InFlightSyncEntry = {
    promise: Promise.resolve(),
    epoch: epochAtStart,
    generation: genAtStart,
  };

  const execute = async (): Promise<void> => {
    try {
      await task();
      if (syncEpoch === epochAtStart && (syncGeneration.get(key) ?? 0) === genAtStart) {
        syncLastRun.set(key, Date.now());
      }
    } finally {
      settled = true;
      if (syncInFlight.get(key) === entry) {
        syncInFlight.delete(key);
      }
    }
  };

  entry.promise = execute();
  if (!settled) {
    syncInFlight.set(key, entry);
  }
  await entry.promise;
}

export function resetAllCaches(): void {
  syncEpoch += 1;
  responseCache.clear();
  syncLastRun.clear();
  syncInFlight.clear();
  syncGeneration.clear();
}
