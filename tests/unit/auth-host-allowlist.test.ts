import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveAuthTrustHost } from "@/lib/auth.config";
import { parseEnv } from "@/lib/env";
import { parseTrustedClientIp } from "@/lib/rate-limit";
import {
  buildSanitizedForwardHeaders,
  hasTrustedProxyBoundaryConfig,
  isAcceptableUpstreamHost,
  parseTrustedProxyHops,
  validateRequestHost,
} from "@/lib/request-origin";
import { config as proxyConfig, proxy } from "@/proxy";

describe("Auth.js route host allowlist, strict proxy pair, & hop configuration enforcement", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("includes /api/auth/:path* in Next.js proxy matcher and defaults AUTH_TRUST_HOST=false in production", () => {
    expect(proxyConfig.matcher).toContain("/api/auth/:path*");
    expect(resolveAuthTrustHost({ NODE_ENV: "production" })).toBe(false);
    expect(resolveAuthTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "false" })).toBe(false);
  });

  it("enforces host allowlist on /api/auth/* when TRUST_PROXY=false and keeps AUTH_TRUST_HOST=true separate from proxy trust", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_TRUST_HOST", "true");
    vi.stubEnv("TRUST_PROXY", "false");
    vi.stubEnv("AUTH_URL", "https://app.mediserve.example.com");
    vi.stubEnv("ALLOWED_HOSTS", "app.mediserve.example.com");

    const authPaths = [
      "/api/auth/session",
      "/api/auth/providers",
      "/api/auth/csrf",
      "/api/auth/signin",
      "/api/auth/callback/credentials",
      "/api/auth/signout",
    ];

    for (const authPath of authPaths) {
      const res = await proxy(
        new NextRequest(`https://attacker.example${authPath}`, {
          method: authPath.includes("callback") || authPath.includes("signout") ? "POST" : "GET",
          headers: {
            host: "attacker.example",
            "x-forwarded-host": "app.mediserve.example.com",
            "x-forwarded-proto": "https",
          },
        })
      );
      expect(res.status).toBe(400);
      expect(res.headers.get("location")).toBeNull();
    }

    // Valid Host succeeds and strips attacker x-forwarded-* headers even though AUTH_TRUST_HOST=true
    for (const authPath of authPaths) {
      const res = await proxy(
        new NextRequest(`https://app.mediserve.example.com${authPath}`, {
          method: authPath.includes("callback") || authPath.includes("signout") ? "POST" : "GET",
          headers: {
            host: "app.mediserve.example.com",
            "x-forwarded-host": "attacker.example",
            "x-forwarded-proto": "http",
            "x-forwarded-for": "203.0.113.99",
            "x-real-ip": "203.0.113.88",
          },
        })
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("x-middleware-next")).toBe("1");
      expect(res.headers.get("x-middleware-request-x-forwarded-host")).toBeNull();
      expect(res.headers.get("x-middleware-request-x-forwarded-proto")).toBeNull();
      expect(res.headers.get("x-middleware-request-x-forwarded-for")).toBeNull();
      expect(res.headers.get("x-middleware-request-x-real-ip")).toBeNull();
    }
  });

  it("Finding 1: rejects loopback upstream Host headers by default when TRUST_PROXY=true and allows only explicit opt-in or canonical Host", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "test-auth-secret-32-chars-minimum-value");
    vi.stubEnv("AUTH_TRUST_HOST", "true");
    vi.stubEnv("TRUST_PROXY", "true");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    vi.stubEnv("AUTH_URL", "https://app.mediserve.example.com");
    vi.stubEnv("ALLOWED_HOSTS", "app.mediserve.example.com");
    vi.resetModules();

    const { GET, POST } = await import("@/app/api/auth/[...nextauth]/route");

    // Loopback Hosts rejected by default in proxy, validateRequestHost, and direct GET/POST Auth.js handlers
    for (const loopbackHost of [
      "localhost:3000",
      "127.0.0.1:3000",
      "127.0.0.2:3000",
      "[::1]:3000",
      "[::ffff:127.0.0.1]:3000",
    ]) {
      expect(isAcceptableUpstreamHost(loopbackHost, process.env)).toBe(false);

      const proxyRes = await proxy(
        new NextRequest(`http://${loopbackHost}/api/auth/providers`, {
          headers: {
            host: loopbackHost,
            "x-forwarded-host": "app.mediserve.example.com",
            "x-forwarded-proto": "https",
          },
        })
      );
      expect(proxyRes.status, `proxy should reject loopback ${loopbackHost}`).toBe(400);

      const directGet = await GET(
        new NextRequest(`http://${loopbackHost}/api/auth/providers`, {
          headers: {
            host: loopbackHost,
            "x-forwarded-host": "app.mediserve.example.com",
            "x-forwarded-proto": "https",
          },
        })
      );
      expect(directGet.status, `GET should reject loopback ${loopbackHost}`).toBe(400);

      const directPost = await POST(
        new NextRequest(`http://${loopbackHost}/api/auth/callback/credentials`, {
          method: "POST",
          headers: {
            host: loopbackHost,
            "x-forwarded-host": "app.mediserve.example.com",
            "x-forwarded-proto": "https",
          },
        })
      );
      expect(directPost.status, `POST should reject loopback ${loopbackHost}`).toBe(400);
    }

    // Even in non-production dev env, forwarded requests with loopback Host are rejected unless opted in
    expect(
      validateRequestHost(
        new Headers({
          host: "localhost:3000",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "https",
        }),
        "http:",
        null,
        {
          NODE_ENV: "development",
          TRUST_PROXY: "true",
          TRUSTED_PROXY_HOPS: "1",
          ALLOWED_HOSTS: "app.mediserve.example.com",
        }
      ).allowed
    ).toBe(false);

    // Normalizing reverse proxy (Host overwritten to allowlisted domain) succeeds by default
    const canonicalGet = await GET(
      new NextRequest("http://app.mediserve.example.com/api/auth/providers", {
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "https",
        },
      })
    );
    expect(canonicalGet.status).toBe(200);
    expect((await canonicalGet.json()).credentials.callbackUrl).toBe(
      "https://app.mediserve.example.com/api/auth/callback/credentials"
    );

    // Loopback hosts in TRUSTED_PROXY_UPSTREAM_HOSTS are unconditionally rejected across env and runtime
    vi.stubEnv("TRUSTED_PROXY_UPSTREAM_HOSTS", "127.0.0.1:3000");
    expect(hasTrustedProxyBoundaryConfig(process.env)).toBe(false);
    expect(isAcceptableUpstreamHost("127.0.0.1:3000", process.env)).toBe(false);
    expect(isAcceptableUpstreamHost("localhost:3000", process.env)).toBe(false);

    const rejectedLoopbackUpstream = await GET(
      new NextRequest("http://127.0.0.1:3000/api/auth/providers", {
        headers: {
          host: "127.0.0.1:3000",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "https",
        },
      })
    );
    expect(rejectedLoopbackUpstream.status).toBe(400);

    const rejectedCanonicalWithBadUpstreamEnv = await GET(
      new NextRequest("http://app.mediserve.example.com/api/auth/providers", {
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "https",
        },
      })
    );
    expect(rejectedCanonicalWithBadUpstreamEnv.status).toBe(400);
  });

  it("Finding 2: strictly requires both X-Forwarded-Host and X-Forwarded-Proto with matching valid hops when TRUST_PROXY=true", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "test-auth-secret-32-chars-minimum-value");
    vi.stubEnv("AUTH_TRUST_HOST", "true");
    vi.stubEnv("TRUST_PROXY", "true");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    vi.stubEnv("AUTH_URL", "https://app.mediserve.example.com");
    vi.stubEnv("ALLOWED_HOSTS", "app.mediserve.example.com");
    vi.resetModules();

    const { GET, POST } = await import("@/app/api/auth/[...nextauth]/route");

    const invalidPairs: Array<{ label: string; headers: Record<string, string>; hops?: string }> = [
      {
        label: "X-Forwarded-Host missing",
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-proto": "https",
        },
      },
      {
        label: "X-Forwarded-Proto missing",
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com",
        },
      },
      {
        label: "both forwarded headers missing",
        headers: {
          host: "app.mediserve.example.com",
        },
      },
      {
        label: "empty X-Forwarded-Host",
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "   ",
          "x-forwarded-proto": "https",
        },
      },
      {
        label: "empty X-Forwarded-Proto",
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "",
        },
      },
      {
        label: "leading empty element in X-Forwarded-Host",
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": ", app.mediserve.example.com",
          "x-forwarded-proto": "https",
        },
      },
      {
        label: "trailing empty element in X-Forwarded-Host",
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com,",
          "x-forwarded-proto": "https",
        },
      },
      {
        label: "duplicate X-Forwarded-Host entries",
        hops: "2",
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com, app.mediserve.example.com",
          "x-forwarded-proto": "https, http",
        },
      },
      {
        label: "attacker-prepended X-Forwarded-Proto (http, https under 1 hop)",
        hops: "1",
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "http, https",
        },
      },
      {
        label: "mismatched hop counts (2 hosts vs 1 proto)",
        hops: "2",
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com, internal.edge",
          "x-forwarded-proto": "https",
        },
      },
      {
        label: "unsupported protocol ftp",
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "ftp",
        },
      },
    ];

    for (const tc of invalidPairs) {
      vi.stubEnv("TRUSTED_PROXY_HOPS", tc.hops ?? "1");
      const proxyRes = await proxy(
        new NextRequest("https://app.mediserve.example.com/api/auth/providers", {
          headers: tc.headers,
        })
      );
      expect(proxyRes.status, `proxy: ${tc.label}`).toBe(400);

      const getRes = await GET(
        new NextRequest("https://app.mediserve.example.com/api/auth/providers", {
          headers: tc.headers,
        })
      );
      expect(getRes.status, `direct GET: ${tc.label}`).toBe(400);

      const postRes = await POST(
        new NextRequest("https://app.mediserve.example.com/api/auth/callback/credentials", {
          method: "POST",
          headers: tc.headers,
        })
      );
      expect(postRes.status, `direct POST: ${tc.label}`).toBe(400);
    }

    // Valid 1-hop pair passes and generates HTTPS Auth.js callback URL
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    const valid1HopRes = await GET(
      new NextRequest("http://app.mediserve.example.com/api/auth/providers", {
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "https",
        },
      })
    );
    expect(valid1HopRes.status).toBe(200);
    expect((await valid1HopRes.json()).credentials.callbackUrl).toBe(
      "https://app.mediserve.example.com/api/auth/callback/credentials"
    );

    // Valid 2-hop configuration selects same outermost hop for host & proto
    vi.stubEnv("TRUSTED_PROXY_HOPS", "2");
    const valid2Hop = validateRequestHost(
      new Headers({
        host: "app.mediserve.example.com",
        "x-forwarded-host": "app.mediserve.example.com, internal.edge",
        "x-forwarded-proto": "https, http",
      }),
      "http:",
      null
    );
    expect(valid2Hop).toEqual({
      allowed: true,
      host: "app.mediserve.example.com",
      protocol: "https",
      origin: "https://app.mediserve.example.com",
    });
    const sanitized2Hop = buildSanitizedForwardHeaders(new Headers(), valid2Hop);
    expect(sanitized2Hop.get("x-forwarded-host")).toBe("app.mediserve.example.com");
    expect(sanitized2Hop.get("x-forwarded-proto")).toBe("https");

    // When TRUST_PROXY=false, attacker X-Forwarded-Proto: http cannot downgrade canonical HTTPS callback URL
    vi.stubEnv("TRUST_PROXY", "false");
    const nonProxyRes = await GET(
      new NextRequest("https://app.mediserve.example.com/api/auth/providers", {
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "attacker.example",
          "x-forwarded-proto": "http",
        },
      })
    );
    expect(nonProxyRes.status).toBe(200);
    expect((await nonProxyRes.json()).credentials.callbackUrl).toBe(
      "https://app.mediserve.example.com/api/auth/callback/credentials"
    );
  });

  it("Finding 3: fails closed on invalid/missing TRUSTED_PROXY_HOPS and loopback/malformed ALLOWED_HOSTS across env and runtime", async () => {
    const baseProd = {
      NODE_ENV: "production",
      NEXT_PUBLIC_APP_MODE: "full-stack",
      DATABASE_URL: "postgresql://u:p@db.internal:5432/mediserve",
      AUTH_SECRET: "test-auth-secret-32-chars-minimum-value",
      DELIVERY_OTP_SECRET: "test-otp-secret-32-chars-minimum-value-9",
      AUTH_URL: "https://app.mediserve.example.com",
      ALLOWED_HOSTS: "app.mediserve.example.com",
      TRUST_PROXY: "true",
    };

    // Invalid TRUSTED_PROXY_HOPS values rejected strictly without clamping or silent default=1
    for (const badHops of [undefined, "", "0", "-1", "1.5", "6", "99", "abc", "+1", "1e0"]) {
      expect(parseTrustedProxyHops({ TRUSTED_PROXY_HOPS: badHops })).toBeNull();
      expect(() =>
        parseEnv({
          ...baseProd,
          TRUSTED_PROXY_HOPS: badHops,
        })
      ).toThrow(/TRUSTED_PROXY_HOPS/i);

      // Runtime request validation also fails closed without prior parseEnv() call
      const runtimeCheck = validateRequestHost(
        new Headers({
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "https",
        }),
        "https:",
        null,
        {
          NODE_ENV: "production",
          TRUST_PROXY: "true",
          TRUSTED_PROXY_HOPS: badHops,
          AUTH_URL: "https://app.mediserve.example.com",
          ALLOWED_HOSTS: "app.mediserve.example.com",
        }
      );
      expect(runtimeCheck.allowed, `badHops=${String(badHops)}`).toBe(false);
    }

    // parseTrustedClientIp rejects invalid TRUSTED_PROXY_HOPS when TRUST_PROXY=true
    vi.stubEnv("TRUST_PROXY", "true");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "6");
    expect(parseTrustedClientIp(new Headers({ "x-forwarded-for": "198.51.100.1" }))).toBeNull();

    // Even with an external AUTH_URL, missing/empty/malformed/loopback-only ALLOWED_HOSTS fails BOTH parseEnv() and runtime boundary check
    for (const badAllowlist of [
      undefined,
      "",
      "   ",
      "127.0.0.1:3000, localhost:3000",
      "[::1]:3000",
      "not a valid host",
      ", app.mediserve.example.com",
      "app.mediserve.example.com,",
    ]) {
      expect(() =>
        parseEnv({
          ...baseProd,
          AUTH_URL: "https://app.mediserve.example.com",
          ALLOWED_HOSTS: badAllowlist,
          TRUSTED_PROXY_HOPS: "1",
        })
      ).toThrow(/ALLOWED_HOSTS/i);

      expect(
        hasTrustedProxyBoundaryConfig({
          NODE_ENV: "production",
          TRUST_PROXY: "true",
          TRUSTED_PROXY_HOPS: "1",
          AUTH_URL: "https://app.mediserve.example.com",
          ALLOWED_HOSTS: badAllowlist,
        })
      ).toBe(false);
    }

    // Loopback entries in TRUSTED_PROXY_UPSTREAM_HOSTS fail parseEnv and runtime validation
    expect(() =>
      parseEnv({
        ...baseProd,
        TRUSTED_PROXY_HOPS: "1",
        TRUSTED_PROXY_UPSTREAM_HOSTS: "127.0.0.1:3000",
      })
    ).toThrow(/TRUSTED_PROXY_UPSTREAM_HOSTS/i);

    // Valid configuration passes parseEnv and runtime boundary cleanly
    const validParsed = parseEnv({
      ...baseProd,
      TRUSTED_PROXY_HOPS: "2",
    });
    expect(validParsed.TRUST_PROXY).toBe("true");
    expect(validParsed.TRUSTED_PROXY_HOPS).toBe("2");
    expect(
      hasTrustedProxyBoundaryConfig({
        NODE_ENV: "production",
        TRUST_PROXY: "true",
        TRUSTED_PROXY_HOPS: "2",
        ALLOWED_HOSTS: "app.mediserve.example.com",
      })
    ).toBe(true);

    // Compose & env templates keep TRUST_PROXY=false and do NOT inject a default TRUSTED_PROXY_HOPS=1
    const repoRoot = path.resolve(__dirname, "../..");
    const composeProd = fs.readFileSync(path.join(repoRoot, "compose.prod.yml"), "utf8");
    expect(composeProd).toContain("TRUST_PROXY: ${TRUST_PROXY:-false}");
    expect(composeProd).toContain("TRUSTED_PROXY_HOPS: ${TRUSTED_PROXY_HOPS:-}");
    expect(composeProd).not.toContain("TRUSTED_PROXY_HOPS: ${TRUSTED_PROXY_HOPS:-1}");

    // Production compose defaults remain valid when TRUST_PROXY=false (empty TRUSTED_PROXY_HOPS treated as unset)
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        NEXT_PUBLIC_APP_MODE: "full-stack",
        DATABASE_URL: "postgresql://u:p@postgres:5432/mediserve",
        AUTH_SECRET: "test-auth-secret-32-chars-minimum-value",
        DELIVERY_OTP_SECRET: "test-otp-secret-32-chars-minimum-value-9",
        TRUST_PROXY: "false",
        TRUSTED_PROXY_HOPS: "",
        ALLOWED_HOSTS: "localhost:3000,127.0.0.1:3000",
      })
    ).not.toThrow();

    // Production server startup instrumentation fails closed when TRUST_PROXY=true lacks ALLOWED_HOSTS
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NEXT_PUBLIC_APP_MODE", "full-stack");
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db.internal:5432/mediserve");
    vi.stubEnv("AUTH_SECRET", "test-auth-secret-32-chars-minimum-value");
    vi.stubEnv("DELIVERY_OTP_SECRET", "test-otp-secret-32-chars-minimum-value-9");
    vi.stubEnv("AUTH_URL", "https://app.mediserve.example.com");
    vi.stubEnv("TRUST_PROXY", "true");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    delete process.env.ALLOWED_HOSTS;
    vi.resetModules();
    const { register } = await import("@/instrumentation");
    await expect(register()).rejects.toThrow(/ALLOWED_HOSTS/i);
  });

  it("preserves /shop redirect validation cleanly under strict normalizing proxy", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TRUST_PROXY", "true");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    vi.stubEnv("AUTH_URL", "https://app.mediserve.example.com");
    vi.stubEnv("ALLOWED_HOSTS", "app.mediserve.example.com");

    const badShopRes = await proxy(
      new NextRequest("http://attacker.example/shop", {
        headers: {
          host: "attacker.example",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "https",
        },
      })
    );
    expect(badShopRes.status).toBe(400);

    const validShopRedirect = await proxy(
      new NextRequest("http://app.mediserve.example.com/shop?cat=wellness", {
        headers: {
          host: "app.mediserve.example.com",
          "x-forwarded-host": "app.mediserve.example.com",
          "x-forwarded-proto": "https",
        },
      })
    );
    expect(validShopRedirect.status).toBe(307);
    expect(validShopRedirect.headers.get("location")).toBe(
      "https://app.mediserve.example.com/login?callbackUrl=%2Fshop%3Fcat%3Dwellness"
    );
  });
});
