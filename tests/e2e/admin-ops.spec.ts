import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const ARTIFACT_DIR = "/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11";
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;

test("Administrator Dashboard: role redirect, RBAC gates, analytics, customer/staff/catalogue/inventory/delivery/COD workflows, mobile responsiveness, and screen recording", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  fs.mkdirSync(SCRATCH_DIR, { recursive: true });

  // 1. Customer cannot reach /admin or /api/admin/overview
  const custCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const custPage = await custCtx.newPage();
  const custEmail = `e2e.adm.cust.${Date.now()}@mediserve.test`;
  await custPage.goto("/register");
  await custPage.getByLabel("Full name").fill("Aarav Patel");
  await custPage.getByLabel("Email address").fill(custEmail);
  await custPage.getByLabel(/^Password$/i).fill("CarePassword#2026");
  await custPage.getByLabel("Confirm password").fill("CarePassword#2026");
  await custPage.getByRole("button", { name: /^Create Account$/i }).click();
  await expect(custPage).toHaveURL(/\/shop$/, { timeout: 20000 });

  await custPage.goto("/admin");
  await expect(custPage).toHaveURL(/\/shop$/, { timeout: 20000 });
  const deniedAdminApi = await custPage.evaluate(async () => {
    const res = await fetch("/api/admin/overview");
    return res.status;
  });
  expect(deniedAdminApi).toBe(403);
  await custCtx.close();

  // 2. Administrator signs in -> lands automatically on /admin (video recorded)
  const adminCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: {
      dir: `${SCRATCH_DIR}/admin-videos`,
      size: { width: 1280, height: 720 },
    },
  });
  const adminPage = await adminCtx.newPage();
  const pageErrors: string[] = [];
  adminPage.on("pageerror", (err) => pageErrors.push(err.message));

  await adminPage.goto("/login");
  await adminPage.getByLabel("Email address").fill("admin.demo@mediserve.local");
  await adminPage
    .getByLabel(/^Password$/i)
    .fill(process.env.SEED_DEMO_PASSWORD ?? "MediServe@2026");
  await adminPage.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin$/, { timeout: 20000 });

  await expect(adminPage.getByTestId("admin-kpi-customers")).toBeVisible();
  await expect(adminPage.getByTestId("admin-kpi-cod-collected")).toBeVisible();
  await adminPage.waitForTimeout(350);
  await adminPage.screenshot({ path: `${SCRATCH_DIR}/admin-overview-1440.png` });

  // Customers page
  await adminPage.getByRole("link", { name: /^Customers$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/customers$/);
  await expect(adminPage.getByTestId(`admin-customer-row-${custEmail}`)).toBeVisible({
    timeout: 10000,
  });

  // Staff provisioning & directory
  await adminPage.getByRole("link", { name: /^Staff$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/staff$/);
  const newStaffEmail = `e2e.dp.${Date.now()}@mediserve.test`;
  await adminPage.getByLabel("Full Name").fill("E2E Courier Staff");
  await adminPage.getByLabel("Staff Email").fill(newStaffEmail);
  await adminPage.getByLabel("Operational Role").selectOption("DELIVERY_PARTNER");
  await adminPage.getByLabel(/Initial Password/i).fill("PartnerPass#2026");
  await adminPage.getByTestId("admin-provision-staff-btn").click();
  await expect(adminPage.getByTestId(`staff-row-${newStaffEmail}`)).toBeVisible({ timeout: 10000 });

  // Medicines & Categories
  await adminPage.getByRole("link", { name: /^Medicines$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/medicines$/);
  await adminPage.waitForTimeout(250);
  await adminPage.screenshot({ path: `${SCRATCH_DIR}/admin-medicines-1440.png` });

  await adminPage.getByRole("link", { name: /^Categories$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/categories$/);

  // Inventory + Movement Ledger
  await adminPage.getByRole("link", { name: /^Inventory$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/inventory$/);
  await adminPage.waitForTimeout(250);
  await adminPage.screenshot({ path: `${SCRATCH_DIR}/admin-inventory-1440.png` });

  // Orders + Deliveries + COD Payments
  await adminPage.getByRole("link", { name: /^Orders$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/orders$/);

  await adminPage.getByRole("link", { name: /^Deliveries$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/deliveries$/);

  await adminPage.getByRole("link", { name: /^COD Payments$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/payments$/);
  await adminPage.waitForTimeout(250);
  await adminPage.screenshot({ path: `${SCRATCH_DIR}/admin-payments-1440.png` });

  // Analytics, Rx Oversight, Notifications, Audit Logs, Settings, Profile
  await adminPage.getByRole("link", { name: /^Analytics$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/analytics$/);
  await expect(adminPage.getByTestId("export-analytics-csv-link")).toBeVisible();

  await adminPage.getByRole("link", { name: /^Rx Oversight$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/prescriptions$/);
  await expect(adminPage.getByText(/Separation of Clinical Authority/i)).toBeVisible();

  await adminPage
    .getByRole("navigation", { name: /Administrator navigation/i })
    .getByRole("link", { name: /^Notifications/i })
    .click();
  await expect(adminPage).toHaveURL(/\/admin\/notifications$/);

  await adminPage.getByRole("link", { name: /^Audit Logs$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/audit-logs$/);
  await expect(adminPage.getByText(/Read-Only Immutable Ledger/i)).toBeVisible();

  await adminPage.getByRole("link", { name: /^Settings$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/settings$/);
  await expect(adminPage.getByTestId("save-platform-settings-btn")).toBeVisible();

  await adminPage.getByRole("link", { name: /^Profile$/i }).click();
  await expect(adminPage).toHaveURL(/\/admin\/profile$/);

  // Mobile 390px responsiveness check
  await adminPage.goto("/admin");
  await adminPage.setViewportSize({ width: 390, height: 844 });
  await adminPage.waitForTimeout(300);
  const mobileOverflow = await adminPage.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  expect(mobileOverflow).toBe(false);
  await expect(adminPage.getByTestId("mobile-admin-nav-btn")).toBeVisible();
  await adminPage.screenshot({ path: `${SCRATCH_DIR}/admin-overview-390.png` });

  const videoHandle = adminPage.video();
  await adminCtx.close();

  if (videoHandle) {
    const rawVideo = await videoHandle.path();
    const targetVideo = path.join(ARTIFACT_DIR, "admin-workflow.webm");
    fs.copyFileSync(rawVideo, targetVideo);
  }

  expect(pageErrors).toEqual([]);
});
