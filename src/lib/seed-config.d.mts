export declare const APPROVED_DEMO_SEED_HOSTS: readonly string[];
export declare const APPROVED_DEMO_SEED_DATABASES: readonly string[];
export declare const APPROVED_INTEGRATION_SOURCE_DATABASES: readonly string[];
export declare const APPROVED_INTEGRATION_TARGET_DATABASES: readonly string[];

export interface ValidatedPostgresTarget {
  url: string;
  username: string;
  host: string;
  port: string;
  database: string;
  parsedUrl: URL;
}

export interface IntegrationDatabaseTarget {
  source: "INTEGRATION_DATABASE_URL" | "CI_DATABASE_URL" | "LOCAL_DATABASE_URL";
  targetUrl: string;
  username: string;
  host: string;
  port: string;
  database: string;
}

export declare function validateStrictLocalPostgresUrl(
  rawUrl: string | undefined,
  options: {
    envName: string;
    allowedHosts?: Set<string>;
    allowedDatabases: Set<string>;
  }
): ValidatedPostgresTarget;

export declare function resolveIntegrationDatabaseTarget(
  envInput?: Record<string, string | undefined>
): IntegrationDatabaseTarget;

export declare function isPrismaDbSeedCommand(argv?: string[]): boolean;
export declare function assertDemoSeedAllowed(envInput?: Record<string, string | undefined>): void;
export declare function resolveDemoSeedDatabaseUrl(
  envInput?: Record<string, string | undefined>
): string;
export declare function resolveDemoAdminPassword(
  envInput?: Record<string, string | undefined>
): string;
