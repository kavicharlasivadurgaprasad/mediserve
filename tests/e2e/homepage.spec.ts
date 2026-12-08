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

test("Public 3D Showcase renders real WebGL canvas, handles pointer/drag/scroll, and records motion", async ({
  browser,
}) => {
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
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Healthcare.");

  // Verify real WebGL canvas mounted and resized to full viewport
  const canvas = page.locator('[data-testid="webgl-stage"] canvas');
  await expect(canvas).toBeVisible({ timeout: 10000 });
  await expect(async () => {
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(1000);
    expect(box!.height).toBeGreaterThan(600);
  }).toPass({ timeout: 10000 });

  // Capture initial frame, then pointer move + drag + scroll to confirm live WebGL pixel changes
  await page.waitForTimeout(700);
  const frameBefore = await page.screenshot({ path: `${SCRATCH_DIR}/landing-3d-1440.png` });

  // Pointer parallax & drag rotation on open 3D stage (right side of viewport)
  await page.mouse.move(1050, 420);
  await page.mouse.down();
  await page.mouse.move(1240, 460, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(450);

  // Scroll through storytelling sections
  await page.evaluate(() => window.scrollTo({ top: 1100, behavior: "instant" }));
  await page.waitForTimeout(450);
  const frameAfter = await page.screenshot({ path: `${SCRATCH_DIR}/landing-3d-story-scroll.png` });

  expect(Buffer.compare(frameBefore, frameAfter)).not.toBe(0);

  await page.evaluate(() => window.scrollTo({ top: 3200, behavior: "instant" }));
  await page.waitForTimeout(500);
  await expect(page.getByText(/Step into the clinical marketplace/i)).toBeVisible();

  await context.close();
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("WebGL fallback and reduced-motion accessibility work cleanly without breaking navigation", async ({
  page,
}) => {
  // 1. WebGL fallback route
  await page.goto("/?fallback=1");
  await expect(page.getByTestId("webgl-fallback")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Login$/i }).first()).toBeVisible();

  // 2. Reduced motion mode
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Healthcare.");
  await expect(page.getByText(/Step into the clinical marketplace/i)).toBeVisible();
});

test("Navigation from 3D landing -> /login -> /register -> /shop marketplace works end-to-end", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  // Navigate to /login
  await page
    .getByRole("link", { name: /^Login$/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: /Welcome back to MediServe/i })).toBeVisible();

  // Test password toggle + Zod validation on /login
  await page.getByRole("button", { name: /Validate Sign-In Form/i }).click();
  await expect(page.getByText(/Enter a valid email address/i)).toBeVisible();
  await page.screenshot({ path: `${SCRATCH_DIR}/login-1440.png` });

  // Navigate to /register and back to Demo Marketplace (/shop)
  await page.getByRole("link", { name: /Create an account/i }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.getByRole("button", { name: /Enter Demo Marketplace/i }).click();
  await expect(page).toHaveURL(/\/shop$/);

  // Verify /shop marketplace interactions: Search, Wishlist, Cart Drawer, FAQ
  const heroSearch = page.getByLabel("Hero medicine search");
  await heroSearch.fill("Paracetamol");
  await expect(page.getByText(/ThermoCare 650/i).first()).toBeVisible();
  await page.getByLabel("Clear hero search").click();

  await page
    .getByRole("button", { name: /Save .* to wishlist/i })
    .first()
    .click();
  await page
    .getByRole("button", { name: /Add .* to cart/i })
    .first()
    .click();
  await page.getByRole("button", { name: /Open cart drawer/i }).click();
  await expect(page.getByText("Your Care Cart")).toBeVisible();
  await page.getByRole("button", { name: "Close panel" }).click();

  await page.screenshot({ path: `${SCRATCH_DIR}/shop-1440.png` });
  expect(pageErrors).toEqual([]);
});

for (const vp of VIEWPORTS) {
  test(`Zero horizontal overflow across /, /login, and /shop at ${vp.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });

    for (const route of ["/", "/login", "/shop"]) {
      await page.goto(route);
      await page.waitForTimeout(450);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow, `Overflow detected on ${route} at ${vp.width}px`).toBe(false);
    }

    if (vp.width === 390) {
      await page.goto("/");
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SCRATCH_DIR}/landing-3d-390.png` });

      await page.goto("/shop");
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SCRATCH_DIR}/shop-390.png` });
    }
  });
}
