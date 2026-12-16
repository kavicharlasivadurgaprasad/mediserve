import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import pg from "pg";

const BASE_URL = process.env.PERF_BASE_URL ?? "http://127.0.0.1:3130";
const SEED_PASS = process.env.DEMO_ADMIN_PASSWORD;
if (!SEED_PASS) {
  console.error("DEMO_ADMIN_PASSWORD environment variable is required to run perf-measure.");
  process.exit(1);
}
const OUT_FILE = process.argv[2] ?? "/tmp/mediserve-perf-report.json";

function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

async function measureRoute(page, client, routePath, opts = {}) {
  const requests = [];
  const onResponse = async (res) => {
    try {
      const headers = res.headers();
      const url = res.url();
      const type = res.request().resourceType();
      const lenHeader = Number(headers["content-length"] ?? "0");
      requests.push({
        url,
        type,
        status: res.status(),
        contentLength: Number.isFinite(lenHeader) ? lenHeader : 0,
      });
    } catch {
      // Ignore canceled requests
    }
  };

  page.on("response", onResponse);

  await page.addInitScript(() => {
    window.__perfMetrics = {
      lcp: 0,
      cls: 0,
      longTasksCount: 0,
      longTaskTotalMs: 0,
      maxLongTaskMs: 0,
    };
    try {
      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) window.__perfMetrics.lcp = last.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });

      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) {
            window.__perfMetrics.cls += entry.value;
          }
        }
      }).observe({ type: "layout-shift", buffered: true });

      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__perfMetrics.longTasksCount += 1;
          window.__perfMetrics.longTaskTotalMs += entry.duration;
          window.__perfMetrics.maxLongTaskMs = Math.max(
            window.__perfMetrics.maxLongTaskMs,
            entry.duration
          );
        }
      }).observe({ type: "longtask", buffered: true });
    } catch {
      // Older observer types optional
    }
  });

  const navStart = performance.now();
  await page.goto(`${BASE_URL}${routePath}`, { waitUntil: "load", timeout: 45_000 });
  await page.waitForTimeout(opts.settleMs ?? 1200);
  const wallLoadMs = Math.round(performance.now() - navStart);

  // Measure laboratory click-to-paint interaction responsiveness
  const interactionMs = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const start = performance.now();
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(performance.now() - start))
        );
      })
  );

  // Measure 3D/animation rAF cadence over ~1.5s if requested
  let fpsStats = null;
  if (opts.measureFps) {
    fpsStats = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const deltas = [];
          let last = performance.now();
          let frames = 0;
          const tick = (now) => {
            deltas.push(now - last);
            last = now;
            frames += 1;
            if (frames >= 45) {
              const sorted = [...deltas].sort((a, b) => a - b);
              const avgMs = deltas.reduce((s, v) => s + v, 0) / deltas.length;
              const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
              resolve({
                frames,
                avgFrameMs: Number(avgMs.toFixed(2)),
                p95FrameMs: Number(p95Ms.toFixed(2)),
                estimatedFps: Number((1000 / Math.max(1, avgMs)).toFixed(1)),
              });
            } else {
              requestAnimationFrame(tick);
            }
          };
          requestAnimationFrame(tick);
        })
    );
  }

  const navTiming = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const paints = performance.getEntriesByType("paint");
    const fcp = paints.find((p) => p.name === "first-contentful-paint");
    const resources = performance.getEntriesByType("resource");
    const scriptTransfer = resources
      .filter((r) => r.initiatorType === "script")
      .reduce((sum, r) => sum + (r.transferSize || 0), 0);
    const scriptDecoded = resources
      .filter((r) => r.initiatorType === "script")
      .reduce((sum, r) => sum + (r.decodedBodySize || 0), 0);
    const imageTransfer = resources
      .filter((r) => r.initiatorType === "img")
      .reduce((sum, r) => sum + (r.transferSize || 0), 0);
    const totalTransfer =
      (nav?.transferSize ?? 0) + resources.reduce((sum, r) => sum + (r.transferSize || 0), 0);

    return {
      ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      loadEventMs: nav ? Math.round(nav.loadEventEnd) : null,
      fcpMs: fcp ? Math.round(fcp.startTime) : null,
      lcpMs: Math.round(window.__perfMetrics.lcp),
      cls: Number(window.__perfMetrics.cls.toFixed(4)),
      longTasksCount: window.__perfMetrics.longTasksCount,
      longTaskTotalMs: Math.round(window.__perfMetrics.longTaskTotalMs),
      maxLongTaskMs: Math.round(window.__perfMetrics.maxLongTaskMs),
      resourceCount: resources.length + 1,
      totalTransferKB: Number((totalTransfer / 1024).toFixed(1)),
      scriptTransferKB: Number((scriptTransfer / 1024).toFixed(1)),
      scriptDecodedKB: Number((scriptDecoded / 1024).toFixed(1)),
      imageTransferKB: Number((imageTransfer / 1024).toFixed(1)),
      loadedThreeChunk: resources.some((r) => /three|webgl|hero-3d/i.test(r.name)),
    };
  });

  const cdpMetrics = await client.send("Performance.getMetrics");
  const metricMap = Object.fromEntries(cdpMetrics.metrics.map((m) => [m.name, m.value]));

  page.off("response", onResponse);

  return {
    route: routePath,
    wallLoadMs,
    interactionRafMs: Number(interactionMs.toFixed(2)),
    ...navTiming,
    jsHeapUsedMB: Number(((metricMap.JSHeapUsedSize ?? 0) / (1024 * 1024)).toFixed(2)),
    domNodes: metricMap.Nodes ?? null,
    recalcStyleCount: metricMap.RecalcStyleCount ?? null,
    layoutCount: metricMap.LayoutCount ?? null,
    fpsStats,
  };
}

async function signInAs(browser, email, password, workspace) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");

  await page.goto(
    `${BASE_URL}/login?portal=employee&workspace=${workspace}`.replace("workspace=patient", ""),
    {
      waitUntil: "domcontentloaded",
    }
  );
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel(/^Password$/i).fill(password);
  await page.getByRole("button", { name: /^Sign in$/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20_000 });
  return { context, page, cdp };
}

async function runExplainBenchmarks() {
  loadEnv();
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  try {
    const queries = [
      {
        name: "catalogue_active_medicines",
        sql: `SELECT m.id, m.slug, m.name, m."pricePaise", c.slug
              FROM "Medicine" m
              JOIN "Category" c ON c.id = m."categoryId"
              WHERE m."isActive" = true AND c."isActive" = true
              ORDER BY m.name ASC LIMIT 24`,
      },
      {
        name: "fefo_active_batches_near_expiry",
        sql: `SELECT id, "medicineId", "batchNumber", "expiryDate", "quantityAvailable", "quantityReserved"
              FROM "InventoryBatch"
              WHERE "isActive" = true AND "isQuarantined" = false AND "isRecalled" = false
                AND "quantityAvailable" > 0 AND "expiryDate" > NOW()
              ORDER BY "expiryDate" ASC LIMIT 25`,
      },
      {
        name: "orders_status_queue",
        sql: `SELECT id, "orderNumber", status, "totalPaise", "createdAt"
              FROM "Order"
              WHERE status IN ('CONFIRMED', 'PROCESSING', 'PACKED', 'READY_FOR_DISPATCH')
              ORDER BY "createdAt" DESC LIMIT 25`,
      },
      {
        name: "audit_logs_recent",
        sql: `SELECT id, action, "actorRole", "entityType", "createdAt"
              FROM "AuditLog"
              ORDER BY "createdAt" DESC LIMIT 50`,
      },
      {
        name: "delivery_partner_queue",
        sql: `SELECT id, "orderId", "partnerId", status, "deliveredAt"
              FROM "Delivery"
              WHERE status IN ('ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY')
              ORDER BY "assignedAt" DESC NULLS LAST LIMIT 25`,
      },
    ];

    const plans = {};
    for (const q of queries) {
      const res = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${q.sql}`);
      const plan = res.rows[0]["QUERY PLAN"][0];
      plans[q.name] = {
        executionTimeMs: Number(plan["Execution Time"].toFixed(3)),
        planningTimeMs: Number(plan["Planning Time"].toFixed(3)),
        nodeType: plan.Plan["Node Type"],
        sharedHitBlocks: plan.Plan["Shared Hit Blocks"] ?? 0,
        sharedReadBlocks: plan.Plan["Shared Read Blocks"] ?? 0,
      };
    }

    const connRes = await client.query(
      `SELECT count(*)::int AS total_connections,
              count(*) FILTER (WHERE state = 'active')::int AS active_connections
       FROM pg_stat_activity WHERE datname = current_database()`
    );

    return {
      connections: connRes.rows[0],
      queries: plans,
    };
  } finally {
    await client.end();
  }
}

async function main() {
  const browser = await chromium.launch({
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });

  const report = {
    recordedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    environment: {
      node: process.version,
      platform: `${process.platform}/${process.arch}`,
      viewport: "1440x900",
      browser: "Chromium headless (SwiftShader WebGL)",
    },
    routes: {},
    navigationMemoryCycle: null,
    database: null,
  };

  try {
    // 1. Unauthenticated / & /portal
    const pubCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pubPage = await pubCtx.newPage();
    const pubCdp = await pubCtx.newCDPSession(pubPage);
    await pubCdp.send("Performance.enable");

    report.routes["/"] = await measureRoute(pubPage, pubCdp, "/", {
      settleMs: 1800,
      measureFps: true,
    });
    report.routes["/portal"] = await measureRoute(pubPage, pubCdp, "/portal", { settleMs: 900 });

    // 3x repeated navigation memory retention test between / -> /portal -> /login -> /
    const heapBefore = (await pubCdp.send("Performance.getMetrics")).metrics.find(
      (m) => m.name === "JSHeapUsedSize"
    )?.value;
    for (let i = 0; i < 3; i++) {
      await pubPage.goto(`${BASE_URL}/portal`, { waitUntil: "load" });
      await pubPage.goto(`${BASE_URL}/login?portal=patient`, { waitUntil: "load" });
      await pubPage.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await pubPage.waitForTimeout(350);
    }
    const metricsAfter = await pubCdp.send("Performance.getMetrics");
    const heapAfter = metricsAfter.metrics.find((m) => m.name === "JSHeapUsedSize")?.value;
    report.navigationMemoryCycle = {
      cycles: 3,
      heapBeforeMB: Number(((heapBefore ?? 0) / (1024 * 1024)).toFixed(2)),
      heapAfterMB: Number(((heapAfter ?? 0) / (1024 * 1024)).toFixed(2)),
      heapDeltaMB: Number((((heapAfter ?? 0) - (heapBefore ?? 0)) / (1024 * 1024)).toFixed(2)),
      domNodesAfter: metricsAfter.metrics.find((m) => m.name === "Nodes")?.value ?? null,
    };
    await pubCtx.close();

    // 2. Customer /shop + /medicines
    const custSession = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const custPage = await custSession.newPage();
    const custCdp = await custSession.newCDPSession(custPage);
    await custCdp.send("Performance.enable");
    await custPage.goto(`${BASE_URL}/login?portal=patient`, { waitUntil: "domcontentloaded" });
    await custPage.getByLabel("Email address").fill("patient.demo@mediserve.local");
    await custPage.getByLabel(/^Password$/i).fill(SEED_PASS);
    await custPage.getByRole("button", { name: /^Sign in$/i }).click();
    await custPage.waitForURL(/\/shop$/, { timeout: 20_000 });
    report.routes["/shop"] = await measureRoute(custPage, custCdp, "/shop", { settleMs: 1200 });
    report.routes["/medicines"] = await measureRoute(custPage, custCdp, "/medicines", {
      settleMs: 1000,
    });
    await custSession.close();

    // 3. Pharmacist, Admin, Delivery Dashboards
    for (const roleSpec of [
      { route: "/pharmacist", email: "pharmacist.demo@mediserve.local", workspace: "pharmacist" },
      { route: "/admin", email: "admin.demo@mediserve.local", workspace: "admin" },
      { route: "/delivery", email: "delivery.demo@mediserve.local", workspace: "delivery" },
    ]) {
      const s = await signInAs(browser, roleSpec.email, SEED_PASS, roleSpec.workspace);
      report.routes[roleSpec.route] = await measureRoute(s.page, s.cdp, roleSpec.route, {
        settleMs: 1200,
      });
      await s.context.close();
    }

    report.database = await runExplainBenchmarks();
  } finally {
    await browser.close();
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
