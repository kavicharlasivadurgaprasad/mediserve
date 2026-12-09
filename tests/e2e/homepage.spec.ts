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

test("GET /api/health returns healthy non-sensitive database-verified payload", async ({
  request,
}) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.status).toBe("ok");
  expect(body.service).toBe("mediserve-web");
  expect(["full-stack", "frontend-preview"]).toContain(body.mode);
  if (body.mode === "full-stack") {
    expect(body.database).toBe("connected");
  }
  expect(JSON.stringify(body)).not.toContain("SECRET");
  expect(JSON.stringify(body)).not.toContain("mediserve_dev");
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

  // Temporary demo store links must be removed
  await expect(page.getByRole("link", { name: /Preview Demo Store/i })).toHaveCount(0);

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

    await page.waitForTimeout(480);
    const frame = await page.screenshot({
      path: `${SCRATCH_DIR}/scene-${String(pct).padStart(2, "0")}.png`,
    });
    capturedFrames.push(frame);
  }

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

  expect(Buffer.compare(capturedFrames[0]!, capturedFrames[2]!)).not.toBe(0);
  expect(Buffer.compare(capturedFrames[2]!, capturedFrames[5]!)).not.toBe(0);
  expect(Buffer.compare(capturedFrames[5]!, capturedFrames[7]!)).not.toBe(0);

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

test("Real customer registration, route protection, personalized /shop, session persistence, logout, and login work end-to-end", async ({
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
    // Expected 401/403 API fetches produce browser resource console logs only when navigated directly; ignore expected 401 on /api/auth/me check if handled separately
    if (msg.type() === "error" && !msg.text().includes("401")) {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  // 1. Authorization gate: unauthenticated /shop and customer routes redirect to /login
  await page.goto("/shop");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fshop$/);

  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fprofile$/);

  // Unauthenticated protected API check returns 401
  const unauthApiRes = await page.request.get("/api/auth/me");
  expect(unauthApiRes.status()).toBe(401);

  // Temporary demo bypass button must not exist on /login or /register
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /Continue to Storefront Preview/i })).toHaveCount(
    0
  );
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SCRATCH_DIR}/auth-login-1440.png` });

  // Verify validation & password visibility toggle on /login
  await page.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(page.getByText(/Please enter a valid email address/i)).toBeVisible();
  await page.getByRole("button", { name: /Show password/i }).click();

  // Navigate to /register & ensure no preview bypass
  await page.getByRole("link", { name: /Create an account/i }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole("heading", { level: 2, name: "Create account" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Continue to Storefront Preview/i })).toHaveCount(
    0
  );
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SCRATCH_DIR}/auth-register-1440.png` });

  // 2. Register a brand-new real customer via /register
  const uniqueEmail = `ananya.verma.${Date.now()}@mediserve.test`;
  const customerName = "Ananya Verma";
  const password = "CarePassword#2026";

  await page.getByLabel("Full name").fill(customerName);
  await page.getByLabel("Email address").fill(uniqueEmail);
  await page.getByLabel(/^Password$/i).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: /^Create Account$/i }).click();

  // Redirects automatically to /shop and displays registered customer's actual name
  await expect(page).toHaveURL(/\/shop$/, { timeout: 20000 });
  await expect(page.getByText(`Welcome back, ${customerName}`)).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(customerName, "i") })).toBeVisible();

  // Verify session persistence across full page reload
  await page.reload();
  await expect(page).toHaveURL(/\/shop$/);
  await expect(page.getByText(`Welcome back, ${customerName}`)).toBeVisible();

  // Authenticated /api/auth/me check returns 200 CUSTOMER
  const meRes = await page.request.get("/api/auth/me");
  expect(meRes.status()).toBe(200);
  const meBody = await meRes.json();
  expect(meBody.user.name).toBe(customerName);
  expect(meBody.user.email).toBe(uniqueEmail);
  expect(meBody.user.role).toBe("CUSTOMER");

  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SCRATCH_DIR}/shop-hero-1440.png` });

  // 3. Interactive search, category catalogue, wishlist & cart drawer on authenticated /shop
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

  // 4. Verify database-backed /medicines filters, sorting, pagination, out-of-stock blocking & product details
  await page.goto("/medicines");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    /Medicine & Wellness Catalogue/i
  );
  await expect(page.getByText(/Showing 1–12 of 35 synthetic medicines/i)).toBeVisible();
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SCRATCH_DIR}/medicines-catalogue-1440.png` });

  // Pagination: navigate to page 2
  await page.getByRole("button", { name: /^Page 2$/i }).click();
  await expect(page.getByText(/Showing 13–24 of 35 synthetic medicines/i)).toBeVisible();

  // Category filter, Rx filter, price filter, in-stock toggle & sort
  await page.getByLabel("Filter by category").selectOption("health-devices");
  await expect(page.getByText(/PulseCheck Arm Monitor/i)).toBeVisible();
  await page.getByLabel("Sort medicines").selectOption("price-asc");
  await expect(page.locator("article h3").first()).toContainText(/ThermoPulse Rigid Tip/i);
  await page.getByRole("button", { name: /^Reset$/i }).click();
  await page.getByRole("button", { name: /Under ₹150/i }).click();
  await expect(page.getByText(/synthet/i).first()).toBeVisible();
  await page.getByRole("button", { name: /In Stock Only/i }).click();
  await page.getByRole("button", { name: /^Reset$/i }).click();

  // Expired-only / out-of-stock item cannot be added to cart
  await page.getByLabel("Search medicines", { exact: true }).fill("SeptiSpray");
  await expect(page.getByText(/SeptiSpray Wound Cleanser/i)).toBeVisible();
  const oosBtn = page.getByRole("button", { name: /Out of Stock/i }).first();
  await expect(oosBtn).toBeDisabled();

  // Verify product detail page (/medicines/[slug]) with custom SVG packaging & storage notes
  await page.goto("/medicines/calciwell-d3-60k-softgels");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/CalciWell D3 60K/i);
  await expect(page.getByText(/48 units/i)).toBeVisible();
  await expect(page.getByText(/Storage Guidance/i)).toBeVisible();
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SCRATCH_DIR}/medicine-detail-1440.png` });

  // Out-of-stock product detail page also blocks Add to Cart
  await page.goto("/medicines/septispray-povidone-iodine-mist");
  await expect(page.getByRole("button", { name: /Out of Stock/i }).first()).toBeDisabled();

  // 5. Verify remaining authenticated customer routes render with real customer profile
  const customerRoutes: Array<[string, RegExp]> = [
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
    await expect(page.getByRole("heading", { level: 1 })).toContainText(headingRegex, {
      timeout: 20000,
    });
  }
  await page.goto("/profile");
  await expect(page.getByRole("heading", { level: 2, name: customerName })).toBeVisible();
  await expect(page.getByText(uniqueEmail)).toBeVisible();

  // Mobile responsive /shop check while authenticated
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/shop");
  await page.waitForTimeout(450);
  const shopMobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(shopMobileOverflow).toBe(false);
  await page.screenshot({ path: `${SCRATCH_DIR}/shop-mobile-390.png` });

  // 5. Logout clears session and restores /shop protection
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/profile");
  await page.getByRole("button", { name: /^Sign Out$/i }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/shop");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fshop$/);

  // 6. Real /login error handling + successful re-authentication
  await page.getByLabel("Email address").fill(uniqueEmail);
  await page.getByLabel(/^Password$/i).fill("WrongPassword#99");
  await page.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: /Invalid email or password/i })
  ).toBeVisible({ timeout: 15000 });

  await page.getByLabel(/^Password$/i).fill(password);
  await page.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(page).toHaveURL(/\/shop$/, { timeout: 20000 });
  await expect(page.getByText(`Welcome back, ${customerName}`)).toBeVisible();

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
