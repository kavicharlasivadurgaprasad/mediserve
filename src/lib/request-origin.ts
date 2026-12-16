const SAFE_HOST_PATTERN = /^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d{1,5})?$/i;

export function isTrustedProxyEnabled(
  envInput: Record<string, string | undefined> = process.env
): boolean {
  return envInput.TRUST_PROXY === "true";
}

/**
 * Strictly parses `TRUSTED_PROXY_HOPS` in range `1..5`.
 * Never defaults or clamps invalid/missing configuration when proxy trust is enabled.
 */
export function parseTrustedProxyHops(
  envInput: Record<string, string | undefined> = process.env
): number | null {
  const raw = envInput.TRUSTED_PROXY_HOPS;
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (!/^[1-5]$/.test(trimmed)) {
    return null;
  }
  return Number(trimmed);
}

export function validateAndNormalizeHost(rawHost: string | null): string | null {
  if (!rawHost) return null;
  const trimmed = rawHost.trim();
  if (
    !trimmed ||
    trimmed.includes(",") ||
    trimmed.length > 255 ||
    !SAFE_HOST_PATTERN.test(trimmed) ||
    trimmed.includes("..") ||
    trimmed.startsWith(".")
  ) {
    return null;
  }

  const portMatch = trimmed.match(/:(\d+)$/);
  let hostPart = trimmed;
  let portSuffix = "";
  if (portMatch) {
    const portStr = portMatch[1] ?? "";
    const portNum = Number(portStr);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535 || /^0\d/.test(portStr)) {
      return null;
    }
    hostPart = trimmed.slice(0, -portMatch[0].length);
    portSuffix = `:${portNum}`;
  }

  if (!hostPart || hostPart.endsWith(".")) {
    return null;
  }

  try {
    const parsedUrl = new URL(`http://${hostPart}`);
    if (parsedUrl.username || parsedUrl.password || parsedUrl.port || parsedUrl.pathname !== "/") {
      return null;
    }

    const canonicalHost = parsedUrl.hostname.toLowerCase();
    if (!canonicalHost) return null;

    if (hostPart.startsWith("[")) {
      if (!hostPart.endsWith("]")) return null;
    } else {
      const labels = canonicalHost.split(".");
      if (labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
        return null;
      }
    }

    return `${canonicalHost}${portSuffix}`;
  } catch {
    return null;
  }
}

export function isLoopbackHost(rawHost: string | null): boolean {
  const normalized = validateAndNormalizeHost(rawHost);
  if (!normalized) return false;

  const withoutPort = normalized.startsWith("[")
    ? normalized.slice(0, normalized.indexOf("]") + 1)
    : (normalized.split(":")[0] ?? "");

  if (withoutPort === "localhost" || withoutPort.endsWith(".localhost")) return true;
  if (withoutPort === "0.0.0.0") return true;
  if (/^127(?:\.\d{1,3}){3}$/.test(withoutPort)) return true;
  if (withoutPort === "[::1]" || withoutPort === "[::ffff:127.0.0.1]") return true;
  if (withoutPort.startsWith("[::ffff:7f")) return true;
  return false;
}

export function parseStrictCommaList(raw: string | null): string[] | null {
  if (raw === null) return null;
  const segments = raw.split(",");
  const trimmed: string[] = [];
  for (const segment of segments) {
    const value = segment.trim();
    if (!value) {
      // Never discard empty elements (leading/trailing commas or ", ,")
      return null;
    }
    trimmed.push(value);
  }
  return trimmed;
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
      const normalized = validateAndNormalizeHost(parsed.host);
      if (normalized) {
        hosts.add(normalized);
        addLoopbackAlias(hosts, parsed);
      }
    }
  }

  if (envInput.ALLOWED_HOSTS !== undefined) {
    const parts = parseStrictCommaList(envInput.ALLOWED_HOSTS);
    if (parts) {
      for (const part of parts) {
        const sanitized = validateAndNormalizeHost(part);
        if (sanitized) {
          hosts.add(sanitized);
        }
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

/**
 * Returns valid non-loopback canonical/allowlisted external hosts from server configuration.
 */
export function getExternalAllowedHosts(
  envInput: Record<string, string | undefined> = process.env
): Set<string> {
  const external = new Set<string>();

  for (const rawUrl of [envInput.AUTH_URL, envInput.NEXTAUTH_URL, envInput.NEXT_PUBLIC_APP_URL]) {
    const parsed = tryParseOriginUrl(rawUrl);
    if (parsed) {
      const normalized = validateAndNormalizeHost(parsed.host);
      if (normalized && !isLoopbackHost(normalized)) {
        external.add(normalized);
      }
    }
  }

  if (envInput.ALLOWED_HOSTS !== undefined) {
    const parts = parseStrictCommaList(envInput.ALLOWED_HOSTS);
    if (parts) {
      for (const part of parts) {
        const normalized = validateAndNormalizeHost(part);
        if (normalized && !isLoopbackHost(normalized)) {
          external.add(normalized);
        }
      }
    }
  }

  return external;
}

/**
 * Validates `ALLOWED_HOSTS` explicitly required when `NODE_ENV=production` and `TRUST_PROXY=true`.
 * `AUTH_URL` alone does not satisfy this requirement.
 */
export function validateExplicitProxyAllowedHosts(rawAllowedHosts: string | undefined): {
  valid: boolean;
  reason?: string;
  hosts: Set<string>;
  externalHosts: Set<string>;
} {
  const hosts = new Set<string>();
  const externalHosts = new Set<string>();

  if (rawAllowedHosts === undefined) {
    return {
      valid: false,
      reason:
        "ALLOWED_HOSTS is explicitly required when TRUST_PROXY=true in production (AUTH_URL alone is insufficient).",
      hosts,
      externalHosts,
    };
  }

  const parts = parseStrictCommaList(rawAllowedHosts);
  if (!parts || parts.length === 0) {
    return {
      valid: false,
      reason:
        "ALLOWED_HOSTS must be a non-empty comma-separated list of valid external hostnames/ports when TRUST_PROXY=true in production.",
      hosts,
      externalHosts,
    };
  }

  for (const part of parts) {
    const normalized = validateAndNormalizeHost(part);
    if (!normalized) {
      return {
        valid: false,
        reason:
          "ALLOWED_HOSTS contains malformed hostname or port entries and cannot be trusted in production.",
        hosts,
        externalHosts,
      };
    }
    hosts.add(normalized);
    if (!isLoopbackHost(normalized)) {
      externalHosts.add(normalized);
    }
  }

  if (externalHosts.size === 0) {
    return {
      valid: false,
      reason:
        "ALLOWED_HOSTS must include at least one valid non-loopback external host when TRUST_PROXY=true in production.",
      hosts,
      externalHosts,
    };
  }

  return { valid: true, hosts, externalHosts };
}

export function validateUpstreamHostList(rawUpstreamHosts: string | undefined): {
  valid: boolean;
  reason?: string;
  hosts: Set<string>;
} {
  const hosts = new Set<string>();
  if (rawUpstreamHosts === undefined) {
    return { valid: true, hosts };
  }

  const parts = parseStrictCommaList(rawUpstreamHosts);
  if (!parts || parts.length === 0) {
    return {
      valid: false,
      reason:
        "TRUSTED_PROXY_UPSTREAM_HOSTS must be a comma-separated list of valid non-loopback hostnames/ports.",
      hosts,
    };
  }

  for (const part of parts) {
    const normalized = validateAndNormalizeHost(part);
    if (!normalized || isLoopbackHost(normalized)) {
      return {
        valid: false,
        reason:
          "TRUSTED_PROXY_UPSTREAM_HOSTS must contain only valid non-loopback hostnames/ports; loopback hosts are never accepted as proxy authentication.",
        hosts,
      };
    }
    hosts.add(normalized);
  }

  return { valid: true, hosts };
}

/**
 * Verifies whether `TRUST_PROXY=true` has valid hop configuration (`1..5`), valid
 * upstream allowlist (rejecting loopback entries), and, in production, an explicitly
 * supplied non-loopback `ALLOWED_HOSTS`.
 */
export function hasTrustedProxyBoundaryConfig(
  envInput: Record<string, string | undefined> = process.env
): boolean {
  if (!isTrustedProxyEnabled(envInput)) {
    return false;
  }

  if (parseTrustedProxyHops(envInput) === null) {
    return false;
  }

  if (!validateUpstreamHostList(envInput.TRUSTED_PROXY_UPSTREAM_HOSTS).valid) {
    return false;
  }

  if (envInput.NODE_ENV === "production") {
    return validateExplicitProxyAllowedHosts(envInput.ALLOWED_HOSTS).valid;
  }

  if (envInput.ALLOWED_HOSTS !== undefined && envInput.ALLOWED_HOSTS.trim().length > 0) {
    const parts = parseStrictCommaList(envInput.ALLOWED_HOSTS);
    if (!parts || parts.some((part) => validateAndNormalizeHost(part) === null)) {
      return false;
    }
  }

  return true;
}

export function isAllowedRequestHost(
  candidateHost: string | null,
  envInput: Record<string, string | undefined> = process.env
): boolean {
  const normalized = validateAndNormalizeHost(candidateHost);
  if (!normalized) return false;

  const { hosts, allowDevLoopback } = getAllowedHosts(envInput);
  if (hosts.has(normalized)) return true;
  if (allowDevLoopback && isLoopbackHost(normalized)) return true;
  return false;
}

function getTrustedUpstreamHosts(envInput: Record<string, string | undefined>): Set<string> {
  const checked = validateUpstreamHostList(envInput.TRUSTED_PROXY_UPSTREAM_HOSTS);
  return checked.valid ? checked.hosts : new Set<string>();
}

/**
 * Validates the upstream `Host` header when `TRUST_PROXY=true`.
 * Loopback hosts (`localhost`, `127.0.0.1`, `[::1]`, etc.) are unconditionally rejected:
 * a loopback `Host` header never proves proxy identity, and reversing proxies must
 * overwrite `Host` to a valid external hostname.
 */
export function isAcceptableUpstreamHost(
  rawHostHeader: string | null,
  envInput: Record<string, string | undefined> = process.env
): boolean {
  const normalized = validateAndNormalizeHost(rawHostHeader);
  if (!normalized) return false;
  if (isLoopbackHost(normalized)) {
    return false;
  }
  if (isAllowedRequestHost(normalized, envInput)) {
    return true;
  }
  return getTrustedUpstreamHosts(envInput).has(normalized);
}

interface ResolvedForwardedPair {
  valid: boolean;
  host: string | null;
  proto: "http" | "https" | null;
}

/**
 * Strictly requires BOTH `X-Forwarded-Host` and `X-Forwarded-Proto` when `TRUST_PROXY=true`,
 * validates zero empty items / duplicates / invalid hosts or protocols, and enforces matching
 * hop counts against `TRUSTED_PROXY_HOPS`.
 */
function resolveStrictForwardedPair(headers: Headers, hops: number): ResolvedForwardedPair {
  const rawForwardedHost = headers.get("x-forwarded-host");
  const rawForwardedProto = headers.get("x-forwarded-proto");

  if (rawForwardedHost === null || rawForwardedProto === null) {
    return { valid: false, host: null, proto: null };
  }

  const hostParts = parseStrictCommaList(rawForwardedHost);
  const protoParts = parseStrictCommaList(rawForwardedProto);
  if (!hostParts || !protoParts) {
    return { valid: false, host: null, proto: null };
  }

  if (hostParts.length !== hops || protoParts.length !== hops) {
    return { valid: false, host: null, proto: null };
  }

  const normalizedHosts: string[] = [];
  for (const part of hostParts) {
    const normalized = validateAndNormalizeHost(part);
    if (!normalized) {
      return { valid: false, host: null, proto: null };
    }
    normalizedHosts.push(normalized);
  }

  if (new Set(normalizedHosts).size !== normalizedHosts.length) {
    return { valid: false, host: null, proto: null };
  }

  const normalizedProtos: Array<"http" | "https"> = [];
  for (const part of protoParts) {
    const lower = part.toLowerCase();
    if (lower !== "http" && lower !== "https") {
      return { valid: false, host: null, proto: null };
    }
    normalizedProtos.push(lower);
  }

  // Since length === hops, outermost trusted hop index is parts.length - hops === 0
  return {
    valid: true,
    host: normalizedHosts[0] ?? null,
    proto: normalizedProtos[0] ?? null,
  };
}

export interface RequestHostValidationResult {
  allowed: boolean;
  host: string | null;
  protocol: "http" | "https";
  origin: string;
}

/**
 * Validates incoming request host & protocol headers (respecting `TRUST_PROXY`,
 * explicit boundary configuration, `TRUSTED_PROXY_HOPS`, and strict forwarded pairs)
 * against configured canonical origins and `ALLOWED_HOSTS`.
 * Never treats `AUTH_TRUST_HOST=true` or loopback `Host` headers as proxy trust.
 */
export function validateRequestHost(
  headers: Headers,
  fallbackProtocol: string,
  fallbackUrlHost?: string | null,
  envInput: Record<string, string | undefined> = process.env
): RequestHostValidationResult {
  const fallbackProto: "http" | "https" =
    fallbackProtocol.replace(":", "").toLowerCase() === "https" ? "https" : "http";

  const rawHost = headers.get("host");

  if (isTrustedProxyEnabled(envInput)) {
    const hops = parseTrustedProxyHops(envInput);
    if (hops === null || !hasTrustedProxyBoundaryConfig(envInput)) {
      return {
        allowed: false,
        host: null,
        protocol: fallbackProto,
        origin: resolveCanonicalOrigin(envInput),
      };
    }

    if (!isAcceptableUpstreamHost(rawHost, envInput)) {
      return {
        allowed: false,
        host: null,
        protocol: fallbackProto,
        origin: resolveCanonicalOrigin(envInput),
      };
    }

    const pair = resolveStrictForwardedPair(headers, hops);
    if (!pair.valid || !pair.host || !pair.proto || !isAllowedRequestHost(pair.host, envInput)) {
      return {
        allowed: false,
        host: pair.host,
        protocol: fallbackProto,
        origin: resolveCanonicalOrigin(envInput),
      };
    }

    return {
      allowed: true,
      host: pair.host,
      protocol: pair.proto,
      origin: `${pair.proto}://${pair.host}`,
    };
  }

  // TRUST_PROXY=false: ignore forwarded headers completely and validate Host (or synthetic test URL host)
  const candidateHost =
    rawHost !== null
      ? validateAndNormalizeHost(rawHost)
      : validateAndNormalizeHost(fallbackUrlHost ?? null);

  if (!candidateHost || !isAllowedRequestHost(candidateHost, envInput)) {
    return {
      allowed: false,
      host: candidateHost,
      protocol: fallbackProto,
      origin: resolveCanonicalOrigin(envInput),
    };
  }

  return {
    allowed: true,
    host: candidateHost,
    protocol: fallbackProto,
    origin: `${fallbackProto}://${candidateHost}`,
  };
}

export function resolveSanitizedHeaderHost(
  headers: Headers,
  envInput: Record<string, string | undefined> = process.env
): string | null {
  const validation = validateRequestHost(headers, "https:", null, envInput);
  return validation.allowed ? validation.host : null;
}

/**
 * Produces normalized request headers for downstream handlers so Auth.js never reads
 * unverified `x-forwarded-*` headers when `TRUST_PROXY` is disabled, and sees only
 * the hop-aligned validated host and protocol when `TRUST_PROXY=true`.
 */
export function buildSanitizedForwardHeaders(
  headers: Headers,
  validation: RequestHostValidationResult,
  envInput: Record<string, string | undefined> = process.env
): Headers {
  const sanitized = new Headers(headers);
  if (validation.host) {
    sanitized.set("host", validation.host);
  }
  if (hasTrustedProxyBoundaryConfig(envInput) && validation.allowed) {
    if (validation.host) {
      sanitized.set("x-forwarded-host", validation.host);
    } else {
      sanitized.delete("x-forwarded-host");
    }
    sanitized.set("x-forwarded-proto", validation.protocol);
  } else {
    sanitized.delete("x-forwarded-host");
    sanitized.delete("x-forwarded-proto");
    sanitized.delete("x-forwarded-for");
    sanitized.delete("x-real-ip");
  }
  return sanitized;
}

/**
 * Resolves the verified request host against configured canonical origins and `ALLOWED_HOSTS`,
 * rejecting unknown, incomplete, or spoofed `Host` / `X-Forwarded-Host` values (`null`).
 */
export function resolveSafeRequestHost(
  headers: Headers,
  envInput: Record<string, string | undefined> = process.env
): string | null {
  const result = validateRequestHost(headers, "https:", null, envInput);
  return result.allowed ? result.host : null;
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
  const rawForwardedHost = headers.get("x-forwarded-host");
  const rawForwardedProto = headers.get("x-forwarded-proto");
  const hasAnyRelevantHeader = Boolean(
    rawHost !== null ||
    (isTrustedProxyEnabled(envInput) && (rawForwardedHost !== null || rawForwardedProto !== null))
  );

  if (!hasAnyRelevantHeader) {
    return {
      origin: resolveCanonicalOrigin(envInput),
      untrustedHost: false,
    };
  }

  const result = validateRequestHost(headers, fallbackProtocol, null, envInput);
  return {
    origin: result.origin,
    untrustedHost: !result.allowed,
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
