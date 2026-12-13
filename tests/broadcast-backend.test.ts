import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { AxiosHeaders } from "axios";
import { POST as previewPost } from "@/app/api/broadcast/preview/route";
import { GET as broadcastGet, POST as broadcastPost } from "@/app/api/broadcast/route";
import { POST as resendPost } from "@/app/api/broadcast/resend/route";
import { GET as statusGet } from "@/app/api/broadcast/status/route";
import {
  buildBackendMonitoringFilter,
  isUuidString,
  stripSimulationPrefix,
} from "@/features/broadcast/broadcastBackendUtils";
import { evaluateClientTemplateReadiness } from "@/features/broadcast/broadcastEditorUtils";
import { resetLiveBroadcastCacheForTest } from "@/lib/api/broadcastBackendAdapter";
import { EXPECTED_NO_STORE, VALID_TOKEN, withEnvAndAxiosAdapter } from "./helpers/mockBackendAdapter";

const LIVE_ENV = {
  BACKEND_API_URL: "http://127.0.0.1:18080",
  OPERATOR_WEB_ORIGIN: "https://cuak.example.id",
};

const PREVIEW_UUID = "11111111-1111-4111-8111-111111111111";
const BATCH_UUID = "22222222-2222-4222-8222-222222222222";

function makeReq(
  path: string,
  method: "GET" | "POST",
  body?: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request(`http://localhost:3000${path}`, {
    method,
    headers: {
      Host: "localhost:3000",
      ...(method === "POST"
        ? { Origin: "http://localhost:3000", "Content-Type": "application/json" }
        : {}),
      Cookie: `cuak_operator=${VALID_TOKEN}`,
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function makeMeResponse() {
  return {
    status: 200,
    statusText: "OK",
    headers: new AxiosHeaders(),
    data: {
      request_id: "req-me",
      payload: { id: "op-live-1", username: "op.lumajang", region_ids: ["kab-lumajang"] },
    },
  };
}

function makePreviewResponse() {
  return {
    status: 201,
    statusText: "Created",
    headers: new AxiosHeaders(),
    data: {
      request_id: "req-prev",
      payload: {
        preview_id: PREVIEW_UUID,
        mode: "simulation",
        expires_at: "2026-12-12T15:10:00Z",
        category: "hazard_information",
        message: "[SIMULASI CUAK] Waspada erupsi G. Semeru.",
        candidates: 8,
        fresh_users: 5,
        eligible_users: 4,
        unique_numbers: 3,
        masked_numbers: ["+62 812-****-0101", "+62 813-****-0102", "+62 815-****-0103"],
        exclusions: { stale_gps: 3, no_sms_consent: 1, missing_phone: 0, invalid_phone: 0, duplicate_phone: 1 },
        encoding: "GSM-7",
        segments_per_sms: 1,
      },
    },
  };
}

function makeBatchResponse(status: "queued" | "completed" = "queued") {
  return {
    status: status === "queued" ? 202 : 200,
    statusText: status === "queued" ? "Accepted" : "OK",
    headers: new AxiosHeaders(),
    data: {
      request_id: "req-batch",
      payload: {
        batch_id: BATCH_UUID,
        preview_id: PREVIEW_UUID,
        mode: "simulation",
        status,
        created_at: "2026-12-12T15:05:00Z",
        finished_at: status === "completed" ? "2026-12-12T15:05:05Z" : null,
        recipients: [
          { masked_phone: "+62 812-****-0101", status: status === "completed" ? "simulated" : "queued" },
          { masked_phone: "+62 813-****-0102", status: status === "completed" ? "failed" : "queued" },
        ],
      },
    },
  };
}

describe("Broadcast BE Integration & Client Utilities", () => {
  beforeEach(() => resetLiveBroadcastCacheForTest());

  it("POST /api/broadcast/preview enforces origin, auth, triad validation, forwards Origin+Cookie, and strips duplicate prefix", async () => {
    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/me") return makeMeResponse();
        return makePreviewResponse();
      },
      async (recorded) => {
        const crossOrigin = await previewPost(
          makeReq("/api/broadcast/preview", "POST", { category: "hazard_info", message: "Tes" }, { Origin: "https://evil.example" })
        );
        assert.equal(crossOrigin.status, 403);
        assert.equal(crossOrigin.headers.get("cache-control"), EXPECTED_NO_STORE);

        const unauth = await previewPost(
          makeReq("/api/broadcast/preview", "POST", { category: "hazard_info", message: "Tes" }, { Cookie: "" })
        );
        assert.equal(unauth.status, 401);
        assert.equal(unauth.headers.get("cache-control"), EXPECTED_NO_STORE);

        const badTriad = await previewPost(
          makeReq("/api/broadcast/preview", "POST", {
            filter: { city_id: "kab-lumajang", center_lat: -8.1 },
            category: "hazard_info",
            message: "Pesan uji",
          })
        );
        assert.equal(badTriad.status, 422);

        const invalidJson = await previewPost(
          new Request("http://localhost:3000/api/broadcast/preview", {
            method: "POST",
            headers: {
              Host: "localhost:3000",
              Origin: "http://localhost:3000",
              "Content-Type": "application/json",
              Cookie: `cuak_operator=${VALID_TOKEN}`,
            },
            body: "{broken-json",
          })
        );
        assert.equal(invalidJson.status, 400);

        const okRes = await previewPost(
          makeReq("/api/broadcast/preview", "POST", {
            filter: { city_id: "kab-lumajang", center_lat: -8.2, center_lng: 112.9, radius_m: 8000 },
            category: "hazard_info",
            message: "[SIMULASI CUAK] [SIMULASI CUAK] Waspada erupsi G. Semeru.",
            internalTitle: "Siaga Semeru",
            regionLabel: "Kab. Lumajang",
          })
        );
        assert.equal(okRes.status, 201);
        assert.equal(okRes.headers.get("cache-control"), EXPECTED_NO_STORE);
        const body = (await okRes.json()) as { backendMode: boolean; preview: { preview_id: string; unique_numbers: number } };
        assert.equal(body.backendMode, true);
        assert.equal(body.preview.preview_id, PREVIEW_UUID);
        assert.equal(body.preview.unique_numbers, 3);

        const previewCall = recorded.find((c) => c.url === "/api/v1/operator/broadcasts/preview");
        assert.ok(previewCall);
        assert.equal(previewCall.headers.origin, "https://cuak.example.id");
        assert.equal(previewCall.headers.cookie, `cuak_operator=${VALID_TOKEN}`);
        assert.deepEqual(previewCall.data, {
          filter: { city_id: "kab-lumajang", center_lat: -8.2, center_lng: 112.9, radius_m: 8000 },
          category: "hazard_information",
          message: "Waspada erupsi G. Semeru.",
        });
      }
    );
  });

  it("fails closed with 503 and NO_STORE_HEADERS across all /api/broadcast* routes when BACKEND_API_URL is unset", async () => {
    await withEnvAndAxiosAdapter({ BACKEND_API_URL: undefined }, null, async (recorded) => {
      const simCookie = "cuak_operator_session=operator_lumajang";

      const crossOriginPreview = await previewPost(
        makeReq(
          "/api/broadcast/preview",
          "POST",
          { filter: { city_id: "kab-lumajang" }, category: "hazard_info", message: "Tes" },
          { Origin: "https://evil.example", Cookie: simCookie }
        )
      );
      assert.equal(crossOriginPreview.status, 403);
      assert.equal(crossOriginPreview.headers.get("cache-control"), EXPECTED_NO_STORE);

      const previewRes = await previewPost(
        makeReq(
          "/api/broadcast/preview",
          "POST",
          { filter: { city_id: "kab-lumajang" }, category: "checkin_request", message: "Tes pesan" },
          { Cookie: simCookie }
        )
      );
      assert.equal(previewRes.status, 503);
      assert.equal(previewRes.headers.get("cache-control"), EXPECTED_NO_STORE);

      const getRes = await broadcastGet(makeReq("/api/broadcast", "GET", undefined, { Cookie: simCookie }));
      assert.equal(getRes.status, 503);
      assert.equal(getRes.headers.get("cache-control"), EXPECTED_NO_STORE);

      const postRes = await broadcastPost(
        makeReq("/api/broadcast", "POST", { preview_id: PREVIEW_UUID }, { Cookie: "" })
      );
      assert.equal(postRes.status, 503);
      assert.equal(postRes.headers.get("cache-control"), EXPECTED_NO_STORE);

      const statusRes = await statusGet(
        makeReq(`/api/broadcast/status?batchId=${BATCH_UUID}`, "GET", undefined, { Cookie: simCookie })
      );
      assert.equal(statusRes.status, 503);
      assert.equal(statusRes.headers.get("cache-control"), EXPECTED_NO_STORE);

      const resendRes = await resendPost(
        makeReq("/api/broadcast/resend", "POST", { batchId: BATCH_UUID, recipientIds: ["r1"] }, { Cookie: simCookie })
      );
      assert.equal(resendRes.status, 503);
      assert.equal(resendRes.headers.get("cache-control"), EXPECTED_NO_STORE);
      assert.equal(recorded.length, 0);
    });
  });

  it("isolates __cuakLiveBroadcastCache per operator and recovers cold-start status with accurate gatewayMode", async () => {
    let activeOperatorId = "op-live-1";
    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/me") {
          return {
            status: 200,
            statusText: "OK",
            headers: new AxiosHeaders(),
            data: {
              request_id: "req-me",
              payload: { id: activeOperatorId, username: activeOperatorId, region_ids: ["kab-lumajang"] },
            },
          };
        }
        if (config.url === "/api/v1/operator/broadcasts/preview") return makePreviewResponse();
        if (config.url === "/api/v1/operator/broadcasts") return makeBatchResponse("queued");
        if (config.url === `/api/v1/operator/broadcasts/${BATCH_UUID}`) {
          return {
            status: 200,
            statusText: "OK",
            headers: new AxiosHeaders(),
            data: {
              request_id: "req-batch-live",
              payload: {
                batch_id: BATCH_UUID,
                preview_id: PREVIEW_UUID,
                mode: "live",
                status: "completed",
                created_at: "2026-12-12T15:05:00Z",
                finished_at: "2026-12-12T15:05:10Z",
                recipients: [{ masked_phone: "+62 812-****-0101", status: "queued" }],
              },
            },
          };
        }
        return { status: 404, statusText: "Not Found", headers: new AxiosHeaders(), data: {} };
      },
      async () => {
        await previewPost(
          makeReq("/api/broadcast/preview", "POST", {
            filter: { city_id: "kab-lumajang" },
            category: "hazard_info",
            message: "Waspada erupsi G. Semeru.",
            internalTitle: "Rahasia Operator 1",
            regionLabel: "Kab. Lumajang",
          })
        );
        await broadcastPost(makeReq("/api/broadcast", "POST", { preview_id: PREVIEW_UUID }));

        activeOperatorId = "op-live-2";
        const op2List = await broadcastGet(makeReq("/api/broadcast", "GET"));
        assert.equal(op2List.status, 200);
        const op2ListJson = (await op2List.json()) as { batches: Array<{ id: string }> };
        assert.equal(op2ListJson.batches.length, 0);

        const op2Status = await statusGet(makeReq(`/api/broadcast/status?batchId=${BATCH_UUID}`, "GET"));
        assert.equal(op2Status.status, 200);
        const op2StatusJson = (await op2Status.json()) as {
          batch: { internalTitle: string; gatewayMode: string; isSimulated: boolean };
        };
        assert.equal(op2StatusJson.batch.internalTitle, "Batch Broadcast Backend");
        assert.equal(op2StatusJson.batch.gatewayMode, "httpsms_live");
        assert.equal(op2StatusJson.batch.isSimulated, false);

        activeOperatorId = "op-live-1";
        const op1ListAfterOp2Poll = await broadcastGet(makeReq("/api/broadcast", "GET"));
        assert.equal(op1ListAfterOp2Poll.status, 200);
        const op1ListJson = (await op1ListAfterOp2Poll.json()) as {
          batches: Array<{ id: string; internalTitle: string }>;
        };
        assert.equal(op1ListJson.batches.length, 1);
        assert.equal(op1ListJson.batches[0]?.id, BATCH_UUID);
        assert.equal(op1ListJson.batches[0]?.internalTitle, "Rahasia Operator 1");

        const invalidBatchRes = await statusGet(makeReq("/api/broadcast/status?batchId=../me", "GET"));
        assert.equal(invalidBatchRes.status, 400);

        resetLiveBroadcastCacheForTest();
        const coldStatus = await statusGet(makeReq(`/api/broadcast/status?batchId=${BATCH_UUID}`, "GET"));
        assert.equal(coldStatus.status, 200);
        const coldJson = (await coldStatus.json()) as {
          batch: { internalTitle: string; regionLabel: string; messageBody: string; gatewayMode: string };
        };
        assert.equal(coldJson.batch.internalTitle, "Batch Broadcast Backend");
        assert.equal(coldJson.batch.regionLabel, "Wilayah Scope Operator");
        assert.equal(coldJson.batch.messageBody, "(Pesan tersimpan di backend)");
        assert.equal(coldJson.batch.gatewayMode, "httpsms_live");
      }
    );
  });

  it("POST /api/broadcast, GET /api/broadcast, GET /api/broadcast/status, and POST /api/broadcast/resend work in live mode", async () => {
    let pollPhase: "queued" | "completed" = "queued";
    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/me") return makeMeResponse();
        if (config.url === "/api/v1/operator/broadcasts/preview") return makePreviewResponse();
        if (config.url === "/api/v1/operator/broadcasts") return makeBatchResponse("queued");
        if (config.url === `/api/v1/operator/broadcasts/${BATCH_UUID}`) return makeBatchResponse(pollPhase);
        return { status: 404, statusText: "Not Found", headers: new AxiosHeaders(), data: {} };
      },
      async (recorded) => {
        await previewPost(
          makeReq("/api/broadcast/preview", "POST", {
            filter: { city_id: "kab-lumajang" },
            category: "hazard_info",
            message: "Waspada erupsi G. Semeru.",
            internalTitle: "Siaga Semeru Live",
            regionLabel: "Kab. Lumajang",
          })
        );

        const badIdem = await broadcastPost(
          makeReq("/api/broadcast", "POST", { preview_id: PREVIEW_UUID }, { "Idempotency-Key": "x".repeat(129) })
        );
        assert.equal(badIdem.status, 422);

        const unconfirmedAi = await broadcastPost(
          makeReq("/api/broadcast", "POST", { preview_id: PREVIEW_UUID, isAiDraft: true, aiDraftConfirmed: false })
        );
        assert.equal(unconfirmedAi.status, 400);

        const confirmRes = await broadcastPost(
          makeReq(
            "/api/broadcast",
            "POST",
            { preview_id: PREVIEW_UUID, isAiDraft: true, aiDraftConfirmed: true },
            { "Idempotency-Key": "idem-custom-001" }
          )
        );
        assert.equal(confirmRes.status, 202);
        assert.equal(confirmRes.headers.get("cache-control"), EXPECTED_NO_STORE);
        const confirmJson = (await confirmRes.json()) as { batch: { id: string; internalTitle: string; summary: { accepted: number } } };
        assert.equal(confirmJson.batch.id, BATCH_UUID);
        assert.equal(confirmJson.batch.internalTitle, "Siaga Semeru Live");
        assert.equal(confirmJson.batch.summary.accepted, 2);

        const confirmCall = recorded.find((c) => c.url === "/api/v1/operator/broadcasts");
        assert.equal(confirmCall?.headers["idempotency-key"], "idem-custom-001");
        assert.equal(confirmCall?.headers.origin, "https://cuak.example.id");

        const listRes = await broadcastGet(makeReq("/api/broadcast", "GET"));
        assert.equal(listRes.status, 200);
        assert.equal(listRes.headers.get("cache-control"), EXPECTED_NO_STORE);
        const listJson = (await listRes.json()) as { backendMode: boolean; batches: Array<{ id: string }> };
        assert.equal(listJson.backendMode, true);
        assert.equal(listJson.batches.some((b) => b.id.startsWith("BATCH-SIM-")), false);
        assert.equal(listJson.batches.some((b) => b.id === BATCH_UUID), true);

        pollPhase = "completed";
        const statusRes = await statusGet(makeReq(`/api/broadcast/status?batchId=${BATCH_UUID}`, "GET"));
        assert.equal(statusRes.status, 200);
        assert.equal(statusRes.headers.get("cache-control"), EXPECTED_NO_STORE);
        const statusJson = (await statusRes.json()) as { batch: { summary: { delivered: number; failed: number } }; backendBatch: { status: string } };
        assert.equal(statusJson.backendBatch.status, "completed");
        assert.equal(statusJson.batch.summary.delivered, 1);
        assert.equal(statusJson.batch.summary.failed, 1);

        const resendRes = await resendPost(
          makeReq("/api/broadcast/resend", "POST", { batchId: BATCH_UUID, recipientIds: ["r1"] })
        );
        assert.equal(resendRes.status, 400);
        assert.equal(resendRes.headers.get("cache-control"), EXPECTED_NO_STORE);
      }
    );
  });

  it("propagates BE 409 stale preview without leaking BACKEND_API_URL", async () => {
    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/me") return makeMeResponse();
        return {
          status: 409,
          statusText: "Conflict",
          headers: new AxiosHeaders(),
          data: { request_id: "r-409", payload: { error: { code: 409, message: "broadcast preview expired or recipients changed" } } },
        };
      },
      async () => {
        const res = await broadcastPost(makeReq("/api/broadcast", "POST", { preview_id: PREVIEW_UUID }));
        assert.equal(res.status, 409);
        const text = await res.text();
        assert.equal(text.includes("18080"), false);
      }
    );
  });

  it("broadcastBackendUtils strips multi-space prefix, maps district scope cleanly, and live readiness uses live hazards", () => {
    assert.equal(stripSimulationPrefix("[SIMULASI CUAK] [SIMULASI CUAK] Pesan"), "Pesan");
    assert.equal(stripSimulationPrefix("[SIMULASI  CUAK]   Pesan"), "Pesan");
    assert.equal(isUuidString(BATCH_UUID), true);
    assert.equal(isUuidString("BATCH-SIM-001"), false);

    const demoRegions = [{
      id: "demo-city", name: "Wilayah Demo", province: "", centerLat: -8.1, centerLng: 112.9,
      kecamatan: [{ id: "demo-a", name: "Demo A", centerLat: -8.1, centerLng: 112.9 }],
    }];
    assert.deepEqual(
      buildBackendMonitoringFilter(
        { kabupatenId: "kab-synthetic", kecamatanId: "kec-demo-a", useRadiusFilter: true, radiusKm: 5, radiusCenterLat: -8.1, radiusCenterLng: 112.9 },
        ["kec-demo-a"]
      ),
      { district_id: "kec-demo-a", center_lat: -8.1, center_lng: 112.9, radius_m: 5000 }
    );
    assert.deepEqual(
      buildBackendMonitoringFilter(
        { kabupatenId: "demo-a", kecamatanId: "all", useRadiusFilter: false, radiusKm: 5, radiusCenterLat: -8.1, radiusCenterLng: 112.9 },
        ["demo-a"], demoRegions
      ),
      { district_id: "demo-a" }
    );
    assert.deepEqual(
      buildBackendMonitoringFilter(
        { kabupatenId: "demo-city", kecamatanId: "all", useRadiusFilter: false, radiusKm: 5, radiusCenterLat: -8.1, radiusCenterLng: 112.9 },
        ["demo-a"], demoRegions
      ),
      { city_id: "demo-city" }
    );

    const liveHazards = [{
      id: "hz-1", type: "volcano" as const, title: "G. Demo Siaga", alertLevel: "siaga" as const,
      kabupatenId: "", latitude: -8.1, longitude: 112.9, recommendedRadiusKm: null,
      summary: "Aktivitas vulkanik.", sourceLabel: "MAGMA", updatedAt: "2026-12-12T10:00:00Z", isSimulated: false,
    }];
    assert.equal(evaluateClientTemplateReadiness({
      category: "hazard_info", uniqueUsersInScope: 5, allowedKabupatenIds: ["demo-a"],
      kabupatenId: "demo-city", kecamatanId: "all", poskoList: [], hazards: liveHazards, mode: "live",
    }).ready, true);
    assert.equal(evaluateClientTemplateReadiness({
      category: "checkin_request", uniqueUsersInScope: 5, allowedKabupatenIds: ["demo-a"],
      kabupatenId: "demo-city", kecamatanId: "all", poskoList: [], hazards: [], mode: "live",
    }).ready, true);
    assert.equal(evaluateClientTemplateReadiness({
      category: "evacuation_instruction", uniqueUsersInScope: 5, allowedKabupatenIds: ["demo-a"],
      kabupatenId: "demo-city", kecamatanId: "all", poskoList: [], hazards: liveHazards, mode: "live",
    }).ready, false);
    assert.equal(evaluateClientTemplateReadiness({
      category: "post_change", uniqueUsersInScope: 5, allowedKabupatenIds: ["demo-a"],
      kabupatenId: "demo-city", kecamatanId: "all", poskoList: [], hazards: liveHazards, mode: "live",
    }).ready, false);
    assert.equal(evaluateClientTemplateReadiness({
      category: "aid_info", uniqueUsersInScope: 5, allowedKabupatenIds: ["demo-a"],
      kabupatenId: "demo-city", kecamatanId: "all", poskoList: [], hazards: [], mode: "live",
    }).ready, true);
  });

  it("POST /api/broadcast/preview maps aid_info <-> aid_information and reports Go BE enum rejection honestly", async () => {
    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/me") return makeMeResponse();
        return {
          status: 201,
          statusText: "Created",
          headers: new AxiosHeaders(),
          data: {
            request_id: "req-prev-aid",
            payload: {
              ...makePreviewResponse().data.payload,
              category: "aid_information",
              message: "Informasi bantuan logistik tersedia di posko kecamatan.",
            },
          },
        };
      },
      async (recorded) => {
        const res = await previewPost(
          makeReq("/api/broadcast/preview", "POST", {
            filter: { city_id: "kab-lumajang" },
            category: "aid_info",
            message: "Informasi bantuan logistik tersedia di posko kecamatan.",
          })
        );
        assert.equal(res.status, 201);
        const previewCall = recorded.find((c) => c.url === "/api/v1/operator/broadcasts/preview");
        assert.deepEqual((previewCall?.data as { category?: string })?.category, "aid_information");
      }
    );

    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/me") return makeMeResponse();
        return {
          status: 422,
          statusText: "Unprocessable Entity",
          headers: new AxiosHeaders(),
          data: {
            request_id: "req-422-cat",
            payload: { error: { code: 422, message: "invalid category enum" } },
          },
        };
      },
      async () => {
        const res = await previewPost(
          makeReq("/api/broadcast/preview", "POST", {
            filter: { city_id: "kab-lumajang" },
            category: "aid_info",
            message: "Informasi bantuan logistik tersedia di posko kecamatan.",
          })
        );
        assert.equal(res.status, 422);
        const body = (await res.json()) as { message: string };
        assert.equal(body.message.includes("aid_information"), true);
      }
    );
  });
});
