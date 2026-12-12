import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST as postLogin } from "@/app/api/auth/login/route";
import {
  isLocalhostHostHeader,
  isLocalhostHeaders,
  isLocalhostHostname,
  isLocalhostRequest,
} from "@/lib/auth/localhostGuard";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";

function createAutoLoginRequest(options: {
  url?: string;
  host?: string;
  forwardedHost?: string;
  origin?: string;
  referer?: string;
  scenarioProfile: string;
}) {
  const headers = new Headers({
    "Content-Type": "application/json",
  });

  if (options.host !== undefined) {
    headers.set("host", options.host);
  }
  if (options.forwardedHost !== undefined) {
    headers.set("x-forwarded-host", options.forwardedHost);
  }
  if (options.origin !== undefined) {
    headers.set("origin", options.origin);
  }
  if (options.referer !== undefined) {
    headers.set("referer", options.referer);
  }

  return new Request(options.url ?? "http://localhost:3000/api/auth/login", {
    method: "POST",
    headers,
    body: JSON.stringify({
      autoLogin: true,
      scenarioProfile: options.scenarioProfile,
    }),
  });
}

describe("localhostGuard", () => {
  it("accepts loopback hostnames and rejects non-localhost hostnames", () => {
    assert.equal(isLocalhostHostname("localhost"), true);
    assert.equal(isLocalhostHostname("LOCALHOST"), true);
    assert.equal(isLocalhostHostname("127.0.0.1"), true);
    assert.equal(isLocalhostHostname("::1"), true);
    assert.equal(isLocalhostHostname("[::1]"), true);

    assert.equal(isLocalhostHostname(""), false);
    assert.equal(isLocalhostHostname("cuak.example.com"), false);
    assert.equal(isLocalhostHostname("localhost.evil.com"), false);
    assert.equal(isLocalhostHostname("127.0.0.2"), false);
  });

  it("validates Host headers strictly", () => {
    assert.equal(isLocalhostHostHeader("localhost"), true);
    assert.equal(isLocalhostHostHeader("localhost:3000"), true);
    assert.equal(isLocalhostHostHeader("127.0.0.1:3000"), true);
    assert.equal(isLocalhostHostHeader("[::1]:3000"), true);

    assert.equal(isLocalhostHostHeader(null), false);
    assert.equal(isLocalhostHostHeader(""), false);
    assert.equal(isLocalhostHostHeader("cuak.example.com"), false);
    assert.equal(isLocalhostHostHeader("localhost.evil.com:3000"), false);
    assert.equal(isLocalhostHostHeader("localhost@evil.com"), false);
    assert.equal(isLocalhostHostHeader("localhost:3000, cuak.example.com"), false);
  });

  it("rejects spoofed x-forwarded-host combinations and missing headers", () => {
    assert.equal(isLocalhostHeaders(new Headers()), false);
    assert.equal(
      isLocalhostHeaders(new Headers({ host: "localhost:3000" })),
      true
    );
    assert.equal(
      isLocalhostHeaders(
        new Headers({
          host: "cuak.example.com",
          "x-forwarded-host": "localhost:3000",
        })
      ),
      false
    );
    assert.equal(
      isLocalhostHeaders(
        new Headers({
          host: "localhost:3000",
          "x-forwarded-host": "cuak.example.com",
        })
      ),
      false
    );
  });

  it("checks Request URL, Origin, and Referer hostnames", () => {
    const validReq = createAutoLoginRequest({
      host: "127.0.0.1:3000",
      url: "http://127.0.0.1:3000/api/auth/login",
      origin: "http://127.0.0.1:3000",
      referer: "http://127.0.0.1:3000/login",
      scenarioProfile: "operator_lumajang",
    });
    assert.equal(isLocalhostRequest(validReq), true);

    const badOriginReq = createAutoLoginRequest({
      host: "localhost:3000",
      origin: "https://cuak.example.com",
      scenarioProfile: "operator_lumajang",
    });
    assert.equal(isLocalhostRequest(badOriginReq), false);

    const badRefererReq = createAutoLoginRequest({
      host: "localhost:3000",
      referer: "https://cuak.example.com/login",
      scenarioProfile: "operator_lumajang",
    });
    assert.equal(isLocalhostRequest(badRefererReq), false);
  });
});

describe("POST /api/auth/login localhost auto-login", () => {
  it("logs in operator_lumajang on localhost and sets HttpOnly session cookie", async () => {
    const req = createAutoLoginRequest({
      host: "localhost:3000",
      origin: "http://localhost:3000",
      scenarioProfile: "operator_lumajang",
    });

    const res = await postLogin(req);
    assert.equal(res.status, 200);

    const body = (await res.json()) as {
      operator: { id: string; role: string; email: string };
    };
    assert.equal(body.operator.id, "op-sim-lmj-01");
    assert.equal(body.operator.role, "operator");
    assert.equal(body.operator.email, "operator.lumajang@cuak.id");

    const setCookie = res.headers.get("set-cookie") ?? "";
    assert.match(setCookie, new RegExp(`${SESSION_COOKIE_NAME}=operator_lumajang`));
    assert.match(setCookie, /HttpOnly/i);
  });

  it("logs in operator_sleman on localhost and sets HttpOnly session cookie", async () => {
    const req = createAutoLoginRequest({
      host: "127.0.0.1:3000",
      url: "http://127.0.0.1:3000/api/auth/login",
      origin: "http://127.0.0.1:3000",
      scenarioProfile: "operator_sleman",
    });

    const res = await postLogin(req);
    assert.equal(res.status, 200);

    const body = (await res.json()) as {
      operator: { id: string; role: string; email: string };
    };
    assert.equal(body.operator.id, "op-sim-slm-01");
    assert.equal(body.operator.role, "operator");
    assert.equal(body.operator.email, "operator.sleman@cuak.id");

    const setCookie = res.headers.get("set-cookie") ?? "";
    assert.match(setCookie, new RegExp(`${SESSION_COOKIE_NAME}=operator_sleman`));
  });

  it("returns 403 and sets no session cookie for mobile_denied auto-login", async () => {
    const req = createAutoLoginRequest({
      host: "localhost:3000",
      origin: "http://localhost:3000",
      scenarioProfile: "mobile_denied",
    });

    const res = await postLogin(req);
    assert.equal(res.status, 403);
    assert.equal(res.headers.get("set-cookie"), null);
  });

  it("rejects auto-login when Host or X-Forwarded-Host is non-localhost", async () => {
    const remoteHostReq = createAutoLoginRequest({
      host: "cuak.example.com",
      url: "https://cuak.example.com/api/auth/login",
      origin: "https://cuak.example.com",
      scenarioProfile: "operator_lumajang",
    });
    const res1 = await postLogin(remoteHostReq);
    assert.equal(res1.status, 403);
    assert.equal(res1.headers.get("set-cookie"), null);

    const forwardedHostReq = createAutoLoginRequest({
      host: "localhost:3000",
      forwardedHost: "cuak.example.com",
      origin: "http://cuak.example.com",
      scenarioProfile: "operator_lumajang",
    });
    const res2 = await postLogin(forwardedHostReq);
    assert.equal(res2.status, 403);
    assert.equal(res2.headers.get("set-cookie"), null);
  });

  it("keeps standard passcode login working on non-localhost hosts", async () => {
    const req = new Request("https://cuak.example.com/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        host: "cuak.example.com",
        origin: "https://cuak.example.com",
      },
      body: JSON.stringify({
        identifier: "operator.lumajang@simulasi.cuak",
        passcode: "simulasi123",
        scenarioProfile: "operator_lumajang",
      }),
    });

    const res = await postLogin(req);
    assert.equal(res.status, 200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    assert.match(setCookie, new RegExp(`${SESSION_COOKIE_NAME}=operator_lumajang`));
  });
});
