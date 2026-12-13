import { cookies } from "next/headers";
import {
  BackendApiError,
  backendRequest,
  extractCookieValue,
  isBackendConfigured,
} from "@/lib/api/server";
import {
  backendOperatorMeSchema,
  type BackendOperatorMe,
} from "@/lib/auth/backendSchemas";
import {
  BACKEND_SESSION_COOKIE_NAME,
  BE_SESSION_COOKIE_NAME,
  OPERATOR_ACCOUNTS,
  SESSION_COOKIE_NAME,
  VALID_OPERATOR_SESSIONS,
} from "@/lib/auth/constants";
import type { OperatorSession } from "@/types/cuak";

export {
  BACKEND_SESSION_COOKIE_NAME,
  BE_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
};

export type LiveSessionCheckResult =
  | { status: "authenticated"; session: OperatorSession }
  | { status: "unauthenticated" }
  | { status: "unavailable" };

export function mapBackendOperatorToSession(
  me: BackendOperatorMe
): OperatorSession {
  return {
    id: me.id,
    name: me.username,
    email: me.username,
    agencyLabel: "Operator Command Center",
    role: "operator",
    allowedKabupatenIds: me.region_ids,
    isSimulated: false,
  };
}

async function readCookieFromRequestOrStore(
  cookieName: string,
  request?: Request
): Promise<string | null> {
  if (request) {
    const cookieHeader = request.headers.get("cookie");
    if (cookieHeader !== null) {
      return extractCookieValue(cookieHeader, cookieName);
    }
  }

  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(cookieName)?.value;
    if (!raw) return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch (error: unknown) {
    if (request) {
      return null;
    }
    throw error;
  }
}

export async function getLiveOperatorToken(
  request?: Request
): Promise<string | null> {
  return readCookieFromRequestOrStore(BACKEND_SESSION_COOKIE_NAME, request);
}

export async function verifyLiveOperatorSession(
  tokenOrOptions?: string | { token?: string; request?: Request }
): Promise<LiveSessionCheckResult> {
  const opts =
    typeof tokenOrOptions === "string"
      ? { token: tokenOrOptions }
      : (tokenOrOptions ?? {});
  const token =
    opts.token !== undefined
      ? opts.token.trim() || null
      : await getLiveOperatorToken(opts.request);

  if (!token) {
    return { status: "unauthenticated" };
  }

  try {
    const response = await backendRequest<unknown>({
      method: "GET",
      path: "/api/v1/operator/me",
      operatorToken: token,
      fallbackMessage: "Gagal memverifikasi sesi operator.",
    });

    const parsed = backendOperatorMeSchema.safeParse(response.payload);
    if (!parsed.success) {
      return { status: "unavailable" };
    }

    return {
      status: "authenticated",
      session: mapBackendOperatorToSession(parsed.data),
    };
  } catch (error: unknown) {
    if (
      error instanceof BackendApiError &&
      (error.status === 401 || error.status === 403)
    ) {
      return { status: "unauthenticated" };
    }
    return { status: "unavailable" };
  }
}

export async function getOperatorSession(
  request?: Request
): Promise<OperatorSession | null> {
  if (isBackendConfigured()) {
    const result = await verifyLiveOperatorSession({ request });
    return result.status === "authenticated" ? result.session : null;
  }

  const rawValue = await readCookieFromRequestOrStore(
    SESSION_COOKIE_NAME,
    request
  );

  if (!rawValue || !VALID_OPERATOR_SESSIONS.has(rawValue)) {
    return null;
  }

  return OPERATOR_ACCOUNTS[rawValue as "operator_lumajang" | "operator_sleman"];
}
