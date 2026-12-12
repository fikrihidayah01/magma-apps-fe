import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from "axios";
import {
  BACKEND_SESSION_COOKIE_NAME,
  BackendApiError,
  extractCookieValue,
  extractSetCookieToken,
  getBackendBaseUrl,
  isBackendConfigured,
  normalizeBackendError,
  resolveBackendOrigin,
  unwrapBackendEnvelope,
} from "@/lib/api/server";
import {
  VALID_TOKEN,
  withEnvAndAxiosAdapter,
} from "./helpers/mockBackendAdapter";

function makeAxiosStatusError(status: number, message: string): AxiosError {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
  return new AxiosError("fail", "ERR_BAD_REQUEST", config, undefined, {
    status,
    statusText: "Error",
    headers: {},
    config,
    data: {
      request_id: `req-${status}`,
      payload: { error: { code: status, message } },
    },
  });
}

describe("lib/api/server helpers and lib/auth/cookieHeader", () => {
  it("validates BACKEND_API_URL, enforces HTTPS in production, and strips trailing slashes", async () => {
    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "   ", NODE_ENV: "test" },
      null,
      async () => {
        assert.equal(isBackendConfigured(), false);
        assert.throws(
          () => getBackendBaseUrl(),
          (err: unknown) => err instanceof BackendApiError && err.status === 503
        );
      }
    );

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "http://localhost:8080/api///", NODE_ENV: "development" },
      null,
      async () => {
        assert.equal(isBackendConfigured(), true);
        assert.equal(getBackendBaseUrl(), "http://localhost:8080/api");
      }
    );

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "http://localhost:8080", NODE_ENV: "production" },
      null,
      async () => {
        assert.equal(isBackendConfigured(), true);
        assert.throws(
          () => getBackendBaseUrl(),
          (err: unknown) => err instanceof BackendApiError && err.status === 503
        );
      }
    );

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "https://api.cuak.example.com/", NODE_ENV: "production" },
      null,
      async () => {
        assert.equal(getBackendBaseUrl(), "https://api.cuak.example.com");
      }
    );

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "not-a-valid-url", NODE_ENV: "test" },
      null,
      async () => {
        assert.equal(isBackendConfigured(), true);
        assert.throws(
          () => getBackendBaseUrl(),
          (err: unknown) =>
            err instanceof BackendApiError &&
            err.status === 503 &&
            !err.message.includes("not-a-valid-url")
        );
      }
    );
  });

  it("resolves Origin with OPERATOR_WEB_ORIGIN priority and request fallback", async () => {
    await withEnvAndAxiosAdapter(
      {
        BACKEND_API_URL: "http://localhost:8080",
        OPERATOR_WEB_ORIGIN: "https://console.cuak.example.com/",
      },
      null,
      async () => {
        const req = new Request("http://localhost:3000/api/auth/login", {
          headers: { origin: "http://localhost:3000" },
        });
        assert.equal(resolveBackendOrigin(req), "https://console.cuak.example.com");
      }
    );

    await withEnvAndAxiosAdapter(
      {
        BACKEND_API_URL: "http://localhost:8080",
        OPERATOR_WEB_ORIGIN: undefined,
      },
      null,
      async () => {
        const req = new Request("http://internal:3000/api/auth/login", {
          headers: {
            "x-forwarded-proto": "https",
            "x-forwarded-host": "ops.cuak.id",
          },
        });
        assert.equal(resolveBackendOrigin(req), "https://ops.cuak.id");
      }
    );
  });

  it("extracts cuak_operator Set-Cookie safely across Expires commas and clearing/overwrite headers", () => {
    const combined =
      `other=1; Path=/, ${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}; Path=/api/v1/operator; Expires=Fri, 12 Dec 2026 22:00:00 GMT; Max-Age=28800; HttpOnly; SameSite=Lax`;
    const parsedFromString = extractSetCookieToken(
      { "set-cookie": combined },
      BACKEND_SESSION_COOKIE_NAME
    );
    assert.ok(parsedFromString);
    assert.equal(parsedFromString.value, VALID_TOKEN);
    assert.equal(parsedFromString.maxAge, 28800);
    assert.equal(
      parsedFromString.expires?.toISOString(),
      "2026-12-12T22:00:00.000Z"
    );

    const headers = new AxiosHeaders();
    headers.set("set-cookie", [
      `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}; Path=/api/v1/operator; HttpOnly`,
    ]);
    assert.equal(
      extractSetCookieToken(headers, BACKEND_SESSION_COOKIE_NAME)?.value,
      VALID_TOKEN
    );
    assert.equal(
      extractCookieValue(
        `foo=bar; ${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}`,
        BACKEND_SESSION_COOKIE_NAME
      ),
      VALID_TOKEN
    );

    const clearThenSet = extractSetCookieToken(
      {
        "set-cookie": [
          `${BACKEND_SESSION_COOKIE_NAME}=; Path=/; Max-Age=0`,
          `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}; Path=/api/v1/operator; Max-Age=3600; HttpOnly`,
        ],
      },
      BACKEND_SESSION_COOKIE_NAME
    );
    assert.ok(clearThenSet);
    assert.equal(clearThenSet.value, VALID_TOKEN);
    assert.equal(clearThenSet.maxAge, 3600);

    const setThenClear = extractSetCookieToken(
      {
        "set-cookie": [
          `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}; Path=/api/v1/operator; HttpOnly`,
          `${BACKEND_SESSION_COOKIE_NAME}=; Path=/; Max-Age=0`,
        ],
      },
      BACKEND_SESSION_COOKIE_NAME
    );
    assert.equal(setThenClear, null);

    const commaClearThenSet =
      `${BACKEND_SESSION_COOKIE_NAME}=; Path=/api/v1/operator; Expires=Thu, 01 Jan 1970 00:00:01 GMT, ` +
      `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}; Path=/api/v1/operator; Expires=Wed, 13 Dec 2026 08:00:00 GMT; Max-Age=7200; HttpOnly`;
    const commaSetThenClear =
      `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}; Path=/api/v1/operator; Expires=Wed, 13 Dec 2026 08:00:00 GMT; HttpOnly, ` +
      `${BACKEND_SESSION_COOKIE_NAME}=; Path=/api/v1/operator; Expires=Thu, 01 Jan 1970 00:00:01 GMT`;

    const axiosClearThenSet = extractSetCookieToken(
      new AxiosHeaders({ "set-cookie": commaClearThenSet }),
      BACKEND_SESSION_COOKIE_NAME
    );
    assert.ok(axiosClearThenSet);
    assert.equal(axiosClearThenSet.value, VALID_TOKEN);
    assert.equal(axiosClearThenSet.maxAge, 7200);
    assert.equal(
      extractSetCookieToken(
        new AxiosHeaders({ "set-cookie": commaSetThenClear }),
        BACKEND_SESSION_COOKIE_NAME
      ),
      null
    );

    const webHeadersClearThenSet = new Headers();
    webHeadersClearThenSet.append("set-cookie", commaClearThenSet);
    const extractedWebClearThenSet = extractSetCookieToken(
      webHeadersClearThenSet,
      BACKEND_SESSION_COOKIE_NAME
    );
    assert.ok(extractedWebClearThenSet);
    assert.equal(extractedWebClearThenSet.value, VALID_TOKEN);

    const webHeadersSetThenClear = new Headers();
    webHeadersSetThenClear.append("set-cookie", commaSetThenClear);
    assert.equal(
      extractSetCookieToken(
        webHeadersSetThenClear,
        BACKEND_SESSION_COOKIE_NAME
      ),
      null
    );
  });

  it("unwraps backend envelopes and normalizes errors while redacting hosts, URIs, stacks, and panics", async () => {
    assert.deepEqual(
      unwrapBackendEnvelope({ request_id: "req-1", payload: { ok: true } }),
      { ok: true }
    );
    assert.throws(
      () => unwrapBackendEnvelope({ wrong: true }),
      (err: unknown) => err instanceof BackendApiError && err.status === 502
    );

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "https://secret-internal-be.internal:8443/api" },
      null,
      async () => {
        const timeoutErr = new AxiosError("timeout", "ECONNABORTED");
        assert.equal(normalizeBackendError(timeoutErr, "Fallback").status, 503);

        const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
        const rateLimitErr = new AxiosError("Too Many", "ERR_BAD_REQUEST", config, undefined, {
          status: 429,
          statusText: "Too Many Requests",
          headers: { "retry-after": "45" },
          config,
          data: {
            request_id: "req-429",
            payload: { error: { code: 429, message: "Terlalu banyak percobaan login." } },
          },
        });
        const normalized429 = normalizeBackendError(rateLimitErr, "Fallback");
        assert.equal(normalized429.status, 429);
        assert.equal(normalized429.retryAfter, "45");
        assert.equal(normalized429.message, "Terlalu banyak percobaan login.");

        const fallback = "Permintaan tidak valid.";
        const leakyMessages = [
          "Cannot reach https://secret-internal-be.internal:8443/token",
          "dial tcp SECRET-INTERNAL-BE.INTERNAL:8443: i/o timeout",
          "upstream host secret-internal-be.internal refused connection",
          "postgres://admin:supersecret@db.internal:5432/cuak",
          "redis://default:pass@cache.internal:6379/0",
          "Crash\n  at handler (/srv/app.js:10:2)",
          "Crash\r\n\tat handler (/srv/app.js:10:2)",
          "panic: runtime error\n\ngoroutine 42 [running]:",
          `invalid ${BACKEND_SESSION_COOKIE_NAME}=secret-token`,
          "rejected Bearer super-secret-jwt",
        ];

        for (const leaky of leakyMessages) {
          const normalized = normalizeBackendError(makeAxiosStatusError(400, leaky), fallback);
          assert.equal(normalized.status, 400);
          assert.equal(normalized.message, fallback, `Expected redaction for: ${leaky}`);
        }
      }
    );

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "https://be:8443" },
      null,
      async () => {
        const fallback = "Permintaan tidak valid.";
        const shortHostPort = normalizeBackendError(
          makeAxiosStatusError(400, "dial tcp be:8443 failed"),
          fallback
        );
        assert.equal(shortHostPort.message, fallback);

        const safeShortWord = normalizeBackendError(
          makeAxiosStatusError(422, "Region cannot be empty."),
          fallback
        );
        assert.equal(safeShortWord.message, "Region cannot be empty.");
      }
    );
  });
});
