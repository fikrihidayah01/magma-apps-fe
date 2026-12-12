import { NextResponse } from "next/server";
import {
  OPERATOR_ACCOUNTS,
  resolveOperatorProfileByIdentifier,
  SESSION_COOKIE_NAME,
  type OperatorProfileKey,
} from "@/lib/auth/constants";
import { isLocalhostRequest } from "@/lib/auth/localhostGuard";
import { assertSameOrigin, OriginGuardError } from "@/lib/auth/originGuard";
import {
  localhostAutoLoginSchema,
  loginPayloadSchema,
} from "@/lib/validation/schemas";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
};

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
