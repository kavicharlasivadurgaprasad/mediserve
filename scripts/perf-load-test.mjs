import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const BASE_URL = process.env.PERF_BASE_URL ?? "http://127.0.0.1:3130";
const SEED_PASS = process.env.DEMO_ADMIN_PASSWORD;
if (!SEED_PASS) {
  console.error("DEMO_ADMIN_PASSWORD environment variable is required to run perf-load-test.");
  process.exit(1);
}
const OUT_FILE = process.argv[2] ?? "/tmp/mediserve-load-report.json";

function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

function summarize(latenciesMs, totalMs, statuses) {
  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const count = sorted.length;
  const okCount = statuses.filter((s) => s >= 200 && s < 400).length;
  const errorCount = count - okCount;
  const p50 = sorted[Math.floor(count * 0.5)] ?? 0;
  const p95 = sorted[Math.min(count - 1, Math.floor(count * 0.95))] ?? 0;
  const max = sorted[count - 1] ?? 0;
  const rps = Number(((count / Math.max(1, totalMs)) * 1000).toFixed(1));
  return {
    requests: count,
    okCount,
    errorCount,
    errorRatePct: Number(((errorCount / Math.max(1, count)) * 100).toFixed(2)),
    rps,
    p50Ms: Number(p50.toFixed(1)),
    p95Ms: Number(p95.toFixed(1)),
    maxMs: Number(max.toFixed(1)),
  };
}

async function runStage(name, url, concurrency, requestsPerWorker, headers = {}) {
  const latencies = [];
  const statuses = [];
  const startAll = performance.now();

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let i = 0; i < requestsPerWorker; i++) {
        const t0 = performance.now();
        try {
          const res = await fetch(url, { headers });
          await res.arrayBuffer();
          statuses.push(res.status);
        } catch {
          statuses.push(599);
        }
        latencies.push(performance.now() - t0);
      }
    })
  );

  const totalMs = performance.now() - startAll;
  return { name, concurrency, ...summarize(latencies, totalMs, statuses) };
}

async function loginCookie(email, password, workspace) {
  const csrfRes = await fetch(`${BASE_URL}/api/auth/csrf`);
  const csrfCookies = csrfRes.headers.getSetCookie?.() ?? [];
  const { csrfToken } = await csrfRes.json();

  const cookieHeader = csrfCookies.map((c) => c.split(";")[0]).join("; ");
  const body = new URLSearchParams({
    csrfToken,
    email,
    password,
    workspace,
    json: "true",
  });

  const loginRes = await fetch(`${BASE_URL}/api/auth/callback/credentials`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: cookieHeader,
    },
    body: body.toString(),
    redirect: "manual",
  });

  const sessionCookies = [
    ...csrfCookies.map((c) => c.split(";")[0]),
    ...(loginRes.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]),
  ];
  return sessionCookies.join("; ");
}

async function main() {
  loadEnv();
  const dbClient = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await dbClient.connect();

  const stages = [];
  const vuLevels = [1, 5, 10, 20];

  for (const vu of vuLevels) {
    stages.push(
      await runStage(`GET /api/categories (VU=${vu})`, `${BASE_URL}/api/categories`, vu, 5)
    );
    stages.push(
      await runStage(
        `GET /api/medicines?page=1&pageSize=12 (VU=${vu})`,
        `${BASE_URL}/api/medicines?page=1&pageSize=12`,
        vu,
        5
      )
    );
    stages.push(
      await runStage(
        `GET /api/medicines?search=Paracetamol (VU=${vu})`,
        `${BASE_URL}/api/medicines?search=Paracetamol`,
        vu,
        4
      )
    );
    stages.push(
      await runStage(
        `GET /api/medicines/calciwell-d3-60k-softgels (VU=${vu})`,
        `${BASE_URL}/api/medicines/calciwell-d3-60k-softgels`,
        vu,
        4
      )
    );
  }

  // Authenticated low-VU checks (respecting security rate limits)
  const customerCookie = await loginCookie("patient.demo@mediserve.local", SEED_PASS, "patient");
  const pharmacistCookie = await loginCookie(
    "pharmacist.demo@mediserve.local",
    SEED_PASS,
    "pharmacist"
  );
  const adminCookie = await loginCookie("admin.demo@mediserve.local", SEED_PASS, "admin");

  for (const vu of [1, 5]) {
    stages.push(
      await runStage(`GET /api/orders (Customer VU=${vu})`, `${BASE_URL}/api/orders`, vu, 3, {
        Cookie: customerCookie,
      })
    );
    stages.push(
      await runStage(
        `GET /api/cart/eligibility (Customer VU=${vu})`,
        `${BASE_URL}/api/cart/eligibility`,
        vu,
        3,
        { Cookie: customerCookie }
      )
    );
    stages.push(
      await runStage(
        `GET /api/pharmacist/overview (Pharmacist VU=${vu})`,
        `${BASE_URL}/api/pharmacist/overview`,
        vu,
        3,
        { Cookie: pharmacistCookie }
      )
    );
    stages.push(
      await runStage(
        `GET /api/admin/overview (Admin VU=${vu})`,
        `${BASE_URL}/api/admin/overview`,
        vu,
        3,
        { Cookie: adminCookie }
      )
    );
  }

  const connRes = await dbClient.query(
    `SELECT count(*)::int AS total_connections,
            count(*) FILTER (WHERE state = 'active')::int AS active_connections
     FROM pg_stat_activity WHERE datname = current_database()`
  );
  await dbClient.end();

  const report = {
    recordedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    dbConnectionsAfterLoad: connRes.rows[0],
    hostMemoryAtEndMB: Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1)),
    stages,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
