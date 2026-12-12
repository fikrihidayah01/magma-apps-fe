const LOCALHOST_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1"]);

/**
 * Checks whether a hostname resolves strictly to a local loopback host.
 */
export function isLocalhostHostname(hostname: string): boolean {
  const trimmed = hostname.trim().toLowerCase();
  if (!trimmed) {
    return false;
  }

  const normalized =
    trimmed.startsWith("[") && trimmed.endsWith("]")
      ? trimmed.slice(1, -1)
      : trimmed;

  return LOCALHOST_HOSTNAMES.has(normalized);
}

/**
 * Validates a Host or X-Forwarded-Host header value against localhost hosts only.
 */
export function isLocalhostHostHeader(rawHost: string | null): boolean {
  if (!rawHost) {
    return false;
  }

  const segments = rawHost.split(",");
  if (segments.length === 0) {
    return false;
  }

  for (const segment of segments) {
    const trimmed = segment.trim();
    if (!trimmed) {
      return false;
    }

    try {
      const parsed = new URL(`http://${trimmed}`);
      if (
        parsed.username !== "" ||
        parsed.password !== "" ||
        parsed.pathname !== "/" ||
        parsed.search !== "" ||
        parsed.hash !== "" ||
        !isLocalhostHostname(parsed.hostname)
      ) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Determines whether request headers originate from a localhost host.
 */
export function isLocalhostHeaders(headerStore: Pick<Headers, "get">): boolean {
  const host = headerStore.get("host");
  const forwardedHost = headerStore.get("x-forwarded-host");

  if (forwardedHost && forwardedHost.trim().length > 0) {
    return (
      isLocalhostHostHeader(forwardedHost) &&
      (host && host.trim().length > 0 ? isLocalhostHostHeader(host) : true)
    );
  }

  if (host && host.trim().length > 0) {
    return isLocalhostHostHeader(host);
  }

  return false;
}

/**
 * Validates that an incoming Request is strictly targeting localhost across headers, URL, Origin, and Referer.
 */
export function isLocalhostRequest(request: Request): boolean {
  if (!isLocalhostHeaders(request.headers)) {
    return false;
  }

  let parsedRequestUrl: URL;
  try {
    parsedRequestUrl = new URL(request.url);
  } catch {
    return false;
  }

  if (!isLocalhostHostname(parsedRequestUrl.hostname)) {
    return false;
  }

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    try {
      const originUrl = new URL(originHeader);
      if (!isLocalhostHostname(originUrl.hostname)) {
        return false;
      }
    } catch {
      return false;
    }
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      const refererUrl = new URL(refererHeader);
      if (!isLocalhostHostname(refererUrl.hostname)) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}
