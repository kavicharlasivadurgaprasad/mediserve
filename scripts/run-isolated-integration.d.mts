import type { SpawnSyncOptions, SpawnSyncReturns } from "node:child_process";

export declare function runIsolatedIntegration(options?: {
  env?: Record<string, string | undefined>;
  spawn?: (
    command: string,
    args: readonly string[],
    options?: SpawnSyncOptions
  ) => Partial<SpawnSyncReturns<string>>;
}): number;
