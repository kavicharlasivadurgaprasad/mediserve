import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../..");

function resolveLocalImport(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith(".")) return null;
  const basePath = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.mts`,
    `${basePath}.mjs`,
    `${basePath}.js`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.mjs"),
    path.join(basePath, "index.js"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return basePath;
}

function collectTransitiveLocalDependencies(entryRelPath: string): string[] {
  const visited = new Set<string>();
  const queue = [path.resolve(REPO_ROOT, entryRelPath)];
  const importRegex =
    /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']|require\(\s*["']([^"']+)["']\s*\)/g;

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);

    if (!fs.existsSync(current)) continue;
    const content = fs.readFileSync(current, "utf8");
    for (const match of content.matchAll(importRegex)) {
      const specifier = match[1] ?? match[2];
      if (!specifier) continue;
      const resolved = resolveLocalImport(current, specifier);
      if (resolved && !visited.has(resolved)) {
        queue.push(resolved);
      }
    }
  }

  return Array.from(visited)
    .map((abs) => path.relative(REPO_ROOT, abs).replace(/\\/g, "/"))
    .sort();
}

function extractStageSection(dockerfile: string, stageAlias: string): string {
  const lines = dockerfile.split(/\r?\n/);
  const startIdx = lines.findIndex((line) =>
    new RegExp(`^FROM\\s+.*\\s+AS\\s+${stageAlias}\\b`, "i").test(line.trim())
  );
  if (startIdx === -1) {
    throw new Error(`Dockerfile stage "${stageAlias}" not found.`);
  }
  const rest = lines.slice(startIdx + 1);
  const nextFromOffset = rest.findIndex((line) => /^FROM\s+/i.test(line.trim()));
  const bodyLines = nextFromOffset === -1 ? rest : rest.slice(0, nextFromOffset);
  return bodyLines.join("\n");
}

function extractCopiedSourcesBeforeRun(stageBody: string, stopPattern: RegExp): string[] {
  const sources: string[] = [];
  for (const rawLine of stageBody.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (stopPattern.test(line)) break;
    if (/^COPY\s+/i.test(line)) {
      const tokens = line
        .replace(/^COPY\s+/i, "")
        .split(/\s+/)
        .filter((tok) => !tok.startsWith("--"));
      if (tokens.length >= 2) {
        // Last token is destination; preceding tokens are source files/directories
        for (const src of tokens.slice(0, -1)) {
          sources.push(src.replace(/^\.\//, "").replace(/\/$/, ""));
        }
      }
    }
  }
  return sources;
}

function isPathCoveredByCopySources(targetRelPath: string, copiedSources: string[]): boolean {
  return copiedSources.some((src) => targetRelPath === src || targetRelPath.startsWith(`${src}/`));
}

function isExcludedByDockerignore(targetRelPath: string, dockerignoreContent: string): boolean {
  const patterns = dockerignoreContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  for (const pattern of patterns) {
    const normalized = pattern.replace(/\/$/, "");
    if (normalized === targetRelPath || targetRelPath.startsWith(`${normalized}/`)) {
      return true;
    }
    if (normalized.startsWith("*.")) {
      const ext = normalized.slice(1);
      if (targetRelPath.endsWith(ext)) return true;
    }
  }
  return false;
}

describe("Docker dependency-stage & multi-stage Prisma module integrity", () => {
  it("copies package manifests and every local module transitively required by prisma.config.ts before npm ci", () => {
    const dockerfile = fs.readFileSync(path.join(REPO_ROOT, "Dockerfile"), "utf8");
    const dockerignore = fs.readFileSync(path.join(REPO_ROOT, ".dockerignore"), "utf8");
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")
    ) as { scripts?: { postinstall?: string } };

    expect(packageJson.scripts?.postinstall).toContain("prisma generate");

    const depsStage = extractStageSection(dockerfile, "deps");
    const depsSourcesBeforeNpmCi = extractCopiedSourcesBeforeRun(depsStage, /npm\s+ci/i);

    const requiredDepsFiles = [
      "package.json",
      "package-lock.json",
      "prisma/schema.prisma",
      ...collectTransitiveLocalDependencies("prisma.config.ts"),
    ];

    for (const relPath of requiredDepsFiles) {
      expect(
        fs.existsSync(path.join(REPO_ROOT, relPath)),
        `Required local Prisma/install file missing from repo: ${relPath}`
      ).toBe(true);

      expect(
        isExcludedByDockerignore(relPath, dockerignore),
        `Required file ${relPath} must not be excluded by .dockerignore`
      ).toBe(false);

      expect(
        isPathCoveredByCopySources(relPath, depsSourcesBeforeNpmCi),
        `Dockerfile 'deps' stage must COPY ${relPath} before running npm ci (postinstall: prisma generate)`
      ).toBe(true);
    }

    // Verify ops stage retains all Prisma config + runtime helper directories cleanly
    const opsStage = extractStageSection(dockerfile, "ops");
    const opsCopied = extractCopiedSourcesBeforeRun(opsStage, /^CMD\s+/i);
    expect(isPathCoveredByCopySources("prisma.config.ts", opsCopied)).toBe(true);
    expect(isPathCoveredByCopySources("src/lib/seed-config.mjs", opsCopied)).toBe(true);
    expect(isPathCoveredByCopySources("src/lib/db-tls.mjs", opsCopied)).toBe(true);
    expect(isPathCoveredByCopySources("scripts/worker-healthcheck.mjs", opsCopied)).toBe(true);

    // Verify runner strips npm/npx and runs as non-root user mediserve
    const runnerStage = extractStageSection(dockerfile, "runner");
    expect(runnerStage).toContain("/usr/local/bin/npm");
    expect(runnerStage).toContain("USER mediserve");
  });
});
