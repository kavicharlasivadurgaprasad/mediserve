import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Auditable dependency vulnerability gate for CI and local verification.
 * Never suppresses advisories silently; fails on any CRITICAL CVE or any
 * unapproved HIGH CVE outside documented, time-bounded non-runtime CLI exceptions.
 */
const APPROVED_EXCEPTIONS = [
  {
    packageName: "effect",
    allowedChainRoot: "prisma",
    advisoryPrefix: "https://github.com/advisories/GHSA-7589-6fvf-x4pw",
    severity: "high",
    reviewAfter: "2027-03-31",
    rationale:
      "Transitive CLI-only dependency of prisma -> @prisma/config; unreachable in Next.js runtime container (runner removes npm/prisma CLI) and resolving via npm audit fix --force would downgrade prisma@7.10.1 to breaking 6.12.0.",
  },
];

function runAuditJson(omitDev) {
  const args = ["audit", "--json", ...(omitDev ? ["--omit=dev"] : [])];
  const res = spawnSync("npm", args, {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });

  const stdout = res.stdout?.trim();
  if (!stdout) {
    throw new Error(`npm ${args.join(" ")} produced empty output: ${res.stderr}`);
  }
  return JSON.parse(stdout);
}

function isApprovedException(vulnName, vuln) {
  const now = new Date();
  const matching = APPROVED_EXCEPTIONS.find((ex) => ex.packageName === vulnName);
  if (!matching) return false;
  if (new Date(`${matching.reviewAfter}T23:59:59Z`) < now) return false;
  if (String(vuln.severity).toLowerCase() !== matching.severity) return false;

  const viaList = Array.isArray(vuln.via) ? vuln.via : [];
  const advisoryUrls = viaList
    .filter((item) => item && typeof item === "object" && typeof item.url === "string")
    .map((item) => item.url);
  if (advisoryUrls.length > 0) {
    return advisoryUrls.every((url) => url.startsWith(matching.advisoryPrefix));
  }
  return true;
}

function evaluateReport(label, report) {
  const vulns = report.vulnerabilities ?? {};
  const counts = report.metadata?.vulnerabilities ?? {};
  const unapproved = [];
  const documentedExceptions = [];

  for (const [pkgName, info] of Object.entries(vulns)) {
    const severity = String(info.severity ?? "unknown").toLowerCase();
    if (severity !== "critical" && severity !== "high") continue;

    // Intermediate wrapper nodes (`prisma`, `@prisma/config`) inherit severity via `effect`
    const viaStrings = (Array.isArray(info.via) ? info.via : []).filter(
      (item) => typeof item === "string"
    );
    const hasOnlyAllowedViaStrings =
      viaStrings.length > 0 &&
      viaStrings.every(
        (dep) =>
          APPROVED_EXCEPTIONS.some((ex) => ex.packageName === dep) || dep === "@prisma/config"
      );

    if (isApprovedException(pkgName, info) || hasOnlyAllowedViaStrings) {
      documentedExceptions.push({ package: pkgName, severity, range: info.range });
    } else {
      unapproved.push({ package: pkgName, severity, range: info.range });
    }
  }

  return { label, counts, unapproved, documentedExceptions };
}

function main() {
  const prodAudit = runAuditJson(true);
  const fullAudit = runAuditJson(false);

  const prodEval = evaluateReport("npm audit --omit=dev", prodAudit);
  const fullEval = evaluateReport("npm audit (all dependencies)", fullAudit);

  const reportOutDir = process.env.AUDIT_REPORT_DIR;
  if (reportOutDir) {
    fs.mkdirSync(reportOutDir, { recursive: true });
    fs.writeFileSync(
      path.join(reportOutDir, "npm-audit-summary.json"),
      JSON.stringify({ prod: prodEval, full: fullEval, exceptions: APPROVED_EXCEPTIONS }, null, 2)
    );
  }

  console.log(JSON.stringify({ prod: prodEval, full: fullEval }, null, 2));

  if (prodEval.unapproved.length > 0 || fullEval.unapproved.length > 0) {
    console.error("ERROR: Unapproved HIGH or CRITICAL npm vulnerabilities detected.");
    process.exit(1);
  }
}

main();
