import { expect, test } from "@playwright/test";

const SCRATCH_DIR =
  "/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11/scratch";

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00, 0x02, 0x08, 0x06, 0x00, 0x00, 0x00, 0x72, 0xb6, 0x0d,
  0x24, 0x00, 0x00, 0x00, 0x12, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0xf8,
  0x0f, 0x04, 0x0c, 0x80, 0x04, 0x00, 0x13, 0xec, 0x01, 0xfd, 0x04, 0x81, 0xa8, 0x9a, 0x00, 0x00,
  0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

test("Customer uploads prescription, pharmacist approves TelmaFlow 40 (max 2), and cart Rx eligibility enforces qty bounds", async ({
  browser,
}) => {
  test.setTimeout(240_000);

  // 1. Register Customer A
  const customerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const customerPage = await customerCtx.newPage();
  const pageErrors: string[] = [];
  customerPage.on("pageerror", (err) => pageErrors.push(err.message));

  const email = `e2e.rx.${Date.now()}@mediserve.test`;
  const password = "CarePassword#2026";
  await customerPage.goto("/register");
  await customerPage.getByLabel("Full name").fill("Meera Nair");
  await customerPage.getByLabel("Email address").fill(email);
  await customerPage.getByLabel(/^Password$/i).fill(password);
  await customerPage.getByLabel("Confirm password").fill(password);
  await customerPage.getByRole("button", { name: /^Create Account$/i }).click();
  await expect(customerPage).toHaveURL(/\/shop$/, { timeout: 20000 });

  // Add Rx medicine TelmaFlow 40 (qty 2) to cart
  await customerPage.goto("/medicines/telmaflow-40-tablets");
  await customerPage
    .getByRole("button", { name: /Add to Cart/i })
    .first()
    .click();
  await customerPage
    .getByRole("button", { name: /Increase quantity/i })
    .first()
    .click();
  await expect(customerPage.getByText(/2/).first()).toBeVisible();

  // Verify /cart blocks checkout until prescription is uploaded and approved
  await customerPage.goto("/cart");
  await expect(customerPage.getByTestId("cart-rx-eligibility-banner")).toContainText(
    /Upload a prescription/i
  );
  await expect(
    customerPage.getByRole("button", { name: /Pharmacist Approval Required/i })
  ).toBeDisabled();

  // 2. Customer uploads synthetic PNG prescription via /prescriptions
  await customerPage.goto("/prescriptions");
  await customerPage.getByLabel("Prescribing Clinician Name").fill("Dr. Arvind Kulkarni");
  await customerPage
    .getByLabel("Upload prescription file")
    .setInputFiles({ name: "synthetic-rx.png", mimeType: "image/png", buffer: VALID_PNG_BYTES });
  await customerPage.getByRole("button", { name: /Submit Prescription/i }).click();

  await expect(customerPage.getByText(/Pending Review/i).first()).toBeVisible({ timeout: 15000 });
  const refCode = (
    await customerPage.locator('[data-testid^="rx-card-"]').first().getAttribute("data-testid")
  )?.replace("rx-card-", "");
  expect(refCode).toBeTruthy();

  await customerPage.waitForTimeout(300);
  await customerPage.screenshot({ path: `${SCRATCH_DIR}/rx-customer-upload-1440.png` });

  // Verify unauthorized customer cannot view /pharmacist
  await customerPage.goto("/pharmacist");
  await expect(customerPage).toHaveURL(/\/shop$/);

  // 3. Seeded Pharmacist signs in at /login?callbackUrl=/pharmacist and manually approves
  const pharmCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pharmPage = await pharmCtx.newPage();

  await pharmPage.goto("/pharmacist");
  await expect(pharmPage).toHaveURL(/\/login\?callbackUrl=%2Fpharmacist$/);
  await pharmPage.getByLabel("Email address").fill("pharmacist.demo@mediserve.local");
  await pharmPage
    .getByLabel(/^Password$/i)
    .fill(process.env.SEED_DEMO_PASSWORD ?? "MediServe@2026");
  await pharmPage.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist$/, { timeout: 20000 });
  await pharmPage.getByRole("link", { name: /^Prescriptions$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist\/prescriptions$/);

  await pharmPage.getByRole("button", { name: new RegExp(refCode!, "i") }).click();
  await pharmPage.getByRole("button", { name: /^Start Review$/i }).click();
  await expect(pharmPage.getByText(/Manual Pharmacist Decision/i)).toBeVisible({ timeout: 10000 });

  // Select TelmaFlow 40 and set Max Qty = 2
  const medSelect = pharmPage.getByLabel(/Select Rx medicine 1/i);
  const telmaOption = await medSelect
    .locator("option", { hasText: "TelmaFlow 40" })
    .getAttribute("value");
  expect(telmaOption).toBeTruthy();
  await medSelect.selectOption(telmaOption!);
  await pharmPage.locator('input[type="number"]').first().fill("2");
  await pharmPage.getByLabel(/Patient-Visible Feedback/i).fill("Verified 2 strips TelmaFlow 40.");

  await pharmPage.waitForTimeout(300);
  await pharmPage.screenshot({ path: `${SCRATCH_DIR}/rx-pharmacist-review-1440.png` });

  await pharmPage.getByRole("button", { name: /Approve Selected Medicines/i }).click();
  await expect(pharmPage.getByText(/Status transitioned to APPROVED/i)).toBeVisible({
    timeout: 10000,
  });

  // 4. Customer refreshes /prescriptions and verifies APPROVED status + Approved Scope
  await customerPage.goto("/prescriptions");
  await expect(customerPage.getByText(/Approved/i).first()).toBeVisible();
  await expect(customerPage.getByText(/Max 2/i).first()).toBeVisible();

  // 5. Customer /cart now eligible at qty 2 -> /checkout shows verified gate
  await customerPage.goto("/cart");
  await expect(customerPage.getByTestId("cart-rx-eligibility-banner")).toContainText(
    /verified by an active pharmacist approval/i,
    { timeout: 10000 }
  );
  await expect(
    customerPage.getByRole("link", { name: /Continue to Checkout Review/i })
  ).toBeVisible({ timeout: 10000 });
  await customerPage.waitForTimeout(300);
  await customerPage.screenshot({ path: `${SCRATCH_DIR}/rx-cart-eligible-1440.png` });

  await customerPage.goto("/checkout");
  await expect(customerPage.getByTestId("checkout-rx-gate-panel")).toContainText(/Approved/i);

  // 6. Increasing cart quantity beyond Max 2 immediately revalidates & blocks checkout
  await customerPage.goto("/cart");
  await customerPage
    .getByRole("button", { name: /^Increase /i })
    .first()
    .click();
  await expect(customerPage.getByTestId("cart-rx-eligibility-banner")).toContainText(
    /exceeds your pharmacist-approved prescription limit/i,
    { timeout: 10000 }
  );
  await expect(
    customerPage.getByRole("button", { name: /Pharmacist Approval Required/i })
  ).toBeDisabled();
  await customerPage.waitForTimeout(300);
  await customerPage.screenshot({ path: `${SCRATCH_DIR}/rx-cart-excess-blocked-1440.png` });

  await customerCtx.close();
  await pharmCtx.close();
  expect(pageErrors).toEqual([]);
});
