const SAFE_HOST_PATTERN = /^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d{1,5})?$/i;
const LOOPBACK_HOST_PATTERN = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

export function isTrustedProxyEnabled(
  envInput: Record<string, string | undefined> = process.env
): boolean {
  return envInput.TRUST_PROXY === "true";
}

function sanitizeHostHeader(raw: string | null): string | null {
  if (!raw) return null;
  const candidate = raw.split(",")[0]?.trim() ?? "";
  if (!candidate || candidate.length > 255 || !SAFE_HOST_PATTERN.test(candidate)) {
    return null;
  }
  return candidate;
}

function sanitizeProtoHeader(raw: string | null): "http" | "https" | null {
  if (!raw) return null;
  const candidate = (raw.split(",")[0]?.trim() ?? "").toLowerCase();
  if (candidate === "http" || candidate === "https") {
    return candidate;
  }
  return null;
}

function tryParseOriginUrl(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Resolves the canonical application origin solely from trusted server configuration
 * (`AUTH_URL`, `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_URL`), never from arbitrary request headers.
 */
export function resolveCanonicalOrigin(
  envInput: Record<string, string | undefined> = process.env
): string {
  const candidates = [envInput.AUTH_URL, envInput.NEXTAUTH_URL, envInput.NEXT_PUBLIC_APP_URL];
  for (const raw of candidates) {
    const parsed = tryParseOriginUrl(raw);
    if (parsed) return parsed.origin;
  }
  return "http://localhost:3000";
}

function addLoopbackAlias(hosts: Set<string>, url: URL): void {
  const host = url.hostname.toLowerCase();
  const portSuffix = url.port ? `:${url.port}` : "";
  if (host === "localhost") {
    hosts.add(`127.0.0.1${portSuffix}`);
  } else if (host === "127.0.0.1") {
    hosts.add(`localhost${portSuffix}`);
  }
}

export function getAllowedHosts(envInput: Record<string, string | undefined> = process.env): {
  hosts: Set<string>;
  allowDevLoopback: boolean;
} {
  const hosts = new Set<string>();

  for (const rawUrl of [envInput.AUTH_URL, envInput.NEXTAUTH_URL, envInput.NEXT_PUBLIC_APP_URL]) {
    const parsed = tryParseOriginUrl(rawUrl);
    if (parsed) {
      hosts.add(parsed.host.toLowerCase());
      addLoopbackAlias(hosts, parsed);
    }
  }

  if (envInput.ALLOWED_HOSTS) {
    for (const part of envInput.ALLOWED_HOSTS.split(",")) {
      const sanitized = sanitizeHostHeader(part);
      if (sanitized) {
        hosts.add(sanitized.toLowerCase());
      }
    }
  }

  if (hosts.size === 0) {
    hosts.add("localhost:3000");
    hosts.add("127.0.0.1:3000");
  }

  return {
    hosts,
    allowDevLoopback: envInput.NODE_ENV !== "production",
  };
}

export function isAllowedRequestHost(
  candidateHost: string | null,
  envInput: Record<string, string | undefined> = process.env
): boolean {
  if (!candidateHost) return false;
  const normalized = candidateHost.trim().toLowerCase();
  if (!normalized || !SAFE_HOST_PATTERN.test(normalized)) return false;

  const { hosts, allowDevLoopback } = getAllowedHosts(envInput);
  if (hosts.has(normalized)) return true;
  if (allowDevLoopback && LOOPBACK_HOST_PATTERN.test(normalized)) return true;
  return false;
}

export function resolveSanitizedHeaderHost(
  headers: Headers,
  envInput: Record<string, string | undefined> = process.env
): string | null {
  if (isTrustedProxyEnabled(envInput)) {
    const forwardedHost = sanitizeHostHeader(headers.get("x-forwarded-host"));
    if (forwardedHost) {
      return forwardedHost;
    }
  }
  return sanitizeHostHeader(headers.get("host"));
}

/**
 * Resolves the verified request host against configured canonical origins and `ALLOWED_HOSTS`,
 * rejecting unknown or spoofed `Host` / `X-Forwarded-Host` values (`null`).
 */
export function resolveSafeRequestHost(
  headers: Headers,
  envInput: Record<string, string | undefined> = process.env
): string | null {
  const candidate = resolveSanitizedHeaderHost(headers, envInput);
  if (!candidate || !isAllowedRequestHost(candidate, envInput)) {
    return null;
  }
  return candidate;
}

/**
 * Resolves redirect target metadata cleanly: flags untrusted Host headers and guarantees
 * the returned `origin` never uses an unverified `Host` or `X-Forwarded-Host`.
 */
export function resolveSafeRedirectTarget(
  headers: Headers,
  fallbackProtocol: string,
  envInput: Record<string, string | undefined> = process.env
): { origin: string; untrustedHost: boolean } {
  const rawHost = headers.get("host");
  const rawForwardedHost = isTrustedProxyEnabled(envInput) ? headers.get("x-forwarded-host") : null;
  const hasAnyHostHeader = Boolean(rawHost?.trim() || rawForwardedHost?.trim());

  const candidate = resolveSanitizedHeaderHost(headers, envInput);
  if (!candidate || !isAllowedRequestHost(candidate, envInput)) {
    return {
      origin: resolveCanonicalOrigin(envInput),
      untrustedHost: hasAnyHostHeader,
    };
  }

  const fallbackProto =
    fallbackProtocol.replace(":", "").toLowerCase() === "https" ? "https" : "http";
  const proto = isTrustedProxyEnabled(envInput)
    ? (sanitizeProtoHeader(headers.get("x-forwarded-proto")) ?? fallbackProto)
    : fallbackProto;

  return {
    origin: `${proto}://${candidate}`,
    untrustedHost: false,
  };
}

/**
 * Resolves the origin used for login redirects while preventing host/protocol spoofing
 * and unknown Host-header injection.
 */
export function resolveSafeRequestOrigin(
  headers: Headers,
  _fallbackOrigin: string,
  fallbackProtocol: string,
  envInput: Record<string, string | undefined> = process.env
): string {
  return resolveSafeRedirectTarget(headers, fallbackProtocol, envInput).origin;
}
