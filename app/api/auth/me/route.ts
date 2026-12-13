import { NextResponse } from "next/server";
import { isBackendConfigured } from "@/lib/api/server";
import {
  BACKEND_SESSION_COOKIE_NAME,
  NO_STORE_HEADERS,
} from "@/lib/auth/constants";
import {
  getLiveOperatorToken,
  getOperatorSession,
  verifyLiveOperatorSession,
} from "@/lib/auth/session";

export async function GET(request: Request) {
  if (isBackendConfigured()) {
    const result = await verifyLiveOperatorSession({ request });
    if (result.status === "authenticated") {
      return NextResponse.json(
        { operator: result.session },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (result.status === "unavailable") {
      return NextResponse.json(
        { message: "Layanan verifikasi sesi sedang tidak tersedia." },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const response = NextResponse.json(
      { message: "Sesi operator tidak aktif atau tidak berwenang." },
      { status: 401, headers: NO_STORE_HEADERS }
    );

    const staleToken = await getLiveOperatorToken(request);
    if (staleToken) {
      response.cookies.set(BACKEND_SESSION_COOKIE_NAME, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 0,
      });
    }

    return response;
  }

  const session = await getOperatorSession(request);
  if (!session || session.role !== "operator") {
    return NextResponse.json(
      { message: "Sesi operator tidak aktif atau tidak berwenang." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { operator: session },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
