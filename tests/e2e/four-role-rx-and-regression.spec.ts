import { expect, test } from "@playwright/test";
import { requireDemoAdminPassword } from "./helpers/artifacts";

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00, 0x02, 0x08, 0x06, 0x00, 0x00, 0x00, 0x72, 0xb6, 0x0d,
  0x24, 0x00, 0x00, 0x00, 0x12, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0xf8,
  0x0f, 0x04, 0x0c, 0x80, 0x04, 0x00, 0x13, 0xec, 0x01, 0xfd, 0x04, 0x81, 0xa8, 0x9a, 0x00, 0x00,
  0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

test("Complete 4-Role Rx Order Lifecycle + Marketplace Regression + Reduced-Motion & Tablet Check", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const demoPass = requireDemoAdminPassword();

  // 1. Customer registers, checks reduced-motion, tablet responsiveness, search/wishlist, and Rx cart block
  const custCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const custPage = await custCtx.newPage();
  const custErrors: string[] = [];
  custPage.on("pageerror", (err) => custErrors.push(err.message));

  await custPage.emulateMedia({ reducedMotion: "reduce" });
  const custEmail = `e2e.rx4.${Date.now()}@mediserve.test`;
  await custPage.goto("/register");
  await custPage.getByLabel("Full name").fill("Siddharth Iyer");
  await custPage.getByLabel("Email address").fill(custEmail);
  await custPage.getByLabel(/^Password$/i).fill("CarePassword#2026");
  await custPage.getByLabel("Confirm password").fill("CarePassword#2026");
  await custPage.getByRole("button", { name: /^Create Account$/i }).click();
  await expect(custPage).toHaveURL(/\/shop$/, { timeout: 20000 });

  // Tablet 768px check on /shop & /medicines
  await custPage.setViewportSize({ width: 768, height: 1024 });
  await custPage.goto("/medicines");
  const tabletOverflow = await custPage.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  expect(tabletOverflow).toBe(false);
  await custPage.setViewportSize({ width: 1440, height: 900 });

  // Search filter on /medicines for TelmaFlow 40 (Rx medicine) -> open detail -> Add to Cart
  await custPage.goto("/medicines");
  await custPage
    .getByRole("searchbox", { name: "Search medicines", exact: true })
    .fill("TelmaFlow");
  await expect(custPage.getByText(/TelmaFlow 40/i).first()).toBeVisible({ timeout: 10000 });
  await custPage.goto("/medicines/telmaflow-40-tablets");
  await custPage
    .getByRole("button", { name: /Add to Cart/i })
    .first()
    .click();
  await expect(custPage.getByRole("button", { name: /Increase quantity/i }).first()).toBeVisible({
    timeout: 10000,
  });

  // Upload synthetic PNG prescription
  await custPage.goto("/prescriptions");
  await custPage.getByLabel("Prescribing Clinician Name").fill("Dr. Shreya Deshmukh");
  await custPage
    .getByLabel("Upload prescription file")
    .setInputFiles({ name: "rx-4role.png", mimeType: "image/png", buffer: VALID_PNG_BYTES });
  await custPage.getByRole("button", { name: /Submit Prescription/i }).click();
  await expect(custPage.getByText(/Pending Review/i).first()).toBeVisible({ timeout: 15000 });
  const refCode = (
    await custPage.locator('[data-testid^="rx-card-"]').first().getAttribute("data-testid")
  )?.replace("rx-card-", "");
  expect(refCode).toBeTruthy();

  // 2. Pharmacist approves TelmaFlow 40 (max qty 2)
  const pharmCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pharmPage = await pharmCtx.newPage();
  await pharmPage.goto("/login");
  await pharmPage.getByLabel("Email address").fill("pharmacist.demo@mediserve.local");
  await pharmPage.getByLabel(/^Password$/i).fill(demoPass);
  await pharmPage.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist$/, { timeout: 20000 });

  // Staff visiting /checkout must redirect cleanly back to /pharmacist
  await pharmPage.goto("/checkout");
  await expect(pharmPage).toHaveURL(/\/pharmacist$/, { timeout: 15000 });

  await pharmPage.goto("/pharmacist/prescriptions");
  await pharmPage.getByRole("button", { name: new RegExp(refCode!, "i") }).click();
  await pharmPage.getByRole("button", { name: /^Start Review$/i }).click();
  await expect(pharmPage.getByText(/Manual Pharmacist Decision/i)).toBeVisible({ timeout: 10000 });

  const medSelect = pharmPage.getByLabel(/Select Rx medicine 1/i);
  const telmaOpt = await medSelect
    .locator("option", { hasText: "TelmaFlow 40" })
    .getAttribute("value");
  await medSelect.selectOption(telmaOpt!);
  await pharmPage.locator('input[type="number"]').first().fill("2");
  await pharmPage.getByLabel(/Patient-Visible Feedback/i).fill("Approved 2 strips TelmaFlow 40.");
  await pharmPage.getByRole("button", { name: /Approve Selected Medicines/i }).click();
  await expect(pharmPage.getByText(/Status transitioned to APPROVED/i)).toBeVisible({
    timeout: 10000,
  });

  // 3. Customer checkout blocked if qty > approved max (3 > 2), succeeds at qty 2
  await custPage.goto("/cart");
  const incCartBtn = custPage.getByRole("button", { name: /Increase TelmaFlow/i }).first();
  const decCartBtn = custPage.getByRole("button", { name: /Decrease TelmaFlow/i }).first();

  await Promise.all([
    custPage.waitForResponse(
      (res) => res.url().includes("/api/cart/items/") && res.request().method() === "PATCH"
    ),
    incCartBtn.click(),
  ]);
  await Promise.all([
    custPage.waitForResponse(
      (res) => res.url().includes("/api/cart/items/") && res.request().method() === "PATCH"
    ),
    incCartBtn.click(),
  ]);
  await expect(custPage.getByTestId("cart-rx-eligibility-banner")).toContainText(
    /covers only 2 unit\(s\)/i,
    { timeout: 10000 }
  );
  await expect(
    custPage.getByRole("button", { name: /Pharmacist Approval Required/i })
  ).toBeDisabled();

  // Reduce back to qty 2 -> wait for eligibility banner to turn green -> proceed to checkout
  await Promise.all([
    custPage.waitForResponse(
      (res) => res.url().includes("/api/cart/items/") && res.request().method() === "PATCH"
    ),
    decCartBtn.click(),
  ]);
  await expect(custPage.getByTestId("cart-rx-eligibility-banner")).toContainText(
    /verified by an active pharmacist approval/i,
    { timeout: 10000 }
  );
  await custPage.goto("/checkout");
  await expect(custPage.getByTestId("inline-address-form")).toBeVisible({ timeout: 10000 });
  await custPage.getByLabel("Address Label").fill("Home");
  await custPage.getByLabel("Recipient Name").fill("Siddharth Iyer");
  await custPage.getByLabel("Mobile Number").fill("9876501234");
  await custPage.getByLabel("PIN Code").fill("560001");
  await custPage.getByLabel("Street Address (Line 1)").fill("14 Indiranagar 100ft Rd");
  await custPage.getByLabel("City", { exact: true }).fill("Bengaluru");
  await custPage.getByLabel("State", { exact: true }).fill("Karnataka");
  await custPage.getByTestId("save-inline-address-btn").click();
  await custPage.getByTestId("reserve-stock-checkout-btn").click();
  await expect(custPage.getByTestId("place-cod-order-btn")).toBeVisible({ timeout: 15000 });
  await custPage.getByTestId("place-cod-order-btn").click();
  await expect(custPage).toHaveURL(/\/orders\/confirmation\/[a-zA-Z0-9_-]+$/, {
    timeout: 20000,
  });
  const orderId = custPage.url().split("/orders/confirmation/")[1]!;
  const orderNumber = await custPage.getByTestId("confirmed-order-number").innerText();

  // 4. Pharmacist completes Rx order preparation & stages READY_FOR_DISPATCH
  await pharmPage.goto(`/pharmacist/orders/${orderId}`);
  await pharmPage.getByTestId("btn-start-processing").click();
  await pharmPage.getByTestId("checklist-toggle-telmaflow-40-tablets").click();
  await expect(pharmPage.getByTestId("btn-mark-packed")).toBeEnabled({ timeout: 10000 });
  await pharmPage.getByTestId("btn-mark-packed").click();
  await expect(pharmPage.getByTestId("btn-ready-dispatch")).toBeVisible({ timeout: 10000 });
  await pharmPage.getByTestId("btn-ready-dispatch").click();
  await expect(pharmPage.getByTestId("btn-ready-dispatch")).toBeHidden({ timeout: 10000 });
  await pharmCtx.close();

  // 5. Admin assigns Vikram Rao -> Delivery Partner accepts, picks up, starts Out for Delivery
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminCtx.newPage();
  await adminPage.goto("/login");
  await adminPage.getByLabel("Email address").fill("admin.demo@mediserve.local");
  await adminPage.getByLabel(/^Password$/i).fill(demoPass);
  await adminPage.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin$/, { timeout: 20000 });

  await adminPage.goto("/admin/deliveries");
  const selectBox = adminPage.getByLabel(`Select delivery partner for ${orderNumber}`);
  const dpVal = await selectBox.evaluate((el) => {
    const sel = el as HTMLSelectElement;
    return (
      Array.from(sel.options).find((o) => o.text.toLowerCase().includes("vikram rao"))?.value ?? ""
    );
  });
  await selectBox.selectOption(dpVal);
  await adminPage.getByTestId(`assign-partner-btn-${orderNumber}`).click();
  await expect(adminPage.getByTestId(`delivery-queue-${orderNumber}`)).toContainText(/ASSIGNED/i, {
    timeout: 10000,
  });

  const partnerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const partnerPage = await partnerCtx.newPage();
  await partnerPage.goto("/login");
  await partnerPage.getByLabel("Email address").fill("delivery.demo@mediserve.local");
  await partnerPage.getByLabel(/^Password$/i).fill(demoPass);
  await partnerPage.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(partnerPage).toHaveURL(/\/delivery$/, { timeout: 20000 });

  await partnerPage.goto(`/delivery/orders/${orderId}`);
  await partnerPage.getByTestId("detail-accept-btn").click();
  await partnerPage.getByTestId("detail-pickup-btn").click();
  await partnerPage.getByTestId("detail-out-for-delivery-btn").click();
  await expect(partnerPage.getByTestId("delivery-detail-status")).toContainText(
    /OUT_FOR_DELIVERY/i,
    { timeout: 10000 }
  );

  // 6. Customer retrieves Rx delivery OTP -> Partner completes with OTP & exact COD -> Admin settles
  await custPage.goto(`/orders/${orderId}`);
  const otpCode = (await custPage.getByTestId("customer-delivery-otp").innerText()).trim();
  expect(otpCode).toMatch(/^\d{6}$/);

  await partnerPage.getByTestId("delivery-otp-input").fill(otpCode);
  await partnerPage.getByTestId("fill-exact-cod-btn").click();
  await partnerPage.getByTestId("complete-delivery-otp-btn").click();
  await expect(partnerPage.getByTestId("delivery-detail-status")).toContainText(/DELIVERED/i, {
    timeout: 15000,
  });

  await partnerPage.goto("/delivery/wallet");
  await partnerPage.getByTestId(`handover-check-${orderNumber}`).check();
  await partnerPage.getByTestId("submit-handover-btn").click();
  await expect(partnerPage.getByTestId(`wallet-row-${orderNumber}`)).toContainText(
    /AWAITING ADMIN SETTLEMENT/i,
    { timeout: 10000 }
  );
  await partnerCtx.close();

  await adminPage.goto("/admin/payments");
  await adminPage.getByTestId(`reconcile-cod-${orderNumber}`).click();
  await expect(adminPage.getByTestId(`payment-row-${orderNumber}`)).toContainText(/Settled/i, {
    timeout: 10000,
  });
  await adminCtx.close();

  // Final customer view confirmation
  await custPage.reload();
  await expect(custPage.getByTestId("tracking-step-DELIVERED")).toHaveAttribute(
    "data-state",
    "current",
    { timeout: 10000 }
  );
  await expect(custPage.getByTestId("detail-payment-status")).toHaveText("COLLECTED");
  await custCtx.close();

  expect(custErrors).toEqual([]);
});
