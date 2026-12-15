import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Policy evaluator for `mediserve-ops` Trivy HIGH/CRITICAL container scans.
 * Mirrors the `runner` fixable HIGH+CRITICAL gate while permitting ONLY explicitly
 * documented, path-scoped, non-CRITICAL CLI-tooling exceptions that are absent from `runner`,
 * failing closed on incomplete reports or mismatched image identities.
 */
export const GLOBAL_NPM_TAR_CVES = [
  "CVE-2026-140118",
  "CVE-2026-140119",
  "CVE-2026-140229",
  "CVE-2026-140230",
  "CVE-2026-140231",
  "CVE-2026-140234",
  "CVE-2026-140235",
  "CVE-2026-140236",
  "CVE-2026-140238",
  "CVE-2026-140239",
  "CVE-2026-140240",
  "CVE-2026-140241",
  "CVE-2026-140242",
  "CVE-2026-140244",
  "CVE-2026-140245",
  "CVE-2026-140246",
  "CVE-2026-140247",
  "CVE-2026-140248",
  "CVE-2026-140249",
  "CVE-2026-140250",
  "CVE-2026-140251",
  "CVE-2026-140252",
];

export const TRIVY_OPS_APPROVED_EXCEPTIONS = [
  {
    vulnerabilityIds: ["CVE-2026-121707", "GHSA-7589-6fvf-x4pw"],
    pkgName: "effect",
    pkgPath: "app/node_modules/effect/package.json",
    installedVersion: "3.20.0",
    severity: "HIGH",
    reviewAfter: "2027-03-31",
    rationale:
      "CLI-only dependency of prisma -> @prisma/config inside internal ops container; never exposed to network traffic and removed from web runner.",
  },
  {
    vulnerabilityIds: GLOBAL_NPM_TAR_CVES,
    pkgName: "tar",
    pkgPath: "usr/local/lib/node_modules/npm/node_modules/tar/package.json",
    installedVersion: "7.5.22",
    severity: "HIGH",
    reviewAfter: "2027-03-31",
    rationale:
      "Bundled inside upstream node:24-bookworm-slim global npm CLI used strictly for internal ops commands (`npx prisma`, `npm run`); not installed in application dependencies or web runner.",
  },
];

export class TrivyServiceError extends Error {
  constructor(message) {
    super(message);
    this.name = "TrivyServiceError";
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function parseTrivyReport(rawJson, expectedImage, options = {}) {
  if (!isNonEmptyString(expectedImage)) {
    throw new TrivyServiceError(
      "Expected image reference argument is required (e.g. mediserve-ops:sha-<commit>)."
    );
  }
  const normalizedExpectedImage = expectedImage.trim();

  if (typeof rawJson !== "string" || !rawJson.trim()) {
    throw new TrivyServiceError("Trivy report file is empty.");
  }

  let report;
  try {
    report = JSON.parse(rawJson);
  } catch (err) {
    throw new TrivyServiceError(
      `Trivy report contains invalid JSON: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!isPlainObject(report)) {
    throw new TrivyServiceError("Trivy report must be a JSON object.");
  }

  if (report.SchemaVersion !== 2) {
    throw new TrivyServiceError(
      `Trivy report SchemaVersion must be 2 (received ${String(report.SchemaVersion)}).`
    );
  }

  if (report.ArtifactType !== "container_image") {
    throw new TrivyServiceError(
      `Trivy report ArtifactType must be "container_image" (received ${String(report.ArtifactType)}).`
    );
  }

  if (
    !isNonEmptyString(report.ArtifactName) ||
    report.ArtifactName.trim() !== normalizedExpectedImage
  ) {
    throw new TrivyServiceError(
      `Trivy report ArtifactName "${String(report.ArtifactName)}" does not match expected image "${normalizedExpectedImage}".`
    );
  }

  if (
    !isPlainObject(report.Metadata) ||
    !isNonEmptyString(report.Metadata.ImageID) ||
    !isPlainObject(report.Metadata.OS) ||
    !isNonEmptyString(report.Metadata.OS.Family) ||
    !isNonEmptyString(report.Metadata.OS.Name)
  ) {
    throw new TrivyServiceError(
      "Trivy report Metadata is incomplete (requires ImageID and OS Family/Name)."
    );
  }

  if (isNonEmptyString(options.expectedImageId)) {
    if (report.Metadata.ImageID.trim() !== options.expectedImageId.trim()) {
      throw new TrivyServiceError(
        `Trivy Metadata.ImageID "${report.Metadata.ImageID}" does not match expected image ID "${options.expectedImageId.trim()}".`
      );
    }
  }

  if (!Array.isArray(report.Results) || report.Results.length < 2) {
    throw new TrivyServiceError(
      "Trivy report Results must contain completed OS and Node.js scan targets."
    );
  }

  let debianOsResultCount = 0;
  let nodePkgResultCount = 0;

  for (const result of report.Results) {
    if (
      !isPlainObject(result) ||
      !isNonEmptyString(result.Target) ||
      !isNonEmptyString(result.Class) ||
      !isNonEmptyString(result.Type)
    ) {
      throw new TrivyServiceError(
        "Trivy Results entry is malformed or missing Target, Class, or Type."
      );
    }

    if (
      !Object.prototype.hasOwnProperty.call(result, "Vulnerabilities") ||
      !Array.isArray(result.Vulnerabilities)
    ) {
      throw new TrivyServiceError(
        `Trivy scan result "${result.Target}" must include an explicit "Vulnerabilities" array.`
      );
    }

    if (result.Class === "os-pkgs" && result.Type === "debian") {
      if (!result.Target.startsWith(`${normalizedExpectedImage} (debian`)) {
        throw new TrivyServiceError(
          `Trivy OS target "${result.Target}" does not match expected image "${normalizedExpectedImage}".`
        );
      }
      debianOsResultCount += 1;
    } else if (result.Class === "lang-pkgs" && result.Type === "node-pkg") {
      if (result.Target !== "Node.js") {
        throw new TrivyServiceError(
          `Trivy Node.js target must be "Node.js" (received "${result.Target}").`
        );
      }
      nodePkgResultCount += 1;
    }

    for (const vuln of result.Vulnerabilities) {
      if (
        !isPlainObject(vuln) ||
        !isNonEmptyString(vuln.VulnerabilityID) ||
        !isNonEmptyString(vuln.PkgName) ||
        !isNonEmptyString(vuln.Severity)
      ) {
        throw new TrivyServiceError(
          `Trivy vulnerability entry in "${result.Target}" is missing required fields.`
        );
      }
    }
  }

  if (debianOsResultCount !== 1 || nodePkgResultCount !== 1) {
    throw new TrivyServiceError(
      `Trivy report must contain exactly 1 Debian OS target and 1 Node.js target (found debian=${debianOsResultCount}, node-pkg=${nodePkgResultCount}).`
    );
  }

  return report;
}

export function isApprovedTrivyOpsException(vuln, now = new Date()) {
  const severity = String(vuln.Severity ?? "").toUpperCase();
  if (severity !== "HIGH") {
    return false;
  }

  return TRIVY_OPS_APPROVED_EXCEPTIONS.some((ex) => {
    const cutoff = new Date(`${ex.reviewAfter}T23:59:59Z`);
    if (Number.isNaN(cutoff.getTime()) || cutoff < now) return false;
    return (
      ex.vulnerabilityIds.includes(vuln.VulnerabilityID) &&
      vuln.PkgName === ex.pkgName &&
      vuln.PkgPath === ex.pkgPath &&
      vuln.InstalledVersion === ex.installedVersion &&
      ex.severity === severity
    );
  });
}

export function evaluateTrivyOpsReport(report, options = {}) {
  const now = options.now ?? new Date();
  const ignoreUnfixed = options.ignoreUnfixed ?? true;
  const unapproved = [];
  const documentedExceptions = [];

  for (const result of report.Results) {
    const vulns = Array.isArray(result.Vulnerabilities) ? result.Vulnerabilities : [];
    for (const vuln of vulns) {
      const severity = String(vuln.Severity ?? "").toUpperCase();
      if (severity !== "HIGH" && severity !== "CRITICAL") continue;
      if (ignoreUnfixed && (!vuln.FixedVersion || String(vuln.FixedVersion).trim() === "")) {
        continue;
      }

      const summaryItem = {
        target: result.Target,
        vulnerabilityId: vuln.VulnerabilityID,
        pkgName: vuln.PkgName,
        pkgPath: vuln.PkgPath ?? null,
        installedVersion: vuln.InstalledVersion ?? null,
        fixedVersion: vuln.FixedVersion ?? null,
        severity,
      };

      if (isApprovedTrivyOpsException(vuln, now)) {
        documentedExceptions.push(summaryItem);
      } else {
        unapproved.push(summaryItem);
      }
    }
  }

  return { unapproved, documentedExceptions };
}

export function runTrivyOpsGate(options = {}) {
  const reportPath =
    options.reportPath ?? process.argv[2] ?? "docker-reports/trivy-ops-full-report.json";
  const hasExplicitImageOption = Object.prototype.hasOwnProperty.call(options, "expectedImage");
  const expectedImage = hasExplicitImageOption
    ? options.expectedImage
    : process.argv.length >= 4
      ? process.argv[3]
      : process.env.TRIVY_OPS_EXPECTED_IMAGE;
  const expectedImageId = options.expectedImageId ?? process.env.TRIVY_OPS_EXPECTED_IMAGE_ID;
  const summaryOutPath =
    options.summaryOutPath !== undefined
      ? options.summaryOutPath
      : (process.argv[4] ?? "docker-reports/trivy-ops-policy-summary.json");
  const now = options.now ?? new Date();

  try {
    if (!isNonEmptyString(expectedImage)) {
      throw new TrivyServiceError(
        "Missing expected image argument. Usage: node scripts/check-trivy-ops.mjs <reportPath> <expectedImage> [summaryOutPath]"
      );
    }

    const raw = fs.readFileSync(reportPath, "utf8");
    const report = parseTrivyReport(raw, expectedImage, { expectedImageId });
    const evaluation = evaluateTrivyOpsReport(report, { now, ignoreUnfixed: true });
    const status = evaluation.unapproved.length > 0 ? "vulnerability_failure" : "ok";
    const summary = {
      status,
      artifactName: report.ArtifactName,
      expectedImage: expectedImage.trim(),
      targetsScanned: report.Results.map((r) => r.Target),
      unapprovedCount: evaluation.unapproved.length,
      documentedExceptionsCount: evaluation.documentedExceptions.length,
      unapproved: evaluation.unapproved,
      documentedExceptions: evaluation.documentedExceptions,
    };

    if (summaryOutPath) {
      fs.mkdirSync(path.dirname(summaryOutPath), { recursive: true });
      fs.writeFileSync(summaryOutPath, JSON.stringify(summary, null, 2));
    }

    console.log(JSON.stringify(summary, null, 2));
    if (evaluation.unapproved.length > 0) {
      console.error(
        `ERROR [TRIVY_OPS_VULNERABILITY_FAILURE]: ${evaluation.unapproved.length} unapproved fixable HIGH/CRITICAL vulnerabilities in ${expectedImage.trim()}.`
      );
      return 1;
    }
    return 0;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`ERROR [TRIVY_OPS_POLICY_FAILURE]: ${message}`);
    return 2;
  }
}

const isDirectExecution =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  process.exit(runTrivyOpsGate());
}
