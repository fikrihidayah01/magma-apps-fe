import { NextResponse } from "next/server";
import {
  backendRequest,
  isBackendConfigured,
  resolveBackendOrigin,
} from "@/lib/api/server";
import {
  BACKEND_SESSION_COOKIE_NAME,
  NO_STORE_HEADERS,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/constants";
import { assertSameOrigin, OriginGuardError } from "@/lib/auth/originGuard";
import { getLiveOperatorToken } from "@/lib/auth/session";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (error: unknown) {
    return NextResponse.json(
      {
        message:
          error instanceof OriginGuardError
            ? error.message
            : "Origin permintaan tidak diizinkan.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const liveBackend = isBackendConfigured();

  if (liveBackend) {
    try {
      const token = await getLiveOperatorToken(request);
      const origin = resolveBackendOrigin(request);
      await backendRequest({
        method: "POST",
        path: "/api/v1/operator/auth/logout",
        origin,
        operatorToken: token ?? undefined,
      });
    } catch {
      // Best-effort upstream revocation: always clear local session cookies.
    }
  }

  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.url.startsWith("https://");
  const secureLive = process.env.NODE_ENV === "production";

  const response = NextResponse.json(
    { ok: true },
    {
      status: 200,
      headers: NO_STORE_HEADERS,
    }
  );

  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: liveBackend ? secureLive : isHttps,
    path: "/",
    maxAge: 0,
  });

  if (liveBackend) {
    response.cookies.set(BACKEND_SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: secureLive,
      path: "/",
      maxAge: 0,
    });
  }

  return response;
}
