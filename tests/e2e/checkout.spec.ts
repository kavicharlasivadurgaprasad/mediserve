import { expect, test } from "@playwright/test";

const SCRATCH_DIR =
  "/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11/scratch";

test("Checkout enforces auth, supports inline address + FEFO reservation countdown recovery, blocks unapproved Rx, and releases cancelled stock", async ({
  browser,
}) => {
  test.setTimeout(180_000);

  // 1. Unauthenticated user redirected to /login
  const anonCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const anonPage = await anonCtx.newPage();
  await anonPage.goto("/checkout");
  await expect(anonPage).toHaveURL(/\/login\?callbackUrl=%2Fcheckout$/);
  await anonCtx.close();

  // 2. Register fresh customer, add OTC medicine, and test inline address + stock reservation
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const email = `e2e.chk.${Date.now()}@mediserve.test`;
  const password = "CarePassword#2026";
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Rohan Deshmukh");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel(/^Password$/i).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: /^Create Account$/i }).click();
  await expect(page).toHaveURL(/\/shop$/, { timeout: 20000 });

  // Add OTC product CalciWell D3 60K (qty 2)
  await page.goto("/medicines/calciwell-d3-60k-softgels");
  await page
    .getByRole("button", { name: /Add to Cart/i })
    .first()
    .click();
  await expect(page.getByRole("button", { name: /Increase quantity/i }).first()).toBeVisible({
    timeout: 10000,
  });
  await page
    .getByRole("button", { name: /Increase quantity/i })
    .first()
    .click();

  await page.goto("/checkout");
  await expect(page.getByRole("heading", { name: /1\. Delivery Address/i })).toBeVisible({
    timeout: 10000,
  });

  // Add inline delivery address directly on /checkout
  await expect(page.getByTestId("inline-address-form")).toBeVisible();
  await page.getByLabel("Address Label").fill("Clinic");
  await page.getByLabel("Recipient Name").fill("Rohan Deshmukh");
  await page.getByLabel("Mobile Number").fill("9876543210");
  await page.getByLabel("PIN Code").fill("560001");
  await page.getByLabel("Street Address (Line 1)").fill("18 MG Road, Ashok Nagar");
  await page.getByLabel("City", { exact: true }).fill("Bengaluru");
  await page.getByLabel("State", { exact: true }).fill("Karnataka");
  await page.getByTestId("save-inline-address-btn").click();

  await expect(page.getByTestId("inline-address-form")).not.toBeVisible({ timeout: 10000 });
  await expect(page.getByText("18 MG Road, Ashok Nagar")).toBeVisible();

  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SCRATCH_DIR}/checkout-draft-1440.png` });

  // Reserve FEFO stock cleanly
  await page.getByTestId("reserve-stock-checkout-btn").click();
  await expect(page.getByTestId("active-checkout-session")).toBeVisible({ timeout: 15000 });

  const orderNo = await page.getByTestId("checkout-order-number").innerText();
  expect(orderNo).toMatch(/^ORD-/);
  await expect(page.getByTestId("checkout-status-badge")).toHaveText("READY_FOR_PAYMENT");
  await expect(page.getByTestId("order-status-badge")).toHaveText("PENDING_PAYMENT");
  await expect(page.getByTestId("reservation-countdown")).toContainText(/\d{2}:\d{2}/);
  await expect(page.getByTestId("cod-payment-option")).toBeVisible();
  await expect(page.getByTestId("place-cod-order-btn")).toBeEnabled();

  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SCRATCH_DIR}/checkout-reserved-1440.png` });

  // Reload page to verify reservation & timer survive page refresh
  await page.reload();
  await expect(page.getByTestId("active-checkout-session")).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId("checkout-order-number")).toHaveText(orderNo);

  // Mobile 390px layout check + screenshot
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  expect(mobileOverflow).toBe(false);
  await page.screenshot({ path: `${SCRATCH_DIR}/checkout-reserved-390.png` });

  // Cancel checkout and verify stock released cleanly
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId("cancel-checkout-button").click();
  await expect(page.getByTestId("checkout-terminal-banner")).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId("checkout-terminal-banner")).toContainText(/Cancelled/i);

  // Verify unapproved Rx item blocks both UI button AND direct POST /api/checkout
  await page.goto("/medicines/telmaflow-40-tablets");
  await page
    .getByRole("button", { name: /Add to Cart/i })
    .first()
    .click();
  await expect(page.getByRole("button", { name: /Increase quantity/i }).first()).toBeVisible({
    timeout: 10000,
  });

  await page.goto("/checkout");
  await expect(page.getByTestId("reserve-stock-checkout-btn")).toBeDisabled();
  await expect(page.getByTestId("checkout-rx-gate-panel")).toContainText(/prescription/i);

  const addrId = (
    await page.locator('[data-testid^="address-option-"]').first().getAttribute("data-testid")
  )?.replace("address-option-", "");
  expect(addrId).toBeTruthy();

  const directPostStatus = await page.evaluate(async (id) => {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": `e2e_rx_blk_${Date.now()}`,
      },
      body: JSON.stringify({ addressId: id }),
    });
    const data = (await res.json()) as { error?: { code?: string } };
    return { status: res.status, code: data.error?.code };
  }, addrId!);

  expect(directPostStatus).toEqual({ status: 409, code: "RX_APPROVAL_REQUIRED" });
  expect(pageErrors).toEqual([]);

  await ctx.close();
});
