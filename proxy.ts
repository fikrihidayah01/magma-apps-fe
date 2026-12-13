import { NextResponse, type NextRequest } from "next/server";
import { isBackendConfigured } from "@/lib/api/server";
import {
  BACKEND_SESSION_COOKIE_NAME,
  NO_STORE_HEADERS,
  SESSION_COOKIE_NAME,
  VALID_OPERATOR_SESSIONS,
} from "@/lib/auth/constants";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/monitoring",
  "/families",
  "/broadcast",
  "/analysis",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const liveBackend = isBackendConfigured();

  const hasOperatorSession = liveBackend
    ? (() => {
        const token = request.cookies.get(BACKEND_SESSION_COOKIE_NAME)?.value;
        return typeof token === "string" && token.trim().length > 0;
      })()
    : (() => {
        const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
        return (
          typeof sessionCookie === "string" &&
          VALID_OPERATOR_SESSIONS.has(sessionCookie)
        );
      })();

  if (pathname === "/") {
    return NextResponse.redirect(
      new URL(hasOperatorSession ? "/dashboard" : "/login", request.url)
    );
  }

  // In live mode, do not redirect /login -> /dashboard in proxy.ts based solely
  // on cookie presence; app/login/page.tsx verifies the token against BE /me
  // to avoid infinite redirect loops on expired or revoked cookies.
  if (!liveBackend && pathname === "/login" && hasOperatorSession) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  if (isProtectedPath(pathname)) {
    if (!hasOperatorSession) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    const response = NextResponse.next();
    response.headers.set("Cache-Control", NO_STORE_HEADERS["Cache-Control"]);
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/dashboard/:path*",
    "/monitoring/:path*",
    "/families/:path*",
    "/broadcast/:path*",
    "/analysis/:path*",
  ],
};
