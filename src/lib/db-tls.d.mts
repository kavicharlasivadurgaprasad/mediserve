export declare const DEFAULT_LOCAL_DB_URL: string;
export declare const DEFAULT_RDS_CA_PATH: string;

export interface ResolvedPgTlsConfig {
  connectionString: string;
  ssl?: {
    rejectUnauthorized: true;
    ca?: string;
  };
}

export function resolvePgTlsConfig(
  rawConnectionString?: string,
  envInput?: Record<string, string | undefined>
): ResolvedPgTlsConfig;

export function resolvePrismaDatasourceUrl(envInput?: Record<string, string | undefined>): string;
