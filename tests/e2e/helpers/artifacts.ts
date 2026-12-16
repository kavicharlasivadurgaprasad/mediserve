import fs from "node:fs/promises";
import path from "node:path";
import type { Page, TestInfo } from "@playwright/test";

/**
 * Ensures a Playwright-managed subdirectory exists inside `testInfo.outputDir`.
 */
export async function ensureArtifactDir(
  testInfo: TestInfo,
  ...segments: string[]
): Promise<string> {
  const dir = testInfo.outputPath(...segments);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

/**
 * Saves a screenshot inside Playwright's per-test output directory after creating
 * parent directories asynchronously so paths work identically locally and in CI.
 */
export async function saveTestScreenshot(
  page: Page,
  testInfo: TestInfo,
  filename: string
): Promise<Buffer> {
  const filePath = testInfo.outputPath(filename);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  return page.screenshot({ path: filePath });
}

/**
 * Copies a finalized Playwright video recording into `testInfo.outputPath(filename)`
 * using asynchronous filesystem operations.
 */
export async function saveTestVideo(
  videoPath: string | undefined | null,
  testInfo: TestInfo,
  filename: string
): Promise<void> {
  if (!videoPath) return;
  const targetPath = testInfo.outputPath(filename);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  try {
    await fs.copyFile(videoPath, targetPath);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT" &&
      "path" in error &&
      error.path === videoPath
    ) {
      // Ignore if source video was not finalized or is absent
      return;
    }
    throw error;
  }
}

/**
 * Reads the explicit synthetic demo-account password required for E2E specs.
 * Never falls back to any hardcoded password literal.
 */
export function requireDemoAdminPassword(): string {
  const password = process.env.DEMO_ADMIN_PASSWORD?.trim();
  if (!password) {
    throw new Error(
      "DEMO_ADMIN_PASSWORD environment variable is required to run E2E tests against seeded demo accounts."
    );
  }
  return password;
}
