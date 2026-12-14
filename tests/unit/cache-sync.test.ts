import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSyncTask,
  resetAllCaches,
  runDebouncedSingleFlight,
  shouldRunSyncTask,
} from "@/lib/cache";

function createDeferred() {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("cache sync coordination (runDebouncedSingleFlight & shouldRunSyncTask)", () => {
  beforeEach(() => {
    resetAllCaches();
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
  });

  afterEach(() => {
    vi.useRealTimers();
    resetAllCaches();
  });

  it("coalesces concurrent callers in the same generation until the async task finishes", async () => {
    const d1 = createDeferred();
    let calls = 0;
    let completed = 0;

    const task = async () => {
      calls += 1;
      await d1.promise;
    };

    const p1 = runDebouncedSingleFlight("sync:test-concurrent", 20_000, task).then(() => {
      completed += 1;
    });
    const p2 = runDebouncedSingleFlight("sync:test-concurrent", 20_000, task).then(() => {
      completed += 1;
    });
    const p3 = runDebouncedSingleFlight("sync:test-concurrent", 20_000, task).then(() => {
      completed += 1;
    });

    expect(calls).toBe(1);
    expect(completed).toBe(0);

    d1.resolve();
    await Promise.all([p1, p2, p3]);

    expect(calls).toBe(1);
    expect(completed).toBe(3);

    // Different keys run independently
    let otherCalls = 0;
    await runDebouncedSingleFlight("sync:other-key", 20_000, async () => {
      otherCalls += 1;
    });
    expect(otherCalls).toBe(1);
  });

  it("debounces completed runs within minIntervalMs and runs again after expiry or clearSyncTask", async () => {
    let calls = 0;
    const task = async () => {
      calls += 1;
    };

    await runDebouncedSingleFlight("sync:debounce", 20_000, task);
    expect(calls).toBe(1);

    vi.advanceTimersByTime(19_999);
    await runDebouncedSingleFlight("sync:debounce", 20_000, task);
    expect(calls).toBe(1);

    vi.advanceTimersByTime(1);
    await runDebouncedSingleFlight("sync:debounce", 20_000, task);
    expect(calls).toBe(2);

    clearSyncTask("sync:debounce");
    await runDebouncedSingleFlight("sync:debounce", 20_000, task);
    expect(calls).toBe(3);
  });

  it("propagates errors to concurrent callers and allows immediate retry after failure", async () => {
    const failing = createDeferred();
    let attempt = 0;

    const p1 = runDebouncedSingleFlight("sync:retry", 20_000, async () => {
      attempt += 1;
      if (attempt === 1) {
        await failing.promise;
      }
    });
    const p2 = runDebouncedSingleFlight("sync:retry", 20_000, async () => {
      attempt += 1;
    });

    failing.reject(new Error("transient db failure"));
    await expect(p1).rejects.toThrow("transient db failure");
    await expect(p2).rejects.toThrow("transient db failure");
    expect(attempt).toBe(1);

    // Retry succeeds immediately without being debounced
    await runDebouncedSingleFlight("sync:retry", 20_000, async () => {
      attempt += 1;
    });
    expect(attempt).toBe(2);

    // Subsequent call after successful retry IS debounced
    await runDebouncedSingleFlight("sync:retry", 20_000, async () => {
      attempt += 1;
    });
    expect(attempt).toBe(2);

    // Synchronous throw before first await must not leave a stuck in-flight entry
    clearSyncTask("sync:sync-throw");
    let syncThrows = 0;
    await expect(
      runDebouncedSingleFlight("sync:sync-throw", 20_000, () => {
        syncThrows += 1;
        throw new Error("sync boom");
      })
    ).rejects.toThrow("sync boom");
    expect(syncThrows).toBe(1);

    await runDebouncedSingleFlight("sync:sync-throw", 20_000, async () => {
      syncThrows += 1;
    });
    expect(syncThrows).toBe(2);
  });

  it("does not skip fresh sync or corrupt new generation state when clearSyncTask runs mid-flight", async () => {
    const d1 = createDeferred();
    const d2 = createDeferred();
    let calls = 0;

    const runTask = () => {
      calls += 1;
      return calls === 1 ? d1.promise : d2.promise;
    };

    // Generation 0 starts and stays in flight
    const p1 = runDebouncedSingleFlight("sync:invalidate-inflight", 20_000, runTask);
    expect(calls).toBe(1);

    // Mutation invalidates the key while generation 0 is still running
    clearSyncTask("sync:invalidate-inflight");

    // Subsequent caller must start generation 1 rather than awaiting stale generation 0
    const p2 = runDebouncedSingleFlight("sync:invalidate-inflight", 20_000, runTask);
    const p2Concurrent = runDebouncedSingleFlight("sync:invalidate-inflight", 20_000, runTask);
    expect(calls).toBe(2);

    // Resolve stale generation 0 first while generation 1 is still running
    d1.resolve();
    await p1;

    // A caller arriving now must still coalesce onto generation 1 and not think syncInFlight was cleared or debounced
    const p2LateJoiner = runDebouncedSingleFlight("sync:invalidate-inflight", 20_000, runTask);
    expect(calls).toBe(2);

    d2.resolve();
    await Promise.all([p2, p2Concurrent, p2LateJoiner]);
    expect(calls).toBe(2);

    // Generation 1 populated syncLastRun cleanly, so subsequent calls debounce
    await runDebouncedSingleFlight("sync:invalidate-inflight", 20_000, runTask);
    expect(calls).toBe(2);
  });

  it("prevents old in-flight tasks from restoring stale state after resetAllCaches", async () => {
    // Case 1: old task finishes after resetAllCaches() before any new call
    const d1 = createDeferred();
    let calls = 0;
    const p1 = runDebouncedSingleFlight("sync:reset-inflight", 20_000, () => {
      calls += 1;
      return d1.promise;
    });
    expect(calls).toBe(1);

    resetAllCaches();
    d1.resolve();
    await p1;

    await runDebouncedSingleFlight("sync:reset-inflight", 20_000, async () => {
      calls += 1;
    });
    expect(calls).toBe(2);

    // Case 2: new epoch starts before old task finishes; old task cannot clear new in-flight or pollute syncLastRun
    resetAllCaches();
    calls = 0;
    const oldDeferred = createDeferred();
    const newDeferred = createDeferred();

    const pOld = runDebouncedSingleFlight("sync:reset-race", 20_000, () => {
      calls += 1;
      return calls === 1 ? oldDeferred.promise : newDeferred.promise;
    });
    expect(calls).toBe(1);

    resetAllCaches();

    const pNew = runDebouncedSingleFlight("sync:reset-race", 20_000, () => {
      calls += 1;
      return newDeferred.promise;
    });
    const pNewSibling = runDebouncedSingleFlight("sync:reset-race", 20_000, () => {
      calls += 1;
      return newDeferred.promise;
    });
    expect(calls).toBe(2);

    oldDeferred.resolve();
    await pOld;

    const pNewLateJoiner = runDebouncedSingleFlight("sync:reset-race", 20_000, () => {
      calls += 1;
      return newDeferred.promise;
    });
    expect(calls).toBe(2);

    newDeferred.resolve();
    await Promise.all([pNew, pNewSibling, pNewLateJoiner]);
    expect(calls).toBe(2);

    await runDebouncedSingleFlight("sync:reset-race", 20_000, async () => {
      calls += 1;
    });
    expect(calls).toBe(2);
  });

  it("preserves shouldRunSyncTask semantics including at epoch timestamp 0", () => {
    vi.setSystemTime(0);

    expect(shouldRunSyncTask("sync:legacy", 20_000)).toBe(true);
    expect(shouldRunSyncTask("sync:legacy", 20_000)).toBe(false);

    vi.advanceTimersByTime(20_000);
    expect(shouldRunSyncTask("sync:legacy", 20_000)).toBe(true);
    expect(shouldRunSyncTask("sync:legacy", 20_000)).toBe(false);

    clearSyncTask("sync:legacy");
    expect(shouldRunSyncTask("sync:legacy", 20_000)).toBe(true);

    resetAllCaches();
    expect(shouldRunSyncTask("sync:legacy", 20_000)).toBe(true);
  });
});
