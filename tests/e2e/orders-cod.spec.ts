import { expect, test } from "@playwright/test";

const SCRATCH_DIR =
  "/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11/scratch";

test("Full Cash on Delivery journey: checkout placement, confirmation, cart partial clear, order history, live tracking progression, cancellation, and IDOR check", async ({
  browser,
}) => {
  test.setTimeout(240_000);

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const email = `e2e.cod.${Date.now()}@mediserve.test`;
  const password = "CarePassword#2026";
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Kavya Menon");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel(/^Password$/i).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: /^Create Account$/i }).click();
  await expect(page).toHaveURL(/\/shop$/, { timeout: 20000 });

  // Add OTC CalciWell D3 60K (qty 1)
  await page.goto("/medicines/calciwell-d3-60k-softgels");
  await page
    .getByRole("button", { name: /Add to Cart/i })
    .first()
    .click();
  await expect(page.getByRole("button", { name: /Increase quantity/i }).first()).toBeVisible({
    timeout: 10000,
  });

  // Checkout -> inline address -> Reserve FEFO Stock
  await page.goto("/checkout");
  await expect(page.getByTestId("inline-address-form")).toBeVisible({ timeout: 10000 });
  await page.getByLabel("Address Label").fill("Home");
  await page.getByLabel("Recipient Name").fill("Kavya Menon");
  await page.getByLabel("Mobile Number").fill("9876543210");
  await page.getByLabel("PIN Code").fill("560001");
  await page.getByLabel("Street Address (Line 1)").fill("77 Lavelle Road");
  await page.getByLabel("City", { exact: true }).fill("Bengaluru");
  await page.getByLabel("State", { exact: true }).fill("Karnataka");
  await page.getByTestId("save-inline-address-btn").click();
  await expect(page.getByTestId("inline-address-form")).not.toBeVisible({ timeout: 10000 });

  await page.getByTestId("reserve-stock-checkout-btn").click();
  await expect(page.getByTestId("active-checkout-session")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("cod-payment-option")).toBeVisible();

  // Add unrelated ZincShield directly to cart AFTER reserving checkout to confirm partial cart clear
  await page.evaluate(async () => {
    const res = await fetch("/api/medicines/zincshield-vitamin-c-chewables");
    const data = (await res.json()) as { medicine: { id: string } };
    await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ medicineId: data.medicine.id, quantity: 1 }),
    });
  });

  // Place Cash on Delivery order
  await page.getByTestId("place-cod-order-btn").click();
  await expect(page).toHaveURL(/\/orders\/confirmation\/[a-zA-Z0-9_-]+$/, { timeout: 20000 });

  const orderId = page.url().split("/orders/confirmation/")[1]!;
  const confirmedOrderNo = await page.getByTestId("confirmed-order-number").innerText();
  expect(confirmedOrderNo).toMatch(/^ORD-/);
  await expect(page.getByTestId("confirmed-payment-status")).toHaveText("PENDING");

  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SCRATCH_DIR}/order-confirmation-1440.png` });

  // Verify /cart cleared CalciWell while preserving ZincShield
  await page.goto("/cart");
  await expect(page.getByText(/ZincShield Vit-C/i)).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(/CalciWell D3 60K/i)).toHaveCount(0);

  // Verify /orders history list, search, and filters
  await page.goto("/orders");
  await expect(page.getByTestId(`order-card-${confirmedOrderNo}`)).toBeVisible({ timeout: 10000 });
  await page.getByLabel("Search customer orders").fill(confirmedOrderNo);
  await page.getByRole("button", { name: /^Search$/i }).click();
  await expect(page.getByTestId(`order-card-${confirmedOrderNo}`)).toBeVisible({ timeout: 10000 });

  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SCRATCH_DIR}/orders-history-1440.png` });

  // Navigate to /orders/[id] details + tracking timeline
  await page.goto(`/orders/${orderId}`);
  await expect(page.getByTestId("tracking-step-CONFIRMED")).toHaveAttribute(
    "data-state",
    "current"
  );
  await expect(page.getByTestId("detail-cancel-order-btn")).toBeVisible();

  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SCRATCH_DIR}/order-tracking-1440.png` });

  // Mobile 390px layout check on /orders/[id]
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  expect(mobileOverflow).toBe(false);
  await page.screenshot({ path: `${SCRATCH_DIR}/order-tracking-390.png` });
  await page.setViewportSize({ width: 1440, height: 900 });

  // Staff admin logs in via separate context and advances order through fulfillment -> OUT_FOR_DELIVERY
  const staffCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const staffPage = await staffCtx.newPage();
  await staffPage.goto("/login");
  await staffPage.getByLabel("Email address").fill("admin.demo@mediserve.local");
  await staffPage
    .getByLabel(/^Password$/i)
    .fill(process.env.SEED_DEMO_PASSWORD ?? "MediServe@2026");
  await staffPage.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(staffPage).toHaveURL(/\/admin$/, { timeout: 20000 });

  const transitionStatuses = ["PROCESSING", "PACKED", "READY_FOR_DISPATCH", "OUT_FOR_DELIVERY"];
  for (const nextStatus of transitionStatuses) {
    const ok = await staffPage.evaluate(
      async ({ targetOrderId, toStatus }) => {
        const res = await fetch(`/api/orders/${targetOrderId}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ toStatus, note: `Staff moved to ${toStatus}` }),
        });
        return res.status;
      },
      { targetOrderId: orderId, toStatus: nextStatus }
    );
    expect(ok).toBe(200);
  }
  await staffCtx.close();

  // Customer refreshes tracking view and confirms live DB progression + post-dispatch cancellation closed
  await page.getByTestId("refresh-order-tracking-btn").click();
  await expect(page.getByTestId("tracking-step-OUT_FOR_DELIVERY")).toHaveAttribute(
    "data-state",
    "current",
    { timeout: 10000 }
  );
  await expect(page.getByTestId("detail-cancel-order-btn")).toHaveCount(0);

  // Customer B cannot access Customer A's order details (IDOR check)
  const customerBCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageB = await customerBCtx.newPage();
  await pageB.goto("/register");
  await pageB.getByLabel("Full name").fill("Arjun Nair");
  await pageB.getByLabel("Email address").fill(`e2e.cod.b.${Date.now()}@mediserve.test`);
  await pageB.getByLabel(/^Password$/i).fill(password);
  await pageB.getByLabel("Confirm password").fill(password);
  await pageB.getByRole("button", { name: /^Create Account$/i }).click();
  await expect(pageB).toHaveURL(/\/shop$/, { timeout: 20000 });

  const idorStatus = await pageB.evaluate(async (targetId) => {
    const res = await fetch(`/api/orders/${targetId}`);
    return res.status;
  }, orderId);
  expect(idorStatus).toBe(403);
  await pageB.goto(`/orders/${orderId}`);
  await expect(pageB.getByTestId("confirmed-order-number")).toHaveCount(0);
  await customerBCtx.close();

  // Customer A places second quick order using remaining ZincShield in cart and cancels it pre-dispatch
  await page.goto("/checkout");
  await page.getByTestId("reserve-stock-checkout-btn").click();
  await expect(page.getByTestId("place-cod-order-btn")).toBeVisible({ timeout: 15000 });
  await page.getByTestId("place-cod-order-btn").click();
  await expect(page).toHaveURL(/\/orders\/confirmation\/[a-zA-Z0-9_-]+$/, { timeout: 20000 });
  const cancelOrderId = page.url().split("/orders/confirmation/")[1]!;

  await page.goto(`/orders/${cancelOrderId}`);
  await page.getByTestId("detail-cancel-order-btn").click();
  await page.getByTestId("confirm-cancel-order-btn").click();
  await expect(page.getByTestId("order-exception-banner")).toContainText(/Order Cancelled/i, {
    timeout: 20000,
  });
  await expect(page.getByTestId("detail-payment-status")).toHaveText("CANCELLED");

  expect(pageErrors).toEqual([]);
  await ctx.close();
});
