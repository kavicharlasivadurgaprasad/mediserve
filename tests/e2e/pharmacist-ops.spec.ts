import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const ARTIFACT_DIR = "/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11";
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;

test("Pharmacist Operations Portal: role redirect, RBAC gate, overview metrics, COD fulfillment prep synced to customer tracking, inventory, alerts, notifications, and video walkthrough", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  fs.mkdirSync(SCRATCH_DIR, { recursive: true });

  // 1. Customer registers, checks RBAC denial on /pharmacist, and places a COD OTC order
  const customerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const customerPage = await customerCtx.newPage();

  const custEmail = `e2e.phops.${Date.now()}@mediserve.test`;
  const custPassword = "CarePassword#2026";
  await customerPage.goto("/register");
  await customerPage.getByLabel("Full name").fill("Meera Krishnan");
  await customerPage.getByLabel("Email address").fill(custEmail);
  await customerPage.getByLabel(/^Password$/i).fill(custPassword);
  await customerPage.getByLabel("Confirm password").fill(custPassword);
  await customerPage.getByRole("button", { name: /^Create Account$/i }).click();
  await expect(customerPage).toHaveURL(/\/shop$/, { timeout: 20000 });

  // Customer cannot visit /pharmacist or call /api/pharmacist/overview
  await customerPage.goto("/pharmacist");
  await expect(customerPage).toHaveURL(/\/shop$/, { timeout: 20000 });
  const apiDenyStatus = await customerPage.evaluate(async () => {
    const res = await fetch("/api/pharmacist/overview");
    return res.status;
  });
  expect(apiDenyStatus).toBe(403);

  // Add CalciWell OTC & place COD order
  await customerPage.goto("/medicines/calciwell-d3-60k-softgels");
  await customerPage
    .getByRole("button", { name: /Add to Cart/i })
    .first()
    .click();
  await expect(
    customerPage.getByRole("button", { name: /Increase quantity/i }).first()
  ).toBeVisible({
    timeout: 10000,
  });
  await customerPage.goto("/checkout");
  await customerPage.getByLabel("Address Label").fill("Home");
  await customerPage.getByLabel("Recipient Name").fill("Meera Krishnan");
  await customerPage.getByLabel("Mobile Number").fill("9876543210");
  await customerPage.getByLabel("PIN Code").fill("560001");
  await customerPage.getByLabel("Street Address (Line 1)").fill("12 MG Road");
  await customerPage.getByLabel("City", { exact: true }).fill("Bengaluru");
  await customerPage.getByLabel("State", { exact: true }).fill("Karnataka");
  await customerPage.getByTestId("save-inline-address-btn").click();
  await customerPage.getByTestId("reserve-stock-checkout-btn").click();
  await expect(customerPage.getByTestId("place-cod-order-btn")).toBeVisible({ timeout: 15000 });
  await customerPage.getByTestId("place-cod-order-btn").click();
  await expect(customerPage).toHaveURL(/\/orders\/confirmation\/[a-zA-Z0-9_-]+$/, {
    timeout: 20000,
  });
  const orderId = customerPage.url().split("/orders/confirmation/")[1]!;
  const orderNumber = await customerPage.getByTestId("confirmed-order-number").innerText();

  // Open customer tracking page so we verify live transition sync after pharmacist prep
  await customerPage.goto(`/orders/${orderId}`);
  await expect(customerPage.getByTestId("tracking-step-CONFIRMED")).toHaveAttribute(
    "data-state",
    "current"
  );

  // 2. Pharmacist signs in cleanly at /login (no callbackUrl) -> auto-redirected to /pharmacist, with video capture
  const pharmCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: {
      dir: `${SCRATCH_DIR}/videos`,
      size: { width: 1280, height: 720 },
    },
  });
  const pharmPage = await pharmCtx.newPage();
  const pageErrors: string[] = [];
  pharmPage.on("pageerror", (err) => pageErrors.push(err.message));

  await pharmPage.goto("/login");
  await pharmPage.getByLabel("Email address").fill("pharmacist.demo@mediserve.local");
  await pharmPage
    .getByLabel(/^Password$/i)
    .fill(process.env.SEED_DEMO_PASSWORD ?? "MediServe@2026");
  await pharmPage.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist$/, { timeout: 20000 });

  await expect(pharmPage.getByTestId("kpi-card-0")).toBeVisible();
  await pharmPage.waitForTimeout(350);
  await pharmPage.screenshot({ path: `${SCRATCH_DIR}/pharmacist-overview-1440.png` });

  // Open Orders queue -> locate customer's new COD order -> inspect & complete prep checklist -> Pack -> Ready for Dispatch
  await pharmPage.getByRole("link", { name: /^Orders$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist\/orders$/);
  await pharmPage.getByLabel("Search fulfillment orders").fill(orderNumber);
  await pharmPage.getByRole("button", { name: /^Search$/i }).click();
  await expect(pharmPage.getByTestId(`pharmacist-order-card-${orderNumber}`)).toBeVisible({
    timeout: 10000,
  });

  await pharmPage.getByTestId(`open-order-prep-${orderNumber}`).click();
  await expect(pharmPage).toHaveURL(new RegExp(`/pharmacist/orders/${orderId}$`));

  await pharmPage.getByTestId("btn-start-processing").click();
  await expect(pharmPage.getByTestId("btn-mark-packed")).toBeDisabled();

  await pharmPage.getByTestId("checklist-toggle-calciwell-d3-60k-softgels").click();
  await expect(pharmPage.getByTestId("btn-mark-packed")).toBeEnabled({ timeout: 10000 });

  await pharmPage.waitForTimeout(300);
  await pharmPage.screenshot({ path: `${SCRATCH_DIR}/pharmacist-orders-prep-1440.png` });

  await pharmPage.getByTestId("btn-mark-packed").click();
  await expect(pharmPage.getByTestId("btn-ready-dispatch")).toBeVisible({ timeout: 10000 });
  await pharmPage.getByTestId("btn-ready-dispatch").click();
  await expect(pharmPage.getByText(/Ready for Dispatch/i).first()).toBeVisible({ timeout: 10000 });

  // 3. Explore Prescriptions, Inventory + Batch Detail, Expiry Alerts, Notifications, Profile
  await pharmPage.getByRole("link", { name: /^Prescriptions$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist\/prescriptions$/);
  await pharmPage.waitForTimeout(300);
  await pharmPage.screenshot({ path: `${SCRATCH_DIR}/pharmacist-prescriptions-1440.png` });

  await pharmPage.getByRole("link", { name: /^Inventory$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist\/inventory$/);
  await expect(pharmPage.getByTestId("inventory-row-calciwell-d3-60k-softgels")).toBeVisible();
  await pharmPage.waitForTimeout(300);
  await pharmPage.screenshot({ path: `${SCRATCH_DIR}/pharmacist-inventory-1440.png` });

  await pharmPage.getByTestId("inspect-inventory-calciwell-d3-60k-softgels").click();
  await expect(pharmPage).toHaveURL(/\/pharmacist\/inventory\/calciwell-d3-60k-softgels$/);
  await expect(pharmPage.getByText(/FEFO Allocation Order/i)).toBeVisible();

  await pharmPage.getByRole("link", { name: /^Expiry Alerts$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist\/alerts$/);
  await expect(pharmPage.getByText(/Development Threshold Policy/i)).toBeVisible();

  await pharmPage.getByRole("link", { name: /^Notifications$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist\/notifications$/);
  const markAllBtn = pharmPage.getByTestId("mark-all-notifications-read-btn");
  if (await markAllBtn.isEnabled()) {
    await markAllBtn.click();
  }

  await pharmPage.getByRole("link", { name: /^Profile$/i }).click();
  await expect(pharmPage).toHaveURL(/\/pharmacist\/profile$/);
  await expect(
    pharmPage.locator("#main-content").getByText("PHARMACIST", { exact: true })
  ).toBeVisible();

  // Mobile 390px responsiveness check
  await pharmPage.goto("/pharmacist");
  await pharmPage.setViewportSize({ width: 390, height: 844 });
  await pharmPage.waitForTimeout(300);
  const overflow = await pharmPage.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  expect(overflow).toBe(false);
  await expect(pharmPage.getByTestId("mobile-pharmacist-nav-btn")).toBeVisible();
  await pharmPage.screenshot({ path: `${SCRATCH_DIR}/pharmacist-overview-390.png` });

  // 4. Customer refreshes /orders/[id] and verifies real DB READY_FOR_DISPATCH milestone synced!
  await customerPage.getByTestId("refresh-order-tracking-btn").click();
  await expect(customerPage.getByTestId("tracking-step-READY_FOR_DISPATCH")).toHaveAttribute(
    "data-state",
    "current",
    { timeout: 10000 }
  );

  const videoHandle = pharmPage.video();
  await pharmCtx.close();
  await customerCtx.close();

  if (videoHandle) {
    const rawVideo = await videoHandle.path();
    const targetVideo = path.join(ARTIFACT_DIR, "pharmacist-workflow.webm");
    fs.copyFileSync(rawVideo, targetVideo);
  }

  expect(pageErrors).toEqual([]);
});
