import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AxiosError } from "axios";
import { NextRequest } from "next/server";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { BACKEND_SESSION_COOKIE_NAME } from "@/lib/api/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth/constants";
import {
  getOperatorSession,
  verifyLiveOperatorSession,
} from "@/lib/auth/session";
import { proxy } from "@/proxy";
import {
  EXPECTED_NO_STORE,
  getSetCookies,
  VALID_TOKEN,
  withEnvAndAxiosAdapter,
} from "./helpers/mockBackendAdapter";

function postJson(
  url: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {}
): Request {
  const origin = new URL(url).origin;
  return new Request(url, {
    method: "POST",
    headers: {
      Host: new URL(url).host,
      Origin: origin,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...extraHeaders,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Live Operator Auth BFF (/api/auth/*, getOperatorSession, proxy.ts)", () => {
  it("POST /api/auth/login forwards Origin, sets HttpOnly Secure cookie in prod, maps /me, and blocks autoLogin", async () => {
    await withEnvAndAxiosAdapter(
      {
        BACKEND_API_URL: "https://be.cuak.example.com",
        OPERATOR_WEB_ORIGIN: "https://console.cuak.example.com/",
        NODE_ENV: "production",
      },
      async (config) => {
        if (config.url === "/api/v1/operator/auth/login") {
          return {
            status: 200,
            statusText: "OK",
            headers: {
              "set-cookie": [
                `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}; Path=/api/v1/operator; Expires=Fri, 12 Dec 2026 22:00:00 GMT; HttpOnly; SameSite=Lax; Secure`,
              ],
            },
            data: {
              request_id: "req-login",
              payload: { expires_at: "2026-12-12T22:00:00Z" },
            },
          };
        }
        if (config.url === "/api/v1/operator/me") {
          return {
            status: 200,
            statusText: "OK",
            headers: {},
            data: {
              request_id: "req-me",
              payload: {
                id: "550e8400-e29b-41d4-a716-446655440000",
                username: "op_semeru",
                region_ids: ["kab-lumajang", "kab-malang"],
              },
            },
          };
        }
        return { status: 404, statusText: "Not Found", headers: {}, data: {} };
      },
      async (recorded) => {
        const autoRes = await loginPost(
          postJson("https://console.cuak.example.com/api/auth/login", {
            autoLogin: true,
            scenarioProfile: "operator_lumajang",
          })
        );
        assert.equal(autoRes.status, 403);
        assert.equal(recorded.length, 0);

        const loginRes = await loginPost(
          postJson("https://console.cuak.example.com/api/auth/login", {
            identifier: "op_semeru",
            passcode: "super-secure-pass",
          })
        );

        assert.equal(loginRes.status, 200);
        assert.equal(loginRes.headers.get("cache-control"), EXPECTED_NO_STORE);

        const body = (await loginRes.json()) as {
          operator: {
            id: string;
            name: string;
            role: string;
            allowedKabupatenIds: string[];
            isSimulated: boolean;
          };
          expiresAt: string;
        };
        assert.equal(body.operator.id, "550e8400-e29b-41d4-a716-446655440000");
        assert.equal(body.operator.name, "op_semeru");
        assert.equal(body.operator.role, "operator");
        assert.deepEqual(body.operator.allowedKabupatenIds, [
          "kab-lumajang",
          "kab-malang",
        ]);
        assert.equal(body.operator.isSimulated, false);
        assert.equal(body.expiresAt, "2026-12-12T22:00:00Z");

        assert.equal(recorded.length, 2);
        assert.equal(recorded[0].headers.origin, "https://console.cuak.example.com");
        assert.deepEqual(recorded[0].data, {
          username: "op_semeru",
          password: "super-secure-pass",
        });
        assert.equal(
          recorded[1].headers.cookie,
          `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}`
        );

        const setCookies = getSetCookies(loginRes);
        const liveCookie = setCookies.find((c) =>
          c.startsWith(`${BACKEND_SESSION_COOKIE_NAME}=`)
        );
        assert.ok(liveCookie);
        assert.match(liveCookie, new RegExp(`${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}`));
        assert.match(liveCookie, /Path=\//);
        assert.match(liveCookie, /HttpOnly/i);
        assert.match(liveCookie, /SameSite=Lax/i);
        assert.match(liveCookie, /Secure/i);

        const clearedSimCookie = setCookies.find((c) =>
          c.startsWith(`${SESSION_COOKIE_NAME}=`)
        );
        assert.ok(clearedSimCookie);
        assert.match(clearedSimCookie, /Max-Age=0/);
      }
    );
  });

  it("POST /api/auth/login propagates BE 401 and 429 Retry-After without setting cookies", async () => {
    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "http://localhost:8080", NODE_ENV: "test" },
      async (config) => {
        const payload = JSON.parse(String(config.data)) as { username: string };
        if (payload.username === "rate_limited") {
          return {
            status: 429,
            statusText: "Too Many Requests",
            headers: { "retry-after": "30" },
            data: {
              request_id: "req-rl",
              payload: { error: { code: 429, message: "Too Many Requests" } },
            },
          };
        }
        return {
          status: 401,
          statusText: "Unauthorized",
          headers: {},
          data: {
            request_id: "req-401",
            payload: {
              error: {
                code: 401,
                message: "authentication required or credentials invalid",
              },
            },
          },
        };
      },
      async () => {
        const res401 = await loginPost(
          postJson("http://localhost:3000/api/auth/login", {
            username: "bad",
            password: "wrong",
          })
        );
        assert.equal(res401.status, 401);
        assert.equal(getSetCookies(res401).length, 0);
        assert.equal(res401.headers.get("cache-control"), EXPECTED_NO_STORE);

        const res429 = await loginPost(
          postJson("http://localhost:3000/api/auth/login", {
            username: "rate_limited",
            password: "secret",
          })
        );
        assert.equal(res429.status, 429);
        assert.equal(res429.headers.get("retry-after"), "30");
        assert.equal(getSetCookies(res429).length, 0);
      }
    );
  });

  it("POST /api/auth/logout forwards Origin + cuak_operator and clears both cookies", async () => {
    await withEnvAndAxiosAdapter(
      {
        BACKEND_API_URL: "http://localhost:8080",
        OPERATOR_WEB_ORIGIN: "http://localhost:3000",
        NODE_ENV: "test",
      },
      async () => ({
        status: 200,
        statusText: "OK",
        headers: {},
        data: { request_id: "req-out", payload: { status: "logged_out" } },
      }),
      async (recorded) => {
        const res = await logoutPost(
          postJson("http://localhost:3000/api/auth/logout", undefined, {
            Cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}`,
          })
        );

        assert.equal(res.status, 200);
        assert.equal(res.headers.get("cache-control"), EXPECTED_NO_STORE);
        assert.equal(recorded.length, 1);
        assert.equal(recorded[0].url, "/api/v1/operator/auth/logout");
        assert.equal(recorded[0].headers.origin, "http://localhost:3000");
        assert.equal(
          recorded[0].headers.cookie,
          `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}`
        );

        const setCookies = getSetCookies(res);
        assert.ok(
          setCookies.some(
            (c) => c.startsWith(`${BACKEND_SESSION_COOKIE_NAME}=`) && /Max-Age=0/.test(c) && /Path=\//.test(c)
          )
        );
        assert.ok(
          setCookies.some(
            (c) => c.startsWith(`${SESSION_COOKIE_NAME}=`) && /Max-Age=0/.test(c) && /Path=\//.test(c)
          )
        );
      }
    );
  });

  it("GET /api/auth/me and getOperatorSession validate live session, fail closed, and support simulation", async () => {
    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "http://localhost:8080", NODE_ENV: "test" },
      async (config) => {
        if (config.headers?.Cookie === `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}`) {
          return {
            status: 200,
            statusText: "OK",
            headers: {},
            data: {
              request_id: "req-me",
              payload: { id: "op-1", username: "op_semeru", region_ids: ["3508"] },
            },
          };
        }
        if (config.headers?.Cookie === `${BACKEND_SESSION_COOKIE_NAME}=down_token`) {
          throw new AxiosError("connect ECONNREFUSED", "ECONNREFUSED");
        }
        return {
          status: 401,
          statusText: "Unauthorized",
          headers: {},
          data: {
            request_id: "req-401",
            payload: { error: { code: 401, message: "unauthorized" } },
          },
        };
      },
      async (recorded) => {
        const missingCookieRes = await meGet(new Request("http://localhost:3000/api/auth/me"));
        assert.equal(missingCookieRes.status, 401);
        assert.equal(missingCookieRes.headers.get("cache-control"), EXPECTED_NO_STORE);
        assert.equal(recorded.length, 0);

        const validReq = new Request("http://localhost:3000/api/auth/me", {
          headers: { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` },
        });
        const validRes = await meGet(validReq);
        assert.equal(validRes.status, 200);
        assert.equal(validRes.headers.get("cache-control"), EXPECTED_NO_STORE);
        const validBody = (await validRes.json()) as {
          operator: { id: string; name: string; allowedKabupatenIds: string[] };
        };
        assert.equal(validBody.operator.id, "op-1");
        assert.deepEqual(validBody.operator.allowedKabupatenIds, ["3508"]);

        const liveSession = await getOperatorSession(validReq);
        assert.equal(liveSession?.id, "op-1");
        assert.equal(liveSession?.isSimulated, false);

        const expiredReq = new Request("http://localhost:3000/api/auth/me", {
          headers: { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=expired_tok` },
        });
        const expiredRes = await meGet(expiredReq);
        assert.equal(expiredRes.status, 401);
        assert.ok(
          getSetCookies(expiredRes).some(
            (c) => c.startsWith(`${BACKEND_SESSION_COOKIE_NAME}=`) && /Max-Age=0/.test(c)
          )
        );
        assert.equal(await getOperatorSession(expiredReq), null);

        const unavailableRes = await meGet(
          new Request("http://localhost:3000/api/auth/me", {
            headers: { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=down_token` },
          })
        );
        assert.equal(unavailableRes.status, 503);
        assert.equal((await verifyLiveOperatorSession(VALID_TOKEN)).status, "authenticated");
      }
    );

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: undefined, NODE_ENV: "test" },
      null,
      async () => {
        const simReq = new Request("http://localhost:3000/api/auth/me", {
          headers: { Cookie: `${SESSION_COOKIE_NAME}=operator_lumajang` },
        });
        const simOk = await meGet(simReq);
        assert.equal(simOk.status, 200);
        assert.equal((await simOk.json()).operator.id, "op-sim-lmj-01");

        const simSession = await getOperatorSession(simReq);
        assert.ok(simSession);
        assert.equal(simSession.id, "op-sim-lmj-01");
      }
    );
  });

  it("proxy.ts enforces cuak_operator in live mode without /login redirect loop, and preserves simulation mode", async () => {
    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "http://localhost:8080" },
      null,
      async () => {
        const unauthDashboard = proxy(new NextRequest("http://localhost:3000/dashboard"));
        assert.equal(unauthDashboard.status, 307);
        assert.equal(
          new URL(unauthDashboard.headers.get("location") ?? "").pathname,
          "/login"
        );

        const authDashboard = proxy(
          new NextRequest("http://localhost:3000/dashboard", {
            headers: { cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` },
          })
        );
        assert.equal(authDashboard.status, 200);
        assert.equal(authDashboard.headers.get("cache-control"), EXPECTED_NO_STORE);

        // Must NOT redirect /login -> /dashboard in live mode even when cookie exists
        const loginWithCookie = proxy(
          new NextRequest("http://localhost:3000/login", {
            headers: { cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` },
          })
        );
        assert.equal(loginWithCookie.status, 200);
      }
    );

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: undefined },
      null,
      async () => {
        const simLoginWithCookie = proxy(
          new NextRequest("http://localhost:3000/login", {
            headers: { cookie: `${SESSION_COOKIE_NAME}=operator_lumajang` },
          })
        );
        assert.equal(simLoginWithCookie.status, 307);
        assert.equal(
          new URL(simLoginWithCookie.headers.get("location") ?? "").pathname,
          "/dashboard"
        );
      }
    );
  });
});
