export interface ExtractedSetCookie {
  value: string;
  expires?: Date;
  maxAge?: number;
}

export function extractCookieValue(
  cookieHeader: string | null | undefined,
  cookieName: string
): string | null {
  if (!cookieHeader) return null;

  const segments = cookieHeader.split(";");
  for (const segment of segments) {
    const eqIndex = segment.indexOf("=");
    if (eqIndex <= 0) continue;
    const name = segment.slice(0, eqIndex).trim();
    if (name !== cookieName) continue;
    const value = segment.slice(eqIndex + 1).trim();
    return value.length > 0 ? value : null;
  }

  return null;
}

function splitCombinedSetCookieString(raw: string): string[] {
  const results: string[] = [];
  let start = 0;

  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] !== ",") continue;

    let j = i + 1;
    while (j < raw.length && raw[j] === " ") {
      j += 1;
    }

    const nextSemi = raw.indexOf(";", j);
    const nextComma = raw.indexOf(",", j);
    const sliceEnd =
      nextSemi === -1
        ? nextComma === -1
          ? raw.length
          : nextComma
        : nextComma === -1
          ? nextSemi
          : Math.min(nextSemi, nextComma);

    const candidate = raw.slice(j, sliceEnd);
    const eqIdx = candidate.indexOf("=");
    if (eqIdx > 0 && !/\s/.test(candidate.slice(0, eqIdx))) {
      results.push(raw.slice(start, i).trim());
      start = j;
    }
  }

  const tail = raw.slice(start).trim();
  if (tail.length > 0) {
    results.push(tail);
  }
  return results;
}

function normalizeSetCookieItems(items: unknown[]): string[] {
  return items.flatMap((item) =>
    typeof item === "string" ? splitCombinedSetCookieString(item) : []
  );
}

function readSetCookieList(headers: unknown): string[] {
  if (!headers || typeof headers !== "object") return [];

  const maybeHeaders = headers as {
    getSetCookie?: () => unknown;
    get?: (name: string) => unknown;
  };

  if (typeof maybeHeaders.getSetCookie === "function") {
    const list = maybeHeaders.getSetCookie();
    if (Array.isArray(list)) {
      return normalizeSetCookieItems(list);
    }
  }

  if (typeof maybeHeaders.get === "function") {
    const val = maybeHeaders.get("set-cookie");
    if (Array.isArray(val)) {
      return normalizeSetCookieItems(val);
    }
    if (typeof val === "string") {
      return splitCombinedSetCookieString(val);
    }
  }

  for (const [key, value] of Object.entries(
    headers as Record<string, unknown>
  )) {
    if (key.toLowerCase() !== "set-cookie") continue;
    if (Array.isArray(value)) {
      return normalizeSetCookieItems(value);
    }
    if (typeof value === "string") {
      return splitCombinedSetCookieString(value);
    }
  }

  return [];
}

export function extractSetCookieToken(
  headers: unknown,
  cookieName: string
): ExtractedSetCookie | null {
  const entries = readSetCookieList(headers);
  let latest: ExtractedSetCookie | null = null;

  for (const entry of entries) {
    const parts = entry.split(";");
    const pair = parts[0] ?? "";
    const eqIndex = pair.indexOf("=");
    if (eqIndex <= 0) continue;

    const name = pair.slice(0, eqIndex).trim();
    if (name !== cookieName) continue;

    const value = pair.slice(eqIndex + 1).trim();
    if (!value) {
      latest = null;
      continue;
    }

    let expires: Date | undefined;
    let maxAge: number | undefined;

    for (const attr of parts.slice(1)) {
      const attrEq = attr.indexOf("=");
      if (attrEq <= 0) continue;
      const attrName = attr.slice(0, attrEq).trim().toLowerCase();
      const attrVal = attr.slice(attrEq + 1).trim();

      if (attrName === "max-age") {
        const parsedAge = Number.parseInt(attrVal, 10);
        if (Number.isFinite(parsedAge)) {
          maxAge = parsedAge;
        }
      } else if (attrName === "expires") {
        const parsedDate = new Date(attrVal);
        if (!Number.isNaN(parsedDate.getTime())) {
          expires = parsedDate;
        }
      }
    }

    latest = { value, expires, maxAge };
  }

  return latest;
}
