import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  ALLOWLISTED_SMOKE_TEST_NUMBER,
  assertLiveRecipientAllowed,
  createHttpSmsClient,
  fetchHttpSmsMessageStatus,
  HttpSmsClientError,
  HttpSmsGuardError,
  mapHttpSmsStatus,
  sendHttpSmsMessage,
  SMOKE_TEST_EXACT_MESSAGE,
  type HttpSmsHttpClient,
} from "@/lib/api/external/httpsms";

const ORIGINAL_SENDER = process.env.SENDER_NUMBER;
const ORIGINAL_API_KEY = process.env.HTTPSMS_API_KEY;

afterEach(() => {
  if (ORIGINAL_SENDER === undefined) delete process.env.SENDER_NUMBER;
  else process.env.SENDER_NUMBER = ORIGINAL_SENDER;
  if (ORIGINAL_API_KEY === undefined) delete process.env.HTTPSMS_API_KEY;
  else process.env.HTTPSMS_API_KEY = ORIGINAL_API_KEY;
});

describe("httpSMS Gateway Client & Status Semantics", () => {
  it("assertLiveRecipientAllowed permits only allowlisted number and blocks mock/general numbers before HTTP calls", async () => {
    assert.doesNotThrow(() => assertLiveRecipientAllowed(ALLOWLISTED_SMOKE_TEST_NUMBER));

    let postCalls = 0;
    const mockClient: HttpSmsHttpClient = {
      post: async () => {
        postCalls += 1;
        return { data: {} } as never;
      },
      get: async () => ({ data: {} } as never),
    };

    for (const blocked of ["+62 813-****-0102", "+6281234567890", ""]) {
      assert.throws(
        () => assertLiveRecipientAllowed(blocked),
        (e: unknown) => e instanceof HttpSmsGuardError && e.status === 403
      );
      await assert.rejects(
        () =>
          sendHttpSmsMessage({
            to: blocked,
            content: SMOKE_TEST_EXACT_MESSAGE,
            requestId: "req-blocked",
            client: mockClient,
            senderNumber: "+628111111111",
          }),
        (e: unknown) => e instanceof HttpSmsGuardError
      );
    }
    assert.equal(postCalls, 0);
  });

  it("createHttpSmsClient sets x-api-key, sendHttpSmsMessage posts payload, and fetchHttpSmsMessageStatus handles direct & fallback GET", async () => {
    const axiosClient = createHttpSmsClient("mock-httpsms-key") as unknown as {
      defaults: { baseURL?: string; headers?: Record<string, unknown> };
    };
    assert.equal(axiosClient.defaults.baseURL, "https://api.httpsms.com");
    assert.equal(axiosClient.defaults.headers?.["x-api-key"], "mock-httpsms-key");

    const calls: Array<{ method: string; url: string; data?: unknown; config?: unknown }> = [];
    const client: HttpSmsHttpClient = {
      post: async (url, data, config) => {
        calls.push({ method: "POST", url, data, config });
        return {
          data: { status: "success", data: { id: "msg-live-001", request_id: "req-001", status: "pending" } },
        } as never;
      },
      get: async (url, config) => {
        calls.push({ method: "GET", url, config });
        if (url === "/v1/messages/msg-live-001") {
          return {
            data: {
              status: "success",
              data: { id: "msg-live-001", request_id: "req-001", status: "delivered", delivered_at: "2026-12-11T08:30:00Z" },
            },
          } as never;
        }
        if (url === "/v1/messages/msg-missing") {
          throw Object.assign(new Error("Not found"), { isAxiosError: true, response: { status: 404 } });
        }
        return {
          data: {
            status: "success",
            data: [{ id: "msg-fallback-002", request_id: "req-fallback-002", status: "sent", sent_at: "2026-12-11T08:31:00Z" }],
          },
        } as never;
      },
    };

    const sendRes = await sendHttpSmsMessage({
      to: ALLOWLISTED_SMOKE_TEST_NUMBER,
      content: SMOKE_TEST_EXACT_MESSAGE,
      requestId: "req-001",
      client,
      senderNumber: "+628111111111",
    });
    assert.equal(sendRes.gatewayMessageId, "msg-live-001");
    assert.equal(sendRes.state, "accepted");
    assert.deepEqual(calls[0], {
      method: "POST",
      url: "/v1/messages/send",
      data: {
        from: "+628111111111",
        to: ALLOWLISTED_SMOKE_TEST_NUMBER,
        content: SMOKE_TEST_EXACT_MESSAGE,
        request_id: "req-001",
      },
      config: undefined,
    });

    const direct = await fetchHttpSmsMessageStatus({
      gatewayMessageId: "msg-live-001",
      requestId: "req-001",
      to: ALLOWLISTED_SMOKE_TEST_NUMBER,
      client,
      senderNumber: "+628111111111",
    });
    assert.equal(direct.state, "delivered");
    assert.equal(calls[1].url, "/v1/messages/msg-live-001");

    const fallback = await fetchHttpSmsMessageStatus({
      gatewayMessageId: "msg-missing",
      requestId: "req-fallback-002",
      to: ALLOWLISTED_SMOKE_TEST_NUMBER,
      client,
      senderNumber: "+628111111111",
    });
    assert.equal(fallback.state, "sent");
    assert.equal(calls[3].url, "/v1/messages");
    assert.deepEqual(calls[3].config, {
      params: { owner: "+628111111111", contact: ALLOWLISTED_SMOKE_TEST_NUMBER, limit: 20 },
    });
  });

  it("mapHttpSmsStatus maps accepted, sent, delivered, failed, and unknown without equating accepted/sent with delivered", () => {
    assert.equal(mapHttpSmsStatus({ id: "m1", status: "pending" }), "accepted");
    assert.equal(mapHttpSmsStatus({ id: "m1", status: "queued" }), "accepted");
    assert.equal(mapHttpSmsStatus({ id: "m1", status: "success" }, "success"), "accepted");
    assert.equal(mapHttpSmsStatus({ id: "m1", status: "sent", sent_at: "2026-12-11T08:00:00Z" }), "sent");
    assert.equal(mapHttpSmsStatus({ id: "m1", status: "delivered", delivered_at: "2026-12-11T08:01:00Z" }), "delivered");
    assert.equal(mapHttpSmsStatus({ id: "m1", status: "failed", failed_at: "2026-12-11T08:02:00Z" }), "failed");
    assert.equal(mapHttpSmsStatus({ id: "m1", status: "expired", expired_at: "2026-12-11T08:02:00Z" }), "failed");
    assert.equal(mapHttpSmsStatus(null), "unknown");
    assert.equal(mapHttpSmsStatus({ status: "mystery" }), "unknown");
  });

  it("enforces missing credentials (503), auth failures (503), rate limit (429), timeouts (504), and allowlist on status checks", async () => {
    delete process.env.SENDER_NUMBER;
    delete process.env.HTTPSMS_API_KEY;

    await assert.rejects(
      () =>
        sendHttpSmsMessage({
          to: ALLOWLISTED_SMOKE_TEST_NUMBER,
          content: SMOKE_TEST_EXACT_MESSAGE,
          requestId: "req-missing-sender",
        }),
      (e: unknown) => e instanceof HttpSmsClientError && e.status === 503
    );

    process.env.SENDER_NUMBER = "+628111111111";
    await assert.rejects(
      () =>
        sendHttpSmsMessage({
          to: ALLOWLISTED_SMOKE_TEST_NUMBER,
          content: SMOKE_TEST_EXACT_MESSAGE,
          requestId: "req-missing-key",
        }),
      (e: unknown) => e instanceof HttpSmsClientError && e.status === 503
    );

    await assert.rejects(
      () =>
        fetchHttpSmsMessageStatus({
          gatewayMessageId: "msg-1",
          to: "+6281234567890",
          senderNumber: "+628111111111",
        }),
      (e: unknown) => e instanceof HttpSmsGuardError && e.status === 403
    );

    const makeErrorClient = (err: unknown): HttpSmsHttpClient => ({
      post: async () => {
        throw err;
      },
      get: async () => {
        throw err;
      },
    });

    await assert.rejects(
      () =>
        sendHttpSmsMessage({
          to: ALLOWLISTED_SMOKE_TEST_NUMBER,
          content: SMOKE_TEST_EXACT_MESSAGE,
          requestId: "req-401",
          senderNumber: "+628111111111",
          client: makeErrorClient(Object.assign(new Error("Unauthorized"), { isAxiosError: true, response: { status: 401 } })),
        }),
      (e: unknown) => e instanceof HttpSmsClientError && e.status === 503
    );

    await assert.rejects(
      () =>
        sendHttpSmsMessage({
          to: ALLOWLISTED_SMOKE_TEST_NUMBER,
          content: SMOKE_TEST_EXACT_MESSAGE,
          requestId: "req-429",
          senderNumber: "+628111111111",
          client: makeErrorClient(Object.assign(new Error("Too Many Requests"), { isAxiosError: true, response: { status: 429 } })),
        }),
      (e: unknown) => e instanceof HttpSmsClientError && e.status === 429
    );

    await assert.rejects(
      () =>
        fetchHttpSmsMessageStatus({
          gatewayMessageId: "msg-timeout",
          to: ALLOWLISTED_SMOKE_TEST_NUMBER,
          senderNumber: "+628111111111",
          client: makeErrorClient(Object.assign(new Error("timeout of 10000ms exceeded"), { isAxiosError: true, code: "ECONNABORTED" })),
        }),
      (e: unknown) => e instanceof HttpSmsClientError && e.status === 504
    );
  });
});
