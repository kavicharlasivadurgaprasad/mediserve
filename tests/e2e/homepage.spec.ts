import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-390", width: 390, height: 844 },
];

const SCRATCH_DIR =
  "/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11/scratch";

test("GET /api/health returns healthy non-sensitive payload", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.status).toBe("ok");
  expect(body.service).toBe("mediserve-web");
  expect(body.mode).toBe("frontend-preview");
  expect(JSON.stringify(body)).not.toContain("SECRET");
});

test("Concept D Scene 1 & Scene 2 render WebGL capsule, open/close on forward/reverse scroll, and record video", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: `${SCRATCH_DIR}/videos`, size: { width: 1440, height: 900 } },
  });
  const page = await context.newPage();

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Healthcare. Beautifully simplified."
  );
  await expect(page.getByText("A smarter way to experience everyday care.")).toBeVisible();

  const canvas = page.locator('[data-testid="webgl-stage"] canvas');
  await expect(canvas).toBeVisible({ timeout: 10000 });
  await expect(async () => {
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(1000);
    expect(box!.height).toBeGreaterThan(600);
  }).toPass({ timeout: 10000 });

  // Wait for intro stagger and capture Scene 1 frame
  await page.waitForTimeout(850);
  const frameScene1 = await page.screenshot({ path: `${SCRATCH_DIR}/conceptd-scene1-1440.png` });

  // Pointer parallax & drag on open studio canvas
  await page.mouse.move(1020, 420);
  await page.mouse.down();
  await page.mouse.move(1180, 450, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(350);

  // Forward scroll into Scene 2 (capsule opens horizontally + particles bloom)
  await page.evaluate(() => {
    window.scrollTo({ top: 1150, behavior: "instant" });
    window.dispatchEvent(new Event("scroll"));
  });
  await expect(async () => {
    const progressMid = await page
      .getByTestId("scroll-progress-bar")
      .evaluate((el) => parseFloat((el as HTMLElement).style.width || "0"));
    expect(progressMid).toBeGreaterThan(25);
  }).toPass({ timeout: 5000 });
  await page.waitForTimeout(450);

  const frameScene2 = await page.screenshot({
    path: `${SCRATCH_DIR}/conceptd-scene2-open-1440.png`,
  });
  expect(Buffer.compare(frameScene1, frameScene2)).not.toBe(0);

  // Scroll to clinical standards & roadmap end
  await page.evaluate(() => {
    window.scrollTo({ top: 2300, behavior: "instant" });
    window.dispatchEvent(new Event("scroll"));
  });
  await page.waitForTimeout(550);
  await expect(page.getByText(/Safety built before payment ever happens/i)).toBeVisible();
  await page.screenshot({ path: `${SCRATCH_DIR}/conceptd-scene2-standards-1440.png` });

  // Reverse scroll back to Scene 1 (capsule smoothly re-seals)
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    window.dispatchEvent(new Event("scroll"));
  });
  await expect(async () => {
    const progressBack = await page
      .getByTestId("scroll-progress-bar")
      .evaluate((el) => parseFloat((el as HTMLElement).style.width || "0"));
    expect(progressBack).toBeLessThan(5);
  }).toPass({ timeout: 5000 });
  await page.waitForTimeout(450);

  const frameReversed = await page.screenshot();
  expect(Buffer.compare(frameScene2, frameReversed)).not.toBe(0);

  await context.close();
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("WebGL fallback and reduced-motion accessibility preserve navigation and readability", async ({
  page,
}) => {
  await page.goto("/?fallback=1");
  await expect(page.getByTestId("webgl-fallback")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Login$/i }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /^Get Started$/i }).first()).toBeVisible();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Healthcare. Beautifully simplified."
  );
  await expect(page.getByText(/Engineered clarity in every formulation/i)).toBeVisible();
});

test("Navigation from Concept D landing to /login, /register, and /shop works cleanly", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  await page
    .getByRole("link", { name: /^Login$/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByRole("link", { name: /Create an account/i }).click();
  await expect(page).toHaveURL(/\/register$/);

  await page.getByRole("button", { name: /Enter Demo Marketplace/i }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Clinical pharmacy care");

  expect(pageErrors).toEqual([]);
});

for (const vp of VIEWPORTS) {
  test(`Zero horizontal overflow on Concept D landing at ${vp.width}px`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto("/");
    await page.waitForTimeout(550);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow, `Overflow detected at ${vp.width}px`).toBe(false);

    if (vp.width === 390) {
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${SCRATCH_DIR}/conceptd-scene1-390.png` });
    }
  });
}
