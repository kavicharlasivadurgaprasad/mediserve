import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const ARTIFACT_DIR = "/home/rgukt/.gemini/antigravity/brain/5b2d0630-a815-4fa6-a43f-a5c0ccef7c11";
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;
const SEED_PASS = process.env.SEED_DEMO_PASSWORD ?? "MediServe@2026";

test("Patient & Employee Portals, Workspace Enforcement, Admin Staff Onboarding, Forced Password Change & Cross-Role Isolation", async ({
  browser,
}) => {
  test.setTimeout(540_000);
  fs.mkdirSync(SCRATCH_DIR, { recursive: true });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  const mainContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: `${SCRATCH_DIR}/portal-videos`, size: { width: 960, height: 540 } },
  });
  const page = await mainContext.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.text().includes("401")) {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  // 1. Public Homepage Login -> /portal, Get Started -> /register + Security Headers check
  const homeRes = await page.goto("/");
  expect(homeRes).toBeTruthy();
  const homeHeaders = homeRes!.headers();
  expect(homeHeaders["x-frame-options"]).toBe("DENY");
  expect(homeHeaders["x-content-type-options"]).toBe("nosniff");
  expect(homeHeaders["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(homeHeaders["permissions-policy"]).toContain("camera=()");
  expect(homeHeaders["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(homeHeaders["content-security-policy"]).toContain("object-src 'none'");
  expect(homeHeaders["strict-transport-security"]).toBeUndefined();

  await expect(page.getByRole("link", { name: /^Get Started$/i }).first()).toHaveAttribute(
    "href",
    "/register"
  );
  await page
    .getByRole("link", { name: /^Login$/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/portal$/, { timeout: 20000 });

  await expect(page.getByTestId("portal-card-patient")).toBeVisible();
  await expect(page.getByTestId("portal-card-employee")).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SCRATCH_DIR}/portal-selection-1440.png` });

  // 2. Patient Login view & Public Customer Registration -> /shop
  await page.getByTestId("patient-portal-login-link").click();
  await expect(page).toHaveURL(/\/login\?portal=patient$/);
  await expect(page.getByTestId("active-workspace-badge")).toContainText("Patient");
  await expect(page.getByRole("link", { name: /Create an account/i })).toBeVisible();
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SCRATCH_DIR}/login-patient-portal-1440.png` });

  await page.getByRole("link", { name: /Create an account/i }).click();
  await expect(page).toHaveURL(/\/register$/);

  const suffix = Date.now();
  const patientEmail = `portal.patient.${suffix}@mediserve.test`;
  const patientPass = "PatientSafe#2026";
  await page.getByLabel("Full name").fill("Rohan Deshmukh");
  await page.getByLabel("Email address").fill(patientEmail);
  await page.getByLabel(/^Password$/i).fill(patientPass);
  await page.getByLabel("Confirm password").fill(patientPass);
  await page.getByRole("button", { name: /Create account/i }).click();
  await expect(page).toHaveURL(/\/shop$/, { timeout: 20000 });
  await expect(page.getByText(/Rohan Deshmukh/i).first()).toBeVisible({ timeout: 10000 });

  // Patient blocked from employee dashboards
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/shop$/, { timeout: 20000 });
  await page.goto("/pharmacist");
  await expect(page).toHaveURL(/\/shop$/, { timeout: 20000 });
  await page.goto("/delivery");
  await expect(page).toHaveURL(/\/shop$/, { timeout: 20000 });

  // Patient signs out via navbar or test session cleared in separate contexts
  await mainContext.clearCookies();

  // 3. Employee Portal -> Three Workspace Cards -> Adapted Logins
  await page.goto("/portal");
  await page.getByTestId("employee-portal-enter-btn").click();
  await expect(page).toHaveURL(/\/portal\?view=employee$/);
  await expect(page.getByTestId("workspace-card-admin")).toBeVisible();
  await expect(page.getByTestId("workspace-card-pharmacist")).toBeVisible();
  await expect(page.getByTestId("workspace-card-delivery")).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SCRATCH_DIR}/portal-employee-workspaces-1440.png` });

  // Verify Pharmacist workspace UI hides public signup
  await page.getByTestId("workspace-login-pharmacist").click();
  await expect(page).toHaveURL(/\/login\?portal=employee&workspace=pharmacist$/);
  await expect(page.getByTestId("active-workspace-badge")).toContainText("Pharmacist");
  await expect(page.getByTestId("employee-provisioning-notice")).toBeVisible();
  await expect(page.getByRole("link", { name: /Create an account/i })).toHaveCount(0);
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SCRATCH_DIR}/login-pharmacist-workspace-1440.png` });

  // 4. Cross-workspace security denials
  // Patient cannot sign in inside Pharmacist workspace
  await page.getByLabel("Email address").fill(patientEmail);
  await page.getByLabel(/^Password$/i).fill(patientPass);
  await page.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(page.getByTestId("login-form-error")).toContainText(/not authorized/i, {
    timeout: 15000,
  });
  await expect(page).toHaveURL(/\/login\?portal=employee&workspace=pharmacist$/);

  // Pharmacist cannot sign in inside Administrator workspace
  await page.goto("/login?portal=employee&workspace=admin");
  await expect(page.getByRole("link", { name: /Create an account/i })).toHaveCount(0);
  await page.getByLabel("Email address").fill("pharmacist.demo@mediserve.local");
  await page.getByLabel(/^Password$/i).fill(SEED_PASS);
  await page.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(page.getByTestId("login-form-error")).toContainText(/Administrator Workspace/i, {
    timeout: 15000,
  });

  // Admin cannot sign in inside Patient Portal
  await page.goto("/login?portal=patient");
  await page.getByLabel("Email address").fill("admin.demo@mediserve.local");
  await page.getByLabel(/^Password$/i).fill(SEED_PASS);
  await page.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(page.getByTestId("login-form-error")).toContainText(/Patient Portal/i, {
    timeout: 15000,
  });

  // 5. Admin signs into Administrator Workspace -> provisions Pharmacist & Delivery Partner
  await page.goto("/login?portal=employee&workspace=admin");
  await page.getByLabel("Email address").fill("admin.demo@mediserve.local");
  await page.getByLabel(/^Password$/i).fill(SEED_PASS);
  await page.getByRole("button", { name: /^Sign in$/i }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 20000 });

  await page.getByRole("link", { name: /^Staff$/i }).click();
  await expect(page).toHaveURL(/\/admin\/staff$/);

  const newPharmEmail = `e2e.portal.pharm.${suffix}@mediserve.test`;
  const tempPharmPass = "TempPharmInit#2026";
  const finalPharmPass = "PharmPersonal#991";

  await page.getByLabel("Full Name").fill("Dr. Meera Kulkarni");
  await page.getByLabel("Staff Email").fill(newPharmEmail);
  await page.getByLabel("Operational Role").selectOption("PHARMACIST");
  await page.getByLabel(/Initial Password/i).fill(tempPharmPass);
  await expect(page.getByTestId("staff-is-active-checkbox")).toBeChecked();
  await expect(page.getByTestId("staff-must-change-password-checkbox")).toBeChecked();
  await page.getByTestId("admin-provision-staff-btn").click();
  await expect(page.getByTestId(`staff-row-${newPharmEmail}`)).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId(`staff-row-${newPharmEmail}`)).toContainText(
    /Password Init Pending/i
  );

  const newDelivEmail = `e2e.portal.deliv.${suffix}@mediserve.test`;
  const tempDelivPass = "TempCourierInit#2026";
  const finalDelivPass = "CourierPersonal#882";

  await page.getByLabel("Full Name").fill("Vikram Nair");
  await page.getByLabel("Staff Email").fill(newDelivEmail);
  await page.getByLabel("Operational Role").selectOption("DELIVERY_PARTNER");
  await page.getByLabel(/Initial Password/i).fill(tempDelivPass);
  await page.getByTestId("admin-provision-staff-btn").click();
  await expect(page.getByTestId(`staff-row-${newDelivEmail}`)).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SCRATCH_DIR}/admin-staff-onboarding-1440.png` });

  // 6. Newly provisioned Pharmacist logs in -> forced password setup -> lands on /pharmacist
  const pharmCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pharmPage = await pharmCtx.newPage();
  await pharmPage.goto("/login?portal=employee&workspace=pharmacist");
  await pharmPage.getByLabel("Email address").fill(newPharmEmail);
  await pharmPage.getByLabel(/^Password$/i).fill(tempPharmPass);
  await pharmPage.getByRole("button", { name: /^Sign in$/i }).click();

  await expect(pharmPage).toHaveURL(/\/change-password$/, { timeout: 20000 });
  await pharmPage.waitForTimeout(300);
  await pharmPage.screenshot({ path: `${SCRATCH_DIR}/forced-change-password-1440.png` });

  // Cannot bypass /change-password to /pharmacist before changing password
  await pharmPage.goto("/pharmacist");
  await expect(pharmPage).toHaveURL(/\/change-password$/);

  await pharmPage.locator("#current-password").fill(tempPharmPass);
  await pharmPage.locator("#new-password").fill(finalPharmPass);
  await pharmPage.locator("#confirm-new-password").fill(finalPharmPass);
  await pharmPage.getByTestId("submit-password-change-btn").click();

  await expect(pharmPage).toHaveURL(/\/pharmacist$/, { timeout: 20000 });
  await pharmCtx.close();

  // 7. Newly provisioned Delivery Partner logs in -> forced password setup -> lands on /delivery
  const delivCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const delivPage = await delivCtx.newPage();
  await delivPage.goto("/login?portal=employee&workspace=delivery");
  await delivPage.getByLabel("Email address").fill(newDelivEmail);
  await delivPage.getByLabel(/^Password$/i).fill(tempDelivPass);
  await delivPage.getByRole("button", { name: /^Sign in$/i }).click();

  await expect(delivPage).toHaveURL(/\/change-password$/, { timeout: 20000 });
  await delivPage.locator("#current-password").fill(tempDelivPass);
  await delivPage.locator("#new-password").fill(finalDelivPass);
  await delivPage.locator("#confirm-new-password").fill(finalDelivPass);
  await delivPage.getByTestId("submit-password-change-btn").click();

  await expect(delivPage).toHaveURL(/\/delivery$/, { timeout: 20000 });
  await delivCtx.close();

  const videoPath = await page.video()?.path();
  await mainContext.close();
  if (videoPath && fs.existsSync(videoPath)) {
    fs.copyFileSync(videoPath, path.join(ARTIFACT_DIR, "portal-auth-workflow.webm"));
  }

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("Portal gateway and workspace selection render cleanly at 390px mobile without horizontal overflow", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  fs.mkdirSync(SCRATCH_DIR, { recursive: true });

  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobileCtx.newPage();
  await mobilePage.goto("/portal");
  await expect(mobilePage.getByTestId("portal-card-patient")).toBeVisible();
  await expect(mobilePage.getByTestId("portal-card-employee")).toBeVisible();
  await mobilePage.waitForTimeout(750);
  await mobilePage.screenshot({ path: `${SCRATCH_DIR}/portal-selection-mobile-390.png` });
  const overflowPortal = await mobilePage.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(overflowPortal).toBe(false);

  await mobilePage.getByTestId("employee-portal-enter-btn").click();
  await expect(mobilePage.getByTestId("workspace-card-delivery")).toBeVisible();
  await mobilePage.waitForTimeout(750);
  await mobilePage.screenshot({ path: `${SCRATCH_DIR}/portal-employee-mobile-390.png` });
  const overflowEmp = await mobilePage.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(overflowEmp).toBe(false);
  await mobileCtx.close();
});
