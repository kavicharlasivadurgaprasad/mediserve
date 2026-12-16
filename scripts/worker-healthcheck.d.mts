import type { ResolvedPgTlsConfig } from "../src/lib/db-tls.mjs";

export interface WorkerHealthcheckClientConfig extends ResolvedPgTlsConfig {
  connectionTimeoutMillis: number;
}

export interface MinimalPgClient {
  connect(): Promise<void>;
  query(sql: string): Promise<unknown>;
  end(): Promise<void>;
}

export function buildWorkerHealthcheckClientConfig(
  rawConnectionString?: string,
  envInput?: Record<string, string | undefined>
): WorkerHealthcheckClientConfig;

export function runWorkerHealthcheck(
  envInput?: Record<string, string | undefined>,
  clientFactory?: (config: WorkerHealthcheckClientConfig) => MinimalPgClient
): Promise<void>;
