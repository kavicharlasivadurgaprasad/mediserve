import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1920", width: 1920, height: 1080 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-390", width: 390, height: 844 },
];

test("GET /api/health returns healthy non-sensitive payload", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.status).toBe("ok");
  expect(body.service).toBe("mediserve-web");
  expect(body.mode).toBe("frontend-preview");
  expect(JSON.stringify(body)).not.toContain("SECRET");
});

test("Homepage renders search suggestions, category filter, cart drawer, and FAQ", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Clinical pharmacy care");

  // Hero search suggestion interaction
  const heroSearch = page.getByLabel("Hero medicine search");
  await heroSearch.fill("Paracetamol");
  await expect(page.getByText(/ThermoCare 650/i).first()).toBeVisible();
  await page.getByLabel("Clear hero search").click();

  // Category filter interaction
  await page.getByRole("button", { name: /Cardiac Care/i }).click();
  await expect(page.getByRole("button", { name: /Show All Categories/i })).toBeVisible();
  await page.getByRole("button", { name: /Show All Categories/i }).click();

  // Add item to cart and verify Cart Drawer opens with quantity stepper
  const firstAddBtn = page.getByRole("button", { name: /Add .* to cart/i }).first();
  await firstAddBtn.click();

  await page.getByRole("button", { name: /Open cart drawer/i }).click();
  await expect(page.getByText("Your Care Cart")).toBeVisible();
  await expect(page.getByText("Estimated Total")).toBeVisible();
  await page.getByRole("button", { name: "Close panel" }).click();

  // FAQ accordion interaction
  const firstFaq = page.getByRole("button", {
    name: /Why must a pharmacist approve prescription medicines before payment/i,
  });
  await firstFaq.click();
  await expect(page.getByText(/Patient safety comes before checkout speed/i)).toBeVisible();

  expect(consoleErrors).toEqual([]);
});

for (const vp of VIEWPORTS) {
  test(`Responsive layout has zero horizontal overflow at ${vp.width}px`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(overflow).toBe(false);

    if (vp.width === 1440 || vp.width === 390) {
      await page.waitForTimeout(450);
      await page.screenshot({
        path: `/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11/scratch/${vp.name}.png`,
        fullPage: false,
      });
    }
    if (vp.width === 1440) {
      await page.evaluate(async () => {
        for (let y = 0; y <= document.body.scrollHeight; y += 450) {
          window.scrollTo({ top: y, behavior: "instant" });
          await new Promise((r) => setTimeout(r, 90));
        }
        window.scrollTo({ top: 0, behavior: "instant" });
      });
      await page.waitForTimeout(500);
      await expect(page.getByText(/Upload your prescription first/i)).toBeVisible();
      await page.screenshot({
        path: `/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11/scratch/desktop-1440-full.png`,
        fullPage: true,
      });
    }
  });
}
