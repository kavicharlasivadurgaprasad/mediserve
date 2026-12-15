import type { spawnSync, SpawnSyncReturns } from "node:child_process";

export interface ApprovedAuditException {
  packageName: string;
  allowedChainRoot: string;
  advisoryUrl: string;
  advisorySource: number;
  expectedRange: string;
  allowedViaStrings?: string[];
  allowedEffects: string[];
  severity: string;
  reviewAfter: string;
  rationale: string;
}

export declare const EFFECT_EXCEPTION: ApprovedAuditException;
export declare const APPROVED_EXCEPTIONS: ApprovedAuditException[];

export declare class AuditServiceError extends Error {
  constructor(message: string);
}

export interface AuditAdvisoryVia {
  source?: number;
  name?: string;
  dependency?: string;
  title?: string;
  url?: string;
  severity?: string;
  range?: string;
}

export interface AuditVulnerabilityEntry {
  name?: string;
  severity?: string;
  isDirect?: boolean;
  range?: string;
  via?: Array<string | AuditAdvisoryVia>;
  effects?: string[];
}

export interface AuditReportPayload {
  metadata: {
    vulnerabilities: Record<string, number>;
  };
  vulnerabilities: Record<string, AuditVulnerabilityEntry>;
  error?: { summary?: string };
  message?: string;
}

export interface AuditEvaluationResult {
  label: string;
  counts: Record<string, number>;
  unapproved: Array<{ package: string; severity: string; range?: string }>;
  documentedExceptions: Array<{ package: string; severity: string; range?: string }>;
}

export type AuditSpawnRunner = (
  command: string,
  args: string[],
  options: Parameters<typeof spawnSync>[2]
) => Partial<SpawnSyncReturns<string>>;

export declare function parseAuditOutput(
  args: string[],
  res: Partial<SpawnSyncReturns<string>>
): AuditReportPayload;

export declare function runAuditJson(
  omitDev: boolean,
  runner?: AuditSpawnRunner,
  timeoutMs?: number
): AuditReportPayload;

export declare function isApprovedException(
  vulnName: string,
  vuln: AuditVulnerabilityEntry,
  vulnsMap?: Record<string, AuditVulnerabilityEntry>,
  now?: Date
): boolean;

export declare function evaluateReport(
  label: string,
  report: AuditReportPayload,
  now?: Date
): AuditEvaluationResult;

export declare function runAuditGate(options?: {
  runner?: AuditSpawnRunner;
  timeoutMs?: number;
  reportOutDir?: string;
  now?: Date;
}): 0 | 1 | 2;
