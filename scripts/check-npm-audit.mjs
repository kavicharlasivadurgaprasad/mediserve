import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Strict, auditable dependency vulnerability gate for CI and local verification.
 * Never suppresses advisories silently; fails on any CRITICAL CVE or any
 * unapproved HIGH CVE outside the exact, time-bounded Prisma CLI-only chain
 * (`effect` -> `@prisma/config` -> `prisma`), and fails closed (exit 2) on
 * npm registry/network/timeout/malformed-payload errors.
 */
export const EFFECT_EXCEPTION = {
  packageName: "effect",
  allowedChainRoot: "prisma",
  advisoryUrl: "https://github.com/advisories/GHSA-7589-6fvf-x4pw",
  advisorySource: 1248071,
  expectedRange: "<=3.22.0",
  allowedEffects: ["@prisma/config"],
  severity: "high",
  reviewAfter: "2027-03-31",
  rationale:
    "Transitive CLI-only dependency of prisma -> @prisma/config; unreachable in Next.js runtime container (runner removes npm/prisma CLI) and resolving via npm audit fix --force would downgrade prisma@7.10.1 to breaking 6.12.0.",
};

export const APPROVED_EXCEPTIONS = [
  EFFECT_EXCEPTION,
  {
    packageName: "@prisma/config",
    allowedChainRoot: "prisma",
    advisoryUrl: "https://github.com/advisories/GHSA-7589-6fvf-x4pw",
    advisorySource: 1248071,
    expectedRange: ">=6.13.0-dev.1",
    allowedViaStrings: ["effect"],
    allowedEffects: ["prisma"],
    severity: "high",
    reviewAfter: "2027-03-31",
    rationale: "Intermediate Prisma CLI config loader inheriting effect GHSA-7589-6fvf-x4pw.",
  },
  {
    packageName: "prisma",
    allowedChainRoot: "prisma",
    advisoryUrl: "https://github.com/advisories/GHSA-7589-6fvf-x4pw",
    advisorySource: 1248071,
    expectedRange: ">=6.13.0-dev.1",
    allowedViaStrings: ["@prisma/config"],
    allowedEffects: [],
    severity: "high",
    reviewAfter: "2027-03-31",
    rationale: "Dev/ops CLI package inheriting @prisma/config -> effect GHSA-7589-6fvf-x4pw.",
  },
];

const REQUIRED_SEVERITY_KEYS = ["info", "low", "moderate", "high", "critical", "total"];
const VALID_SEVERITIES = new Set(["info", "low", "moderate", "high", "critical"]);

export class AuditServiceError extends Error {
  constructor(message) {
    super(message);
    this.name = "AuditServiceError";
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validateMetadataCounts(args, counts) {
  for (const key of REQUIRED_SEVERITY_KEYS) {
    const count = counts[key];
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
      throw new AuditServiceError(
        `npm ${args.join(" ")} metadata.vulnerabilities.${key} must be a non-negative integer`
      );
    }
  }
  const sum = counts.info + counts.low + counts.moderate + counts.high + counts.critical;
  if (sum !== counts.total) {
    throw new AuditServiceError(
      `npm ${args.join(" ")} metadata.vulnerabilities.total (${counts.total}) does not match severity sum (${sum})`
    );
  }
}

function validateVulnerabilityEntries(args, vulns, counts) {
  let actualHigh = 0;
  let actualCritical = 0;

  for (const [pkgName, info] of Object.entries(vulns)) {
    if (!pkgName || !isPlainObject(info)) {
      throw new AuditServiceError(
        `npm ${args.join(" ")} malformed vulnerability entry for "${pkgName}"`
      );
    }
    const severity = typeof info.severity === "string" ? info.severity.toLowerCase() : "";
    if (!VALID_SEVERITIES.has(severity)) {
      throw new AuditServiceError(
        `npm ${args.join(" ")} invalid severity "${String(info.severity)}" for "${pkgName}"`
      );
    }
    if (info.isDirect !== undefined && typeof info.isDirect !== "boolean") {
      throw new AuditServiceError(`npm ${args.join(" ")} invalid isDirect flag for "${pkgName}"`);
    }
    if (info.range !== undefined && typeof info.range !== "string") {
      throw new AuditServiceError(`npm ${args.join(" ")} invalid range for "${pkgName}"`);
    }
    if (info.via !== undefined) {
      if (!Array.isArray(info.via)) {
        throw new AuditServiceError(`npm ${args.join(" ")} invalid via array for "${pkgName}"`);
      }
      for (const item of info.via) {
        const validString = typeof item === "string" && item.trim().length > 0;
        const validObj = isPlainObject(item);
        if (!validString && !validObj) {
          throw new AuditServiceError(
            `npm ${args.join(" ")} malformed via element for "${pkgName}"`
          );
        }
      }
    }
    if (info.effects !== undefined) {
      if (
        !Array.isArray(info.effects) ||
        info.effects.some((item) => typeof item !== "string" || item.trim().length === 0)
      ) {
        throw new AuditServiceError(`npm ${args.join(" ")} invalid effects array for "${pkgName}"`);
      }
    }

    if (severity === "high") actualHigh += 1;
    if (severity === "critical") actualCritical += 1;
  }

  const mapCount = Object.keys(vulns).length;
  if (counts.total > 0 && mapCount === 0) {
    throw new AuditServiceError(
      `npm ${args.join(" ")} reported total=${counts.total} vulnerabilities with empty vulnerabilities map`
    );
  }
  if ((counts.high > 0 && actualHigh === 0) || (counts.critical > 0 && actualCritical === 0)) {
    throw new AuditServiceError(
      `npm ${args.join(" ")} metadata severity counts do not correspond to vulnerabilities map`
    );
  }
}

export function parseAuditOutput(args, res) {
  if (res.error) {
    const code = res.error.code ? ` (${res.error.code})` : "";
    throw new AuditServiceError(
      `npm ${args.join(" ")} execution failed${code}: ${res.error.message}`
    );
  }
  if (res.signal) {
    throw new AuditServiceError(
      `npm ${args.join(" ")} terminated by signal ${res.signal} before completing`
    );
  }

  const stdout = typeof res.stdout === "string" ? res.stdout.trim() : "";
  if (!stdout) {
    throw new AuditServiceError(
      `npm ${args.join(" ")} returned empty output (status ${String(res.status)}): ${res.stderr ?? ""}`
    );
  }

  let report;
  try {
    report = JSON.parse(stdout);
  } catch (err) {
    throw new AuditServiceError(
      `npm ${args.join(" ")} produced invalid JSON: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!isPlainObject(report)) {
    throw new AuditServiceError(`npm ${args.join(" ")} returned non-object audit payload`);
  }

  if (report.error) {
    const detail =
      typeof report.message === "string"
        ? report.message
        : isPlainObject(report.error) &&
            typeof report.error.summary === "string" &&
            report.error.summary
          ? report.error.summary
          : "registry or audit endpoint error";
    throw new AuditServiceError(`npm ${args.join(" ")} service failure: ${detail}`);
  }

  if (
    !isPlainObject(report.metadata) ||
    !isPlainObject(report.metadata.vulnerabilities) ||
    !isPlainObject(report.vulnerabilities)
  ) {
    throw new AuditServiceError(
      `npm ${args.join(" ")} missing valid metadata.vulnerabilities or vulnerabilities map (status ${String(res.status)})`
    );
  }

  validateMetadataCounts(args, report.metadata.vulnerabilities);
  validateVulnerabilityEntries(args, report.vulnerabilities, report.metadata.vulnerabilities);

  return report;
}

export function runAuditJson(omitDev, runner = spawnSync, timeoutMs = 60_000) {
  const args = ["audit", "--json", ...(omitDev ? ["--omit=dev"] : [])];
  const res = runner("npm", args, {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    timeout: timeoutMs,
  });

  return parseAuditOutput(args, res);
}

function isUnexpired(reviewAfter, now = new Date()) {
  const cutoff = new Date(`${reviewAfter}T23:59:59Z`);
  return !Number.isNaN(cutoff.getTime()) && cutoff >= now;
}

function isApprovedRootEffect(vuln, now = new Date()) {
  if (!isPlainObject(vuln)) return false;
  if (!isUnexpired(EFFECT_EXCEPTION.reviewAfter, now)) return false;
  if (String(vuln.severity).toLowerCase() !== EFFECT_EXCEPTION.severity) return false;
  if (vuln.isDirect !== false) return false;
  if (vuln.range !== EFFECT_EXCEPTION.expectedRange) return false;

  if (
    !Array.isArray(vuln.effects) ||
    vuln.effects.length === 0 ||
    !vuln.effects.every((eff) => EFFECT_EXCEPTION.allowedEffects.includes(eff))
  ) {
    return false;
  }

  if (!Array.isArray(vuln.via) || vuln.via.length === 0) return false;

  return vuln.via.every((item) => {
    if (!isPlainObject(item)) return false;
    if (item.url !== EFFECT_EXCEPTION.advisoryUrl) return false;
    if (item.name !== "effect") return false;
    if (item.dependency !== undefined && item.dependency !== "effect") return false;
    if (String(item.severity ?? "").toLowerCase() !== EFFECT_EXCEPTION.severity) return false;
    if (item.range !== undefined && item.range !== EFFECT_EXCEPTION.expectedRange) return false;
    if (typeof item.source !== "number" || item.source !== EFFECT_EXCEPTION.advisorySource) {
      return false;
    }
    return true;
  });
}

export function isApprovedException(vulnName, vuln, vulnsMap = {}, now = new Date()) {
  if (vulnName === "effect") {
    return isApprovedRootEffect(vuln, now);
  }

  const rootEffect = vulnsMap.effect;
  if (!isApprovedRootEffect(rootEffect, now)) {
    return false;
  }

  if (vulnName === "@prisma/config") {
    if (!isUnexpired(EFFECT_EXCEPTION.reviewAfter, now)) return false;
    if (String(vuln.severity).toLowerCase() !== "high") return false;
    if (vuln.isDirect !== false) return false;
    if (vuln.range !== ">=6.13.0-dev.1") return false;
    if (!Array.isArray(vuln.via) || vuln.via.length === 0) return false;
    if (!vuln.via.every((item) => item === "effect")) return false;
    if (
      !Array.isArray(vuln.effects) ||
      vuln.effects.length === 0 ||
      !vuln.effects.every((eff) => eff === "prisma")
    ) {
      return false;
    }
    return true;
  }

  if (vulnName === "prisma") {
    if (!isUnexpired(EFFECT_EXCEPTION.reviewAfter, now)) return false;
    if (String(vuln.severity).toLowerCase() !== "high") return false;
    if (vuln.range !== ">=6.13.0-dev.1") return false;
    if (!Array.isArray(vuln.via) || vuln.via.length === 0) return false;
    if (!vuln.via.every((item) => item === "@prisma/config")) return false;
    if (vuln.effects !== undefined && (!Array.isArray(vuln.effects) || vuln.effects.length > 0)) {
      return false;
    }
    return isApprovedException("@prisma/config", vulnsMap["@prisma/config"] ?? {}, vulnsMap, now);
  }

  return false;
}

export function evaluateReport(label, report, now = new Date()) {
  const vulns = report.vulnerabilities ?? {};
  const counts = report.metadata?.vulnerabilities ?? {};
  const unapproved = [];
  const documentedExceptions = [];

  for (const [pkgName, info] of Object.entries(vulns)) {
    const severity = String(info.severity ?? "unknown").toLowerCase();
    if (severity !== "critical" && severity !== "high") continue;

    if (isApprovedException(pkgName, info, vulns, now)) {
      documentedExceptions.push({ package: pkgName, severity, range: info.range });
    } else {
      unapproved.push({ package: pkgName, severity, range: info.range });
    }
  }

  return { label, counts, unapproved, documentedExceptions };
}

function writeSummaryFile(reportOutDir, payload) {
  if (!reportOutDir) return;
  fs.mkdirSync(reportOutDir, { recursive: true });
  fs.writeFileSync(
    path.join(reportOutDir, "npm-audit-summary.json"),
    JSON.stringify(payload, null, 2)
  );
}

export function runAuditGate(options = {}) {
  const runner = options.runner ?? spawnSync;
  const timeoutMs = options.timeoutMs ?? 60_000;
  const now = options.now ?? new Date();
  const reportOutDir =
    options.reportOutDir !== undefined ? options.reportOutDir : process.env.AUDIT_REPORT_DIR;

  try {
    const prodAudit = runAuditJson(true, runner, timeoutMs);
    const fullAudit = runAuditJson(false, runner, timeoutMs);

    const prodEval = evaluateReport("npm audit --omit=dev", prodAudit, now);
    const fullEval = evaluateReport("npm audit (all dependencies)", fullAudit, now);

    const hasVulnerabilities = prodEval.unapproved.length > 0 || fullEval.unapproved.length > 0;
    const status = hasVulnerabilities ? "vulnerability_failure" : "ok";
    const summary = {
      status,
      prod: prodEval,
      full: fullEval,
      exceptions: APPROVED_EXCEPTIONS,
    };

    writeSummaryFile(reportOutDir, summary);
    console.log(JSON.stringify({ status, prod: prodEval, full: fullEval }, null, 2));

    if (hasVulnerabilities) {
      console.error(
        "ERROR [AUDIT_VULNERABILITY_FAILURE]: Unapproved HIGH or CRITICAL npm vulnerabilities detected."
      );
      return 1;
    }
    return 0;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const failureSummary = {
      status: "service_failure",
      error: message,
      exceptions: APPROVED_EXCEPTIONS,
    };
    writeSummaryFile(reportOutDir, failureSummary);
    console.error(`ERROR [AUDIT_SERVICE_FAILURE]: ${message}`);
    return 2;
  }
}

const isDirectExecution =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  process.exit(runAuditGate());
}
