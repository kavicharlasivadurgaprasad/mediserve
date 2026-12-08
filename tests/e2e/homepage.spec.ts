import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-390", width: 390, height: 844 },
];

const SCRATCH_DIR =
  "/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11/scratch";

const CAPTURE_STOPS = [0, 10, 25, 45, 60, 75, 90, 100];

test("GET /api/health returns healthy non-sensitive payload", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.status).toBe("ok");
  expect(body.service).toBe("mediserve-web");
  expect(body.mode).toBe("frontend-preview");
  expect(JSON.stringify(body)).not.toContain("SECRET");
});

test("5-scene Sapphire Crystal scroll sequence captures 0-100% screenshots, plays reverse scroll, and records video", async ({
  browser,
}) => {
  test.setTimeout(360_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: `${SCRATCH_DIR}/videos`, size: { width: 800, height: 500 } },
  });
  const page = await context.newPage();

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/");
  await expect(page).toHaveTitle("MediServe — Healthcare at Your Doorstep");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Your health. Our priority.");
  await expect(
    page.getByText(/Access medicines and everyday healthcare essentials from the comfort/i)
  ).toBeVisible();

  const canvas = page.locator('[data-testid="webgl-stage"] canvas');
  await expect(canvas).toBeVisible({ timeout: 30000 });
  await expect(async () => {
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(1000);
    expect(box!.height).toBeGreaterThan(600);
  }).toPass({ timeout: 30000 });

  const capturedFrames: Buffer[] = [];
  for (const pct of CAPTURE_STOPS) {
    await page.evaluate((targetPct) => {
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      window.scrollTo({ top: Math.round((targetPct / 100) * maxScroll), behavior: "instant" });
      window.dispatchEvent(new Event("scroll"));
    }, pct);

    await expect(async () => {
      const actual = await page
        .getByTestId("scroll-progress-bar")
        .evaluate((el) => parseFloat((el as HTMLElement).style.width || "0"));
      expect(Math.abs(actual - pct)).toBeLessThanOrEqual(4);
    }).toPass({ timeout: 5000 });

    // Let delta-damped WebGL transforms arrive cleanly at keyframe
    await page.waitForTimeout(480);
    const frame = await page.screenshot({
      path: `${SCRATCH_DIR}/scene-${String(pct).padStart(2, "0")}.png`,
    });
    capturedFrames.push(frame);
  }

  // Assert Scene 02–05 headings & CTAs across landing page
  await expect(
    page.getByRole("heading", { level: 2, name: /Healthcare at your fingertips\./i })
  ).toBeAttached();
  await expect(
    page.getByRole("heading", { level: 2, name: /Care with confidence\./i })
  ).toBeAttached();
  await expect(
    page.getByRole("heading", { level: 2, name: /Designed around your care\./i })
  ).toBeAttached();
  await expect(
    page.getByRole("heading", { level: 2, name: /Better care\. Delivered\./i })
  ).toBeVisible();
  await expect(
    page.getByText(/Your journey towards convenient healthcare begins with MediServe\./i)
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /^Get Started$/i }).last()).toBeVisible();
  await expect(page.getByRole("link", { name: /^Login$/i }).last()).toBeVisible();
  const bodyText = await page.locator("body").innerText();
  expect(bodyText).not.toMatch(/Sapphire Crystal Edition|Sapphire Gateway/i);

  // Assert forward progression produced distinct rendered frames
  expect(Buffer.compare(capturedFrames[0]!, capturedFrames[2]!)).not.toBe(0);
  expect(Buffer.compare(capturedFrames[2]!, capturedFrames[5]!)).not.toBe(0);
  expect(Buffer.compare(capturedFrames[5]!, capturedFrames[7]!)).not.toBe(0);

  // Smooth continuous reverse scroll back to 0% for video completeness
  for (const revPct of [60, 25, 0]) {
    await page.evaluate((targetPct) => {
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      window.scrollTo({ top: Math.round((targetPct / 100) * maxScroll), behavior: "instant" });
      window.dispatchEvent(new Event("scroll"));
    }, revPct);
    await page.waitForTimeout(350);
  }

  await expect(async () => {
    const progressBack = await page
      .getByTestId("scroll-progress-bar")
      .evaluate((el) => parseFloat((el as HTMLElement).style.width || "0"));
    expect(progressBack).toBeLessThan(4);
  }).toPass({ timeout: 5000 });

  const reversedFrame = await page.screenshot();
  expect(Buffer.compare(capturedFrames[7]!, reversedFrame)).not.toBe(0);

  await page.close();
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
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Your health. Our priority.");
  await expect(
    page.getByRole("heading", { level: 2, name: /Better care\. Delivered\./i })
  ).toBeVisible();
});

test("Navigation items (Home, About Us, Services, How It Works, Login, Get Started) and /shop work cleanly", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  for (const label of ["Home", "About Us", "Services", "How It Works"]) {
    const link = page.getByRole("navigation").getByRole("link", { name: label, exact: true });
    await expect(link).toBeVisible();
  }
  await page.getByRole("navigation").getByRole("link", { name: "About Us", exact: true }).click();
  await expect(page).toHaveURL(/#scene-levitation$/);

  await page
    .getByRole("link", { name: /^Get Started$/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/register$/);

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
  test(`Zero horizontal overflow on 5-scene Sapphire landing at ${vp.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto("/");
    await page.waitForTimeout(550);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow, `Overflow detected at ${vp.width}px`).toBe(false);

    if (vp.width === 390) {
      await page.locator('[data-testid="webgl-stage"] canvas').waitFor({ state: "visible" });
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `${SCRATCH_DIR}/scene-00-390.png` });
    }
  });
}
