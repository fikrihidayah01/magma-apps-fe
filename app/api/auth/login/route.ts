import { NextResponse } from "next/server";
import {
  BackendApiError,
  backendRequest,
  extractSetCookieToken,
  isBackendConfigured,
  resolveBackendOrigin,
} from "@/lib/api/server";
import {
  backendLoginPayloadSchema,
  liveLoginPayloadSchema,
} from "@/lib/auth/backendSchemas";
import {
  BACKEND_SESSION_COOKIE_NAME,
  NO_STORE_HEADERS,
  OPERATOR_ACCOUNTS,
  resolveOperatorProfileByIdentifier,
  SESSION_COOKIE_NAME,
  type OperatorProfileKey,
} from "@/lib/auth/constants";
import { isLocalhostRequest } from "@/lib/auth/localhostGuard";
import { assertSameOrigin, OriginGuardError } from "@/lib/auth/originGuard";
import { verifyLiveOperatorSession } from "@/lib/auth/session";
import {
  localhostAutoLoginSchema,
  loginPayloadSchema,
} from "@/lib/validation/schemas";

async function handleLiveLogin(
  request: Request,
  body: unknown,
  isAutoLoginRequest: boolean
): Promise<NextResponse> {
  if (isAutoLoginRequest) {
    return NextResponse.json(
      {
        message:
          "Auto-login lokal dinonaktifkan saat mode backend live aktif.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = liveLoginPayloadSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Data login tidak valid.";
    return NextResponse.json(
      { message: firstIssue },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const origin = resolveBackendOrigin(request);
    const loginRes = await backendRequest<unknown>({
      method: "POST",
      path: "/api/v1/operator/auth/login",
      data: {
        username: parsed.data.username,
        password: parsed.data.password,
      },
      origin,
      fallbackMessage:
        "Kredensial operator tidak valid atau layanan autentikasi menolak akses.",
    });

    const extracted = extractSetCookieToken(
      loginRes.headers,
      BACKEND_SESSION_COOKIE_NAME
    );
    if (!extracted) {
      return NextResponse.json(
        { message: "Sesi operator gagal diterbitkan oleh layanan backend." },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    const sessionCheck = await verifyLiveOperatorSession({
      token: extracted.value,
    });
    if (sessionCheck.status === "unavailable") {
      return NextResponse.json(
        { message: "Gagal memverifikasi profil operator dari layanan backend." },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }
    if (sessionCheck.status !== "authenticated") {
      return NextResponse.json(
        { message: "Sesi operator tidak valid atau tidak berwenang." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    if (sessionCheck.session.role !== "operator") {
      return NextResponse.json(
        {
          message:
            "Akses ditolak: akun tidak memiliki izin operator Command Center.",
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const parsedPayload = backendLoginPayloadSchema.safeParse(loginRes.payload);
    const expiresAt =
      (parsedPayload.success ? parsedPayload.data.expires_at : undefined) ??
      extracted.expires?.toISOString() ??
      null;

    const response = NextResponse.json(
      {
        operator: sessionCheck.session,
        expiresAt,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );

    const isProd = process.env.NODE_ENV === "production";
    response.cookies.set(BACKEND_SESSION_COOKIE_NAME, extracted.value, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/",
      ...(extracted.expires
        ? { expires: extracted.expires }
        : { maxAge: extracted.maxAge ?? 60 * 60 * 8 }),
    });

    response.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/",
      maxAge: 0,
    });

    return response;
  } catch (error: unknown) {
    if (error instanceof BackendApiError) {
      const headers: Record<string, string> = { ...NO_STORE_HEADERS };
      if (error.retryAfter) {
        headers["Retry-After"] = error.retryAfter;
      }
      return NextResponse.json(
        { message: error.message },
        { status: error.status, headers }
      );
    }

    return NextResponse.json(
      { message: "Terjadi kesalahan saat memproses login operator." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Format permintaan tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const isAutoLoginRequest =
    typeof body === "object" &&
    body !== null &&
    "autoLogin" in body &&
    (body as { autoLogin?: unknown }).autoLogin === true;

  if (isBackendConfigured()) {
    return handleLiveLogin(request, body, isAutoLoginRequest);
  }

  let profileKey: OperatorProfileKey;

  if (isAutoLoginRequest) {
    if (!isLocalhostRequest(request)) {
      return NextResponse.json(
        { message: "Auto-login hanya tersedia di lingkungan localhost." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const parsedAuto = localhostAutoLoginSchema.safeParse(body);
    if (!parsedAuto.success) {
      const firstIssue =
        parsedAuto.error.issues[0]?.message ?? "Data auto-login tidak valid.";
      return NextResponse.json(
        { message: firstIssue },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    profileKey = parsedAuto.data.scenarioProfile;
  } else {
    const parsed = loginPayloadSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue =
        parsed.error.issues[0]?.message ?? "Data login tidak valid.";
      return NextResponse.json(
        { message: firstIssue },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const resolved = resolveOperatorProfileByIdentifier(parsed.data.identifier);
    if (!resolved) {
      return NextResponse.json(
        {
          message:
            "Kredensial operator tidak dikenali. Periksa kembali email atau username Anda.",
        },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    profileKey = resolved;
  }

  const profile = OPERATOR_ACCOUNTS[profileKey];
  if (profile.role !== "operator") {
    return NextResponse.json(
      {
        message:
          "Akses ditolak: akun aplikasi mobile tidak memiliki izin operator Command Center.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const response = NextResponse.json(
    {
      operator: profile,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );

  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.url.startsWith("https://");

  response.cookies.set(SESSION_COOKIE_NAME, profileKey, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  return response;
}
