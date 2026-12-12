import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const ARTIFACT_DIR = "/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11";
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;

test("Delivery Partner 4-role integration: RBAC gate, availability, accept, pharmacy pickup, Out for Delivery, Customer OTP regeneration, OTP+COD verification, wallet handover, Admin settlement, and mobile responsiveness", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  fs.mkdirSync(SCRATCH_DIR, { recursive: true });
  const demoPass = process.env.SEED_DEMO_PASSWORD ?? "MediServe@2026";

  // 1. Customer registers, checks /delivery RBAC denial, and places a real COD order
  const custCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const custPage = await custCtx.newPage();
  const custErrors: string[] = [];
  custPage.on("pageerror", (err) => custErrors.push(err.message));

  const custEmail = `e2e.dp.cust.${Date.now()}@mediserve.test`;
  await custPage.goto("/register");
  await custPage.getByLabel("Full name").fill("Ananya Krishnan");
  await custPage.getByLabel("Email address").fill(custEmail);
  await custPage.getByLabel(/^Password$/i).fill("CarePassword#2026");
  await custPage.getByLabel("Confirm password").fill("CarePassword#2026");
  await custPage.getByRole("button", { name: /^Create Account$/i }).click();
  await expect(custPage).toHaveURL(/\/shop$/, { timeout: 20000 });

  // Customer cannot enter /delivery or /api/delivery/overview
  await custPage.goto("/delivery");
  await expect(custPage).toHaveURL(/\/shop$/, { timeout: 20000 });
  const deniedApiStatus = await custPage.evaluate(async () => {
    const res = await fetch("/api/delivery/overview");
    return res.status;
  });
  expect(deniedApiStatus).toBe(403);

  // Place OTC COD order
  await custPage.goto("/medicines/calciwell-d3-60k-softgels");
  await custPage
    .getByRole("button", { name: /Add to Cart/i })
    .first()
    .click();
  await expect(custPage.getByRole("button", { name: /Increase quantity/i }).first()).toBeVisible({
    timeout: 10000,
  });

  await custPage.goto("/checkout");
  await expect(custPage.getByTestId("inline-address-form")).toBeVisible({ timeout: 10000 });
  await custPage.getByLabel("Address Label").fill("Home");
  await custPage.getByLabel("Recipient Name").fill("Ananya Krishnan");
  await custPage.getByLabel("Mobile Number").fill("9876543210");
  await custPage.getByLabel("PIN Code").fill("500081");
  await custPage.getByLabel("Street Address (Line 1)").fill("42 Hitech City Main Road");
  await custPage.getByLabel("City", { exact: true }).fill("Hyderabad");
  await custPage.getByLabel("State", { exact: true }).fill("Telangana");
  await custPage.getByTestId("save-inline-address-btn").click();
  await expect(custPage.getByTestId("inline-address-form")).not.toBeVisible({ timeout: 10000 });

  await custPage.getByTestId("reserve-stock-checkout-btn").click();
  await expect(custPage.getByTestId("place-cod-order-btn")).toBeVisible({ timeout: 15000 });
  await custPage.getByTestId("place-cod-order-btn").click();
  await expect(custPage).toHaveURL(/\/orders\/confirmation\/[a-zA-Z0-9_-]+$/, {
    timeout: 20000,
  });
  const orderId = custPage.url().split("/orders/confirmation/")[1]!;
  const orderNumber = await custPage.getByTestId("confirmed-order-number").innerText();

  // 2. Pharmacist processes, completes checklist, packs, and marks READY_FOR_DISPATCH
  const pharmCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pharmPage = await pharmCtx.newPage();
  await pharmPage.goto("/login");
  await pharmPage.getByLabel("Email address").fill("pharmacist.demo@mediserve.local");
  await pharmPage.getByLabel(/^Password$/i).fill(demoPass);
  await pharmPage.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist$/, { timeout: 20000 });

  await pharmPage.goto(`/pharmacist/orders/${orderId}`);
  await pharmPage.getByTestId("btn-start-processing").click();
  await pharmPage.getByTestId("checklist-toggle-calciwell-d3-60k-softgels").click();
  await expect(pharmPage.getByTestId("btn-mark-packed")).toBeEnabled({ timeout: 10000 });
  await pharmPage.getByTestId("btn-mark-packed").click();
  await expect(pharmPage.getByTestId("btn-ready-dispatch")).toBeVisible({ timeout: 10000 });
  await pharmPage.getByTestId("btn-ready-dispatch").click();
  await expect(pharmPage.getByTestId("btn-ready-dispatch")).toBeHidden({ timeout: 10000 });
  await pharmCtx.close();

  // 3. Administrator assigns the demo Delivery Partner on Dispatch Board
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminCtx.newPage();
  await adminPage.goto("/login");
  await adminPage.getByLabel("Email address").fill("admin.demo@mediserve.local");
  await adminPage.getByLabel(/^Password$/i).fill(demoPass);
  await adminPage.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin$/, { timeout: 20000 });

  await adminPage.goto("/admin/deliveries");
  const queueCard = adminPage.getByTestId(`delivery-queue-${orderNumber}`);
  await expect(queueCard).toBeVisible({ timeout: 15000 });
  const selectBox = adminPage.getByLabel(`Select delivery partner for ${orderNumber}`);
  const demoOptionValue = await selectBox.evaluate((el) => {
    const sel = el as HTMLSelectElement;
    const match = Array.from(sel.options).find((o) =>
      o.text.toLowerCase().includes("vikram rao")
    );
    return match?.value ?? sel.options[1]?.value ?? "";
  });
  await selectBox.selectOption(demoOptionValue);
  await adminPage.getByTestId(`assign-partner-btn-${orderNumber}`).click();
  await expect(queueCard).toContainText(/ASSIGNED/i, { timeout: 10000 });

  // 4. Delivery Partner signs in -> auto-redirects to /delivery (full video recording)
  const partnerCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: {
      dir: `${SCRATCH_DIR}/delivery-videos`,
      size: { width: 1280, height: 720 },
    },
  });
  const partnerPage = await partnerCtx.newPage();
  const partnerErrors: string[] = [];
  partnerPage.on("pageerror", (err) => partnerErrors.push(err.message));

  await partnerPage.goto("/login");
  await partnerPage.getByLabel("Email address").fill("delivery.demo@mediserve.local");
  await partnerPage.getByLabel(/^Password$/i).fill(demoPass);
  await partnerPage.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(partnerPage).toHaveURL(/\/delivery$/, { timeout: 20000 });

  // Toggle shift availability BUSY -> AVAILABLE
  await partnerPage.getByTestId("availability-BUSY").click();
  await expect(partnerPage.getByTestId("delivery-shell-availability")).toContainText(/Busy/i, {
    timeout: 10000,
  });
  await partnerPage.getByTestId("availability-AVAILABLE").click();
  await expect(partnerPage.getByTestId("delivery-shell-availability")).toContainText(/Available/i, {
    timeout: 10000,
  });
  await partnerPage.waitForTimeout(300);
  await partnerPage.screenshot({ path: `${SCRATCH_DIR}/delivery-overview-1440.png` });

  // Open Assigned Queue -> Accept -> Open detail -> Confirm Pickup -> Start Out for Delivery
  await partnerPage
    .getByRole("navigation", { name: /Delivery partner navigation/i })
    .getByRole("link", { name: /Assigned Queue/i })
    .click();
  await expect(partnerPage).toHaveURL(/\/delivery\/assigned$/);
  await expect(partnerPage.getByTestId(`task-card-${orderNumber}`)).toBeVisible({ timeout: 10000 });
  await partnerPage.getByTestId(`accept-btn-${orderNumber}`).click();

  await partnerPage
    .getByRole("navigation", { name: /Delivery partner navigation/i })
    .getByRole("link", { name: /Active Route/i })
    .click();
  await expect(partnerPage).toHaveURL(/\/delivery\/active$/);
  await partnerPage.getByTestId(`open-order-${orderNumber}`).click();
  await expect(partnerPage).toHaveURL(new RegExp(`/delivery/orders/${orderId}$`));

  await partnerPage.getByTestId("detail-pickup-btn").click();
  await expect(partnerPage.getByTestId("delivery-detail-status")).toContainText(/PICKED_UP/i, {
    timeout: 10000,
  });

  await partnerPage.getByTestId("detail-out-for-delivery-btn").click();
  await expect(partnerPage.getByTestId("delivery-detail-status")).toContainText(
    /OUT_FOR_DELIVERY/i,
    { timeout: 10000 }
  );
  await expect(partnerPage.getByTestId("otp-completion-panel")).toBeVisible();
  await partnerPage.waitForTimeout(300);
  await partnerPage.screenshot({ path: `${SCRATCH_DIR}/delivery-order-detail-1440.png` });

  // 5. Customer views Out for Delivery + live Doorstep OTP & tests Regenerate OTP
  await custPage.goto(`/orders/${orderId}`);
  await expect(custPage.getByTestId("tracking-step-OUT_FOR_DELIVERY")).toHaveAttribute(
    "data-state",
    "current",
    { timeout: 15000 }
  );
  await expect(custPage.getByTestId("customer-delivery-otp-card")).toBeVisible();
  const initialOtp = (await custPage.getByTestId("customer-delivery-otp").innerText()).trim();
  expect(initialOtp).toMatch(/^\d{6}$/);

  await custPage.getByTestId("regenerate-delivery-otp-btn").click();
  await expect(custPage.getByTestId("regenerate-delivery-otp-btn")).toContainText(
    /^Regenerate OTP$/i,
    { timeout: 10000 }
  );
  await expect
    .poll(async () => (await custPage.getByTestId("customer-delivery-otp").innerText()).trim(), {
      timeout: 10000,
    })
    .not.toBe(initialOtp);
  const activeOtp = (await custPage.getByTestId("customer-delivery-otp").innerText()).trim();
  expect(activeOtp).toMatch(/^\d{6}$/);
  await custPage.screenshot({ path: `${SCRATCH_DIR}/customer-order-otp-1440.png` });

  // 6. Delivery Partner rejects wrong OTP, then verifies exact Customer OTP & exact COD
  const wrongOtp = activeOtp === "000001" ? "000002" : "000001";
  await partnerPage.getByTestId("delivery-otp-input").fill(wrongOtp);
  await partnerPage.getByTestId("fill-exact-cod-btn").click();
  await partnerPage.getByTestId("complete-delivery-otp-btn").click();
  await expect(partnerPage.getByTestId("delivery-detail-status")).toContainText(
    /OUT_FOR_DELIVERY/i,
    { timeout: 10000 }
  );

  await partnerPage.getByTestId("delivery-otp-input").fill(activeOtp);
  await partnerPage.getByTestId("complete-delivery-otp-btn").click();
  await expect(partnerPage.getByTestId("delivery-detail-status")).toContainText(/DELIVERED/i, {
    timeout: 15000,
  });
  await expect(partnerPage.getByTestId("delivery-detail-payment")).toContainText(/COD COLLECTED/i);

  // 7. Partner COD Cash Wallet -> Handover submission -> History, Settlements, Notifications, Profile
  await partnerPage
    .getByRole("navigation", { name: /Delivery partner navigation/i })
    .getByRole("link", { name: /COD Wallet/i })
    .click();
  await expect(partnerPage).toHaveURL(/\/delivery\/wallet$/);
  await expect(partnerPage.getByTestId(`handover-check-${orderNumber}`)).toBeVisible({
    timeout: 10000,
  });
  await partnerPage.getByTestId(`handover-check-${orderNumber}`).check();
  await partnerPage.getByTestId("submit-handover-btn").click();
  await expect(partnerPage.getByTestId(`wallet-row-${orderNumber}`)).toContainText(
    /AWAITING ADMIN SETTLEMENT/i,
    { timeout: 10000 }
  );
  await partnerPage.waitForTimeout(300);
  await partnerPage.screenshot({ path: `${SCRATCH_DIR}/delivery-wallet-1440.png` });

  // 8. Admin settles handover in /admin/payments
  await adminPage.goto("/admin/payments");
  await expect(adminPage.getByTestId(`payment-row-${orderNumber}`)).toBeVisible({ timeout: 10000 });
  await adminPage.getByTestId(`reconcile-cod-${orderNumber}`).click();
  await expect(adminPage.getByTestId(`payment-row-${orderNumber}`)).toContainText(/Settled/i, {
    timeout: 10000,
  });
  await adminCtx.close();

  // Verify Partner Settlements, History, Notifications & Profile show live updated state
  await partnerPage
    .getByRole("navigation", { name: /Delivery partner navigation/i })
    .getByRole("link", { name: /Settlements/i })
    .click();
  await expect(partnerPage).toHaveURL(/\/delivery\/settlements$/);
  await expect(partnerPage.getByTestId(`wallet-row-${orderNumber}`)).toContainText(/SETTLED/i, {
    timeout: 10000,
  });

  await partnerPage
    .getByRole("navigation", { name: /Delivery partner navigation/i })
    .getByRole("link", { name: /Delivery History/i })
    .click();
  await expect(partnerPage).toHaveURL(/\/delivery\/history$/);
  await expect(partnerPage.getByText(orderNumber)).toBeVisible({ timeout: 10000 });

  await partnerPage
    .getByRole("navigation", { name: /Delivery partner navigation/i })
    .getByRole("link", { name: /^Notifications/i })
    .click();
  await expect(partnerPage).toHaveURL(/\/delivery\/notifications$/);

  await partnerPage
    .getByRole("navigation", { name: /Delivery partner navigation/i })
    .getByRole("link", { name: /Partner Profile/i })
    .click();
  await expect(partnerPage).toHaveURL(/\/delivery\/profile$/);

  // Mobile 390px responsiveness + bottom nav check
  await partnerPage.setViewportSize({ width: 390, height: 844 });
  await partnerPage.goto("/delivery");
  await partnerPage.waitForTimeout(350);
  const overviewOverflow = await partnerPage.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  expect(overviewOverflow).toBe(false);
  await expect(
    partnerPage.getByRole("navigation", { name: /Mobile courier navigation/i })
  ).toBeVisible();
  await partnerPage.screenshot({ path: `${SCRATCH_DIR}/delivery-overview-390.png` });

  await partnerPage.goto(`/delivery/orders/${orderId}`);
  await partnerPage.waitForTimeout(300);
  const detailOverflow = await partnerPage.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  expect(detailOverflow).toBe(false);
  await partnerPage.screenshot({ path: `${SCRATCH_DIR}/delivery-detail-390.png` });

  const videoHandle = partnerPage.video();
  await partnerCtx.close();
  if (videoHandle) {
    const rawVideo = await videoHandle.path();
    fs.copyFileSync(rawVideo, path.join(ARTIFACT_DIR, "delivery-workflow.webm"));
  }

  // 9. Customer sees DELIVERED + COLLECTED cleanly
  await custPage.reload();
  await expect(custPage.getByTestId("tracking-step-DELIVERED")).toHaveAttribute(
    "data-state",
    "current",
    { timeout: 10000 }
  );
  await expect(custPage.getByTestId("detail-payment-status")).toHaveText("COLLECTED");
  await custCtx.close();

  expect(custErrors).toEqual([]);
  expect(partnerErrors).toEqual([]);
});
