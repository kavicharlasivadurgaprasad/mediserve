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

test("Navigation items (Home, About Us, Services, How It Works, Login, Get Started), Sapphire Auth, /shop interactions, and customer routes work cleanly with video", async ({
  browser,
}) => {
  test.setTimeout(180_000);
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

  for (const label of ["Home", "About Us", "Services", "How It Works"]) {
    const link = page.getByRole("navigation").getByRole("link", { name: label, exact: true });
    await expect(link).toBeVisible();
  }
  await page.getByRole("navigation").getByRole("link", { name: "About Us", exact: true }).click();
  await expect(page).toHaveURL(/#scene-levitation$/);

  await page
    .getByRole("link", { name: /^Login$/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { level: 2, name: "Sign in" })).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SCRATCH_DIR}/auth-login-1440.png` });

  // Verify validation & password visibility toggle on /login
  await page.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(page.getByText(/Please enter a valid email address/i)).toBeVisible();
  await page.getByRole("button", { name: /Show password/i }).click();

  await page.getByRole("link", { name: /Create an account/i }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole("heading", { level: 2, name: "Create account" })).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SCRATCH_DIR}/auth-register-1440.png` });

  await page.getByRole("button", { name: /Continue to Storefront Preview/i }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Clinical pharmacy care");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SCRATCH_DIR}/shop-hero-1440.png` });

  // Interactive search suggestion, category filter, wishlist toggle & sliding cart drawer
  const searchInput = page.getByLabel("Hero medicine search");
  await searchInput.fill("Paracetamol");
  await expect(page.getByText(/ThermoCare 650/i).first()).toBeVisible();

  await page.locator("#featured-products").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SCRATCH_DIR}/shop-catalogue-1440.png` });

  await page.getByRole("button", { name: /Save CalciWell D3 60K to wishlist/i }).click();
  await page
    .getByRole("button", { name: /Add to Cart/i })
    .first()
    .click();
  await page.getByRole("button", { name: /Open cart drawer/i }).click();
  await expect(page.getByRole("heading", { name: /Your Care Cart/i })).toBeVisible();
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SCRATCH_DIR}/shop-cart-drawer-1440.png` });
  await page.getByRole("button", { name: /Close panel/i }).click();

  // Verify maintainable customer routes render cleanly without errors
  const customerRoutes: Array<[string, RegExp]> = [
    ["/medicines", /Medicine & Wellness Catalogue/i],
    ["/medicines/calciwell-d3-60k-softgels", /CalciWell D3 60K/i],
    ["/cart", /Your Care Cart/i],
    ["/wishlist", /Saved Medicines & Essentials/i],
    ["/prescriptions", /Prescription Upload & Review/i],
    ["/orders", /Orders & Delivery Tracking/i],
    ["/orders/sample-tracking", /Order Tracking Preview/i],
    ["/profile", /Your MediServe Profile/i],
    ["/profile/addresses", /Delivery Hubs & Addresses/i],
    ["/checkout", /Checkout & Prescription Gate/i],
  ];
  for (const [route, headingRegex] of customerRoutes) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(headingRegex);
  }

  // Mobile responsive /shop check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/shop");
  await page.waitForTimeout(450);
  const shopMobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(shopMobileOverflow).toBe(false);
  await page.screenshot({ path: `${SCRATCH_DIR}/shop-mobile-390.png` });

  await page.close();
  await context.close();
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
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
