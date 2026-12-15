export interface TrivyOpsExceptionRule {
  vulnerabilityIds: string[];
  pkgName: string;
  pkgPath: string;
  installedVersion: string;
  severity: string;
  reviewAfter: string;
  rationale: string;
}

export interface TrivyVulnerabilityEntry {
  VulnerabilityID: string;
  PkgName: string;
  PkgPath?: string;
  InstalledVersion?: string;
  FixedVersion?: string;
  Severity: string;
  Title?: string;
}

export interface TrivyReportResult {
  Target: string;
  Class?: string;
  Type?: string;
  Vulnerabilities?: TrivyVulnerabilityEntry[] | null;
}

export interface TrivyReportPayload {
  SchemaVersion?: number;
  ArtifactName?: string;
  ArtifactType?: string;
  Metadata?: {
    ImageID?: string;
    OS?: {
      Family?: string;
      Name?: string;
    };
  };
  Results: TrivyReportResult[];
}

export interface TrivyEvaluatedFinding {
  target: string;
  vulnerabilityId: string;
  pkgName: string;
  pkgPath: string | null;
  installedVersion: string | null;
  fixedVersion: string | null;
  severity: string;
}

export interface TrivyOpsEvaluationResult {
  unapproved: TrivyEvaluatedFinding[];
  documentedExceptions: TrivyEvaluatedFinding[];
}

export declare const GLOBAL_NPM_TAR_CVES: readonly [string, ...string[]];
export declare const TRIVY_OPS_APPROVED_EXCEPTIONS: TrivyOpsExceptionRule[];

export declare class TrivyServiceError extends Error {
  constructor(message: string);
}

export declare function parseTrivyReport(
  rawJson: string,
  expectedImage?: string | null,
  options?: { expectedImageId?: string }
): TrivyReportPayload;

export declare function isApprovedTrivyOpsException(
  vuln: TrivyVulnerabilityEntry,
  now?: Date
): boolean;

export declare function evaluateTrivyOpsReport(
  report: TrivyReportPayload,
  options?: { now?: Date; ignoreUnfixed?: boolean }
): TrivyOpsEvaluationResult;

export declare function runTrivyOpsGate(options?: {
  reportPath?: string;
  expectedImage?: string | null;
  expectedImageId?: string;
  summaryOutPath?: string;
  now?: Date;
}): 0 | 1 | 2;
