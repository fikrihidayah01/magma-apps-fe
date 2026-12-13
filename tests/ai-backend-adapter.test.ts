import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { AxiosError, AxiosHeaders } from "axios";
import { handlePostAiAnalyze, handlePostAiTemplate } from "@/lib/ai/aiRouteHandlers";
import type { GenerateContentFn } from "@/lib/ai/geminiClient";
import {
  assertNoPiiInString,
  BackendDataAdapter,
  BackendUnavailableError,
  getDataContextAdapter,
  piiSafeDynamicKnowledgeSchema,
} from "@/lib/ai/knowledgeAdapter";
import { buildMonitoringFilterParams } from "@/lib/ai/backendDataAdapter";
import { sanitizeNonPiiText } from "@/lib/ai/backendDataMappers";
import { BackendApiError } from "@/lib/api/server";
import { EXPECTED_NO_STORE, VALID_TOKEN, withEnvAndAxiosAdapter } from "./helpers/mockBackendAdapter";

const LIVE_ENV = {
  BACKEND_API_URL: "http://127.0.0.1:18080",
  AI_DATA_MODE: "live",
  AI_ENABLED: "true",
  GEMINI_MODEL: "gemini-2.5-flash",
  GEMINI_API_KEY: "test-mock-key-never-used",
};

const BASE_INPUT = {
  allowedKabupatenIds: ["kab-lumajang"],
  kabupatenId: "kab-lumajang",
  kecamatanId: "kec-pronojiwo",
  useRadiusFilter: false,
  radiusKm: 10,
  radiusCenterLat: -8.203,
  radiusCenterLng: 112.938,
};

function makeDashboardPayload(users = 12) {
  const kpi = { users, families: 4, safe: 7, sos: 2, unconfirmed: 3, gps_stale: 4 };
  return {
    request_id: "req-dash-1",
    payload: {
      as_of: "2026-12-12T10:00:00Z", freshness_cutoff: "2026-12-12T09:30:00Z",
      filter: { city_id: "kab-lumajang", district_id: "kec-pronojiwo" },
      kpi, districts: { "kec-pronojiwo": kpi }, location_unknown: null, hazard_sources: [],
    },
  };
}

function makeHazardsPayload(titleOverride?: string) {
  return {
    request_id: "req-haz-1",
    payload: {
      feeds: [
        {
          feed: "volcanoes", source: "MAGMA Indonesia", data_mode: "live", status: "available", stale: false,
          fetched_at: "2026-12-12T09:50:00Z", coverage: "Indonesia",
          items: [{ id: "vol-semeru", title: titleOverride ?? "G. Semeru Level III Siaga", lat: -8.108, lng: 112.922, level: 3, occurred_at: "2026-12-12T09:45:00Z" }],
        },
        {
          feed: "earthquakes", source: "BMKG", data_mode: "live", status: "available", stale: true,
          fetched_at: "2026-12-12T09:40:00Z", coverage: "Jawa Timur",
          items: [{ id: "eq-1", title: "Gempa Selatan Jawa", lat: -8.9, lng: 112.8, magnitude: 6.2, tsunami: true, occurred_at: "2026-12-12T09:35:00Z" }],
        },
        {
          feed: "ground-movements", source: "PVMBG", data_mode: "live", status: "available", stale: false,
          fetched_at: "2026-12-12T09:30:00Z", coverage: "Lumajang",
          items: [{ id: "gm-1", title: "Gerakan Tanah Lereng", lat: null, lng: null }],
        },
      ],
      wms: { status: "unavailable" },
    },
  };
}

function makeMapPayload(featuresOverride?: Array<{
  user_id: string;
  coords: [number, number];
  safety_status: "safe" | "sos" | "unconfirmed";
  location_freshness: "fresh" | "stale";
  hazard_exposure: string;
}>) {
  const features = (
    featuresOverride ?? [
      { user_id: "u-1", coords: [112.938, -8.203], safety_status: "sos", location_freshness: "stale", hazard_exposure: "exposed" },
      { user_id: "u-1", coords: [112.938, -8.203], safety_status: "sos", location_freshness: "stale", hazard_exposure: "exposed" },
      { user_id: "u-2", coords: [112.94, -8.205], safety_status: "safe", location_freshness: "fresh", hazard_exposure: "outside_mapped_zone" },
      { user_id: "u-3", coords: [112.942, -8.206], safety_status: "unconfirmed", location_freshness: "fresh", hazard_exposure: "unknown" },
    ]
  ).map((item) => ({
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: item.coords },
    properties: {
      user_id: item.user_id,
      safety_status: item.safety_status,
      location_freshness: item.location_freshness,
      hazard_exposure: item.hazard_exposure,
    },
  }));

  return {
    request_id: "req-map-1",
    payload: {
      as_of: "2026-12-12T10:00:00Z",
      filter: { city_id: "kab-lumajang", district_id: "kec-pronojiwo" },
      kpi: { users: 12, families: 4, safe: 7, sos: 2, unconfirmed: 3, gps_stale: 4 },
      regions: [
        {
          id: "kab-lumajang",
          parent_id: null,
          name: "Kabupaten Lumajang",
          level: "city",
          source: "Kemendagri",
          boundary_version: "v1",
          data_mode: "live",
          boundary: null,
        },
        {
          id: "kec-pronojiwo",
          parent_id: "kab-lumajang",
          name: "Pronojiwo",
          level: "district",
          source: "Kemendagri",
          boundary_version: "v1",
          data_mode: "live",
          boundary: {
            type: "Polygon",
            coordinates: [[[112.9, -8.25], [112.98, -8.25], [112.98, -8.15], [112.9, -8.15], [112.9, -8.25]]],
          },
        },
      ],
      visible_by_district: { "kec-pronojiwo": 3 },
      hazard_feeds: [],
      members: { type: "FeatureCollection", features },
    },
  };
}

function makePostReq(path: string, body: unknown, token?: string): Request {
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: {
      Host: "localhost:3000",
      Origin: "http://localhost:3000",
      "Content-Type": "application/json",
      ...(token ? { Cookie: `cuak_operator=${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("AI BackendDataAdapter & Live Route Handlers", () => {
  let prevUrl: string | undefined;
  let prevAiMode: string | undefined;
  beforeEach(() => {
    prevUrl = process.env.BACKEND_API_URL;
    prevAiMode = process.env.AI_DATA_MODE;
  });
  afterEach(() => {
    if (prevUrl === undefined) delete process.env.BACKEND_API_URL;
    else process.env.BACKEND_API_URL = prevUrl;
    if (prevAiMode === undefined) delete process.env.AI_DATA_MODE;
    else process.env.AI_DATA_MODE = prevAiMode;
  });

  it("getDataContextAdapter fails closed unless AI_DATA_MODE=live and BACKEND_API_URL are set", () => {
    process.env.AI_DATA_MODE = "mock";
    process.env.BACKEND_API_URL = "http://127.0.0.1:18080";
    assert.throws(
      () => getDataContextAdapter(),
      (err: unknown) => err instanceof BackendUnavailableError && err.status === 503
    );

    process.env.AI_DATA_MODE = "live";
    delete process.env.BACKEND_API_URL;
    assert.throws(
      () => getDataContextAdapter(),
      (err: unknown) => err instanceof BackendUnavailableError && err.status === 503
    );

    process.env.BACKEND_API_URL = "http://127.0.0.1:18080";
    assert.equal(getDataContextAdapter() instanceof BackendDataAdapter, true);
  });

  it("BackendDataAdapter forwards cuak_operator + MonitoringFilter and enriches stats from /operator/map", async () => {
    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/dashboard") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeDashboardPayload() };
        }
        if (config.url === "/api/v1/operator/map") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeMapPayload() };
        }
        return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeHazardsPayload() };
      },
      async (recorded) => {
        const adapter = new BackendDataAdapter();
        const snapshot = await adapter.getRegionSnapshot({
          ...BASE_INPUT,
          useRadiusFilter: true,
          radiusKm: 12.5,
          operatorToken: VALID_TOKEN,
        });

        assert.equal(recorded.length, 3);
        const dashCall = recorded.find((c) => c.url === "/api/v1/operator/dashboard");
        const mapCall = recorded.find((c) => c.url === "/api/v1/operator/map");
        const hazCall = recorded.find((c) => c.url === "/api/v1/operator/hazard-layers");
        assert.ok(dashCall && mapCall && hazCall);
        assert.equal(dashCall.headers.cookie, `cuak_operator=${VALID_TOKEN}`);
        assert.deepEqual(dashCall.params, {
          city_id: "kab-lumajang",
          district_id: "kec-pronojiwo",
          center_lat: -8.203,
          center_lng: 112.938,
          radius_m: 12500,
        });
        assert.equal(mapCall.params?.zoom, 12);
        assert.equal(typeof mapCall.params?.bbox, "string");
        assert.equal(hazCall.headers.cookie, `cuak_operator=${VALID_TOKEN}`);

        assert.equal(piiSafeDynamicKnowledgeSchema.safeParse(snapshot).success, true);
        assert.equal(snapshot.dataSourceMode, "live_backend");
        assert.equal(snapshot.regionLabel, "Kabupaten Lumajang, Pronojiwo");
        assert.equal(snapshot.aggregateStats.totalUniqueUsers, 12);
        assert.equal(snapshot.aggregateStats.currentGpsUsers, 8);
        assert.equal(snapshot.aggregateStats.staleGpsUsers, 4);
        assert.equal(snapshot.aggregateStats.sosWithStaleGpsCount, 1);
        assert.equal(snapshot.aggregateStats.exposedUsers, 1);
        assert.equal(snapshot.aggregateStats.outsideZoneUsers, 1);
        assert.equal(snapshot.aggregateStats.unknownRiskUsers, 10);
        assert.equal(snapshot.aggregateStats.latestCheckInAt, null);
        assert.deepEqual(snapshot.poskoList, []);
        assert.equal(snapshot.kecamatanBreakdown.length, 1);
        assert.equal(snapshot.kecamatanBreakdown[0].kecamatanName, "Pronojiwo");
        assert.equal(snapshot.kecamatanBreakdown[0].exposedCount, 1);
        assert.equal(snapshot.magmaHazards[0].type, "tsunami");
        assert.equal(snapshot.magmaHazards[0].alertLevel, "awas");
        assert.equal(snapshot.magmaHazards[1].type, "volcano");
        assert.equal(snapshot.magmaHazards[1].alertLevel, "siaga");
        assert.equal(snapshot.magmaHazards[2].type, "landslide");
        assert.doesNotThrow(() => assertNoPiiInString(JSON.stringify(snapshot)));
      }
    );

    // Non-auth /operator/map error degrades gracefully while /dashboard + /hazard-layers succeed
    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/dashboard") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeDashboardPayload() };
        }
        if (config.url === "/api/v1/operator/map") {
          return { status: 404, statusText: "Not Found", headers: new AxiosHeaders(), data: { request_id: "r-404", payload: { error: { code: 404, message: "not found" } } } };
        }
        return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeHazardsPayload() };
      },
      async () => {
        const snapshot = await new BackendDataAdapter().getRegionSnapshot({
          ...BASE_INPUT,
          operatorToken: VALID_TOKEN,
        });
        assert.equal(snapshot.aggregateStats.exposedUsers, 0);
        assert.equal(snapshot.aggregateStats.unknownRiskUsers, 12);
        assert.equal(snapshot.aggregateStats.sosWithStaleGpsCount, 0);
      }
    );
  });

  it("BackendDataAdapter sanitizes upstream hazard titles and omits radius triad when useRadiusFilter=false", async () => {
    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => ({
        status: 200,
        statusText: "OK",
        headers: new AxiosHeaders(),
        data:
          config.url === "/api/v1/operator/dashboard"
            ? makeDashboardPayload(5)
            : makeHazardsPayload("Semeru -8.108 112.922 hubungi +6281234567890 FC-LMJ-01"),
      }),
      async (recorded) => {
        const snapshot = await new BackendDataAdapter().getRegionSnapshot({
          ...BASE_INPUT,
          allowedKabupatenIds: ["kec-pronojiwo"],
          kabupatenId: "kab-synthetic",
          operatorToken: VALID_TOKEN,
        });
        assert.deepEqual(recorded[0].params, { district_id: "kec-pronojiwo" });
        const serialized = JSON.stringify(snapshot);
        assert.equal(serialized.includes("112.922") || serialized.includes("+6281234567890"), false);
        assert.doesNotThrow(() => assertNoPiiInString(serialized));
      }
    );
  });

  it("BackendDataAdapter fails closed on missing token, 401/403/422, network errors, and bad schemas", async () => {
    await withEnvAndAxiosAdapter(LIVE_ENV, null, async () => {
      const adapter = new BackendDataAdapter();
      await assert.rejects(
        () => adapter.getRegionSnapshot(BASE_INPUT),
        (err: unknown) => err instanceof BackendApiError && err.status === 401
      );
    });

    for (const status of [401, 403, 422] as const) {
      await withEnvAndAxiosAdapter(
        LIVE_ENV,
        async () => ({
          status,
          statusText: "ERR",
          headers: new AxiosHeaders(),
          data: { request_id: "r1", payload: { error: { code: status, message: `BE error ${status}` } } },
        }),
        async () => {
          const adapter = new BackendDataAdapter();
          await assert.rejects(
            () => adapter.getRegionSnapshot({ ...BASE_INPUT, operatorToken: VALID_TOKEN }),
            (err: unknown) => err instanceof BackendApiError && err.status === status
          );
        }
      );
    }

    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => { throw new AxiosError("ECONNREFUSED", "ECONNREFUSED", config); },
      async () => {
        const adapter = new BackendDataAdapter();
        await assert.rejects(
          () => adapter.getRegionSnapshot({ ...BASE_INPUT, operatorToken: VALID_TOKEN }),
          (err: unknown) => err instanceof BackendUnavailableError && err.status === 503
        );
      }
    );

    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async () => ({ status: 200, statusText: "OK", headers: new AxiosHeaders(), data: { request_id: "r-bad", payload: { bad: true } } }),
      async () => {
        const adapter = new BackendDataAdapter();
        await assert.rejects(
          () => adapter.getRegionSnapshot({ ...BASE_INPUT, operatorToken: VALID_TOKEN }),
          (err: unknown) => err instanceof BackendApiError && err.status === 502
        );
      }
    );
  });

  it("handlePostAiAnalyze & handlePostAiTemplate work end-to-end in live mode and fail closed on 401/503/422", async () => {
    const mockGemini: GenerateContentFn = async () => ({
      text: JSON.stringify({
        situationSummary: "Ringkasan live aman.",
        prioritySummary: "Prioritaskan 2 warga SOS.",
        proposedOperatorActions: ["Pantau status SOS."],
        evacuationCandidates: [],
        recommendedCategory: "hazard_info",
        recommendedCategoryReason: "Terdapat aktivitas G. Semeru Siaga.",
        informationSources: ["MAGMA Indonesia"],
        dataLimitations: ["Belum ada data posko terverifikasi dari backend."],
      }),
    });

    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/me") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: { request_id: "r-me", payload: { id: "op-1", username: "op.lmj", region_ids: ["kab-lumajang"] } } };
        }
        if (config.url === "/api/v1/operator/regions") {
          return {
            status: 200,
            statusText: "OK",
            headers: new AxiosHeaders(),
            data: {
              request_id: "r-reg",
              payload: {
                regions: [
                  { id: "kab-lumajang", parent_id: null, name: "Kabupaten Lumajang", level: "city", source: "Kemendagri", boundary_version: "v1", data_mode: "live", boundary: null },
                  { id: "kec-pronojiwo", parent_id: "kab-lumajang", name: "Pronojiwo", level: "district", source: "Kemendagri", boundary_version: "v1", data_mode: "live", boundary: null },
                ],
              },
            },
          };
        }
        if (config.url === "/api/v1/operator/dashboard") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeDashboardPayload() };
        }
        if (config.url === "/api/v1/operator/map") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeMapPayload() };
        }
        return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeHazardsPayload() };
      },
      async () => {
        const analyzeRes = await handlePostAiAnalyze(makePostReq("/api/ai/analyze", BASE_INPUT, VALID_TOKEN), { generateContentFn: mockGemini });
        assert.equal(analyzeRes.status, 200);
        assert.equal(analyzeRes.headers.get("cache-control"), EXPECTED_NO_STORE);
        const analyzeBody = (await analyzeRes.json()) as { knowledgeSummary: { dataSourceMode: string } };
        assert.equal(analyzeBody.knowledgeSummary.dataSourceMode, "live_backend");

        const templateOk = await handlePostAiTemplate(
          makePostReq("/api/ai/template", { ...BASE_INPUT, category: "hazard_info" }, VALID_TOKEN),
          {
            generateContentFn: async () => ({
              text: JSON.stringify({
                category: "hazard_info",
                internalTitle: "Peringatan Semeru Live",
                messageBody: "[SIMULASI CUAK] Warga Kec. Pronojiwo harap pantau informasi resmi MAGMA Indonesia.",
                groundingNotes: ["MAGMA Indonesia"],
                warnings: [],
              }),
            }),
          }
        );
        assert.equal(templateOk.status, 200);
        const tplBody = (await templateOk.json()) as { template: { messageBody: string } };
        assert.equal(tplBody.template.messageBody.startsWith("[SIMULASI CUAK]"), false);

        let geminiCalled = false;
        const evacBlocked = await handlePostAiTemplate(
          makePostReq("/api/ai/template", { ...BASE_INPUT, category: "evacuation_instruction" }, VALID_TOKEN),
          { generateContentFn: async () => { geminiCalled = true; return { text: "{}" }; } }
        );
        assert.equal(evacBlocked.status, 422);
        assert.equal(geminiCalled, false);

        const unauthRes = await handlePostAiAnalyze(makePostReq("/api/ai/analyze", BASE_INPUT));
        assert.equal(unauthRes.status, 401);
        assert.equal(unauthRes.headers.get("cache-control"), EXPECTED_NO_STORE);
      }
    );

    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/me") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: { request_id: "r-me", payload: { id: "op-1", username: "op.lmj", region_ids: ["kab-lumajang"] } } };
        }
        throw new AxiosError("Service down", "ECONNREFUSED", config);
      },
      async () => {
        const downRes = await handlePostAiAnalyze(makePostReq("/api/ai/analyze", BASE_INPUT, VALID_TOKEN), { generateContentFn: mockGemini });
        assert.equal(downRes.status, 503);
        assert.equal(downRes.headers.get("cache-control"), EXPECTED_NO_STORE);
      }
    );
  });

  it("handles district-scoped operators, sim scope 403, masked +*******0101 / international phones, and *** regionLabel", async () => {
    assert.deepEqual(
      buildMonitoringFilterParams({ ...BASE_INPUT, allowedKabupatenIds: ["demo-a"], kabupatenId: "demo-a", kecamatanId: "all", kabupatenLevel: "district" }),
      { district_id: "demo-a" }
    );
    assert.equal(sanitizeNonPiiText("Info +1-555-***-4567"), "Info [disensor]");
    assert.equal(sanitizeNonPiiText("Info +1-555-**-4567"), "Info [disensor]");
    const mockAnalyzeGemini: GenerateContentFn = async () => ({
      text: JSON.stringify({
        situationSummary: "Ringkasan demo-a.", prioritySummary: "Prioritas warga.",
        proposedOperatorActions: ["Pantau warga."], evacuationCandidates: [],
        recommendedCategory: "hazard_info", recommendedCategoryReason: "Ada aktivitas.",
        informationSources: ["MAGMA Indonesia"], dataLimitations: ["Tanpa posko."],
      }),
    });

    await withEnvAndAxiosAdapter(
      LIVE_ENV,
      async (config) => {
        if (config.url === "/api/v1/operator/me") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: { request_id: "r-me", payload: { id: "op-demo", username: "op.demo", region_ids: ["demo-a"] } } };
        }
        if (config.url === "/api/v1/operator/regions") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: { request_id: "r-reg", payload: { regions: [{ id: "demo-a", parent_id: "demo-city", name: "Demo A", level: "district", source: "Kemendagri", boundary_version: "v1", data_mode: "live", boundary: null }] } } };
        }
        if (config.url === "/api/v1/operator/dashboard") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeDashboardPayload(4) };
        }
        if (config.url === "/api/v1/operator/map") {
          return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeMapPayload() };
        }
        return { status: 200, statusText: "OK", headers: new AxiosHeaders(), data: makeHazardsPayload("Info +*******0101, +1-555-123-4567, +1-555-***-4567, +1-555-**-4567") };
      },
      async () => {
        const snap = await new BackendDataAdapter().getRegionSnapshot({
          ...BASE_INPUT, allowedKabupatenIds: ["demo-a"], kabupatenId: "demo-city", kecamatanId: "all", regionLabel: "***", operatorToken: VALID_TOKEN,
        });
        assert.equal(snap.regionLabel, "Wilayah Scope Operator");
        assert.equal(snap.magmaHazards.some((h) => h.title === "Info [disensor], [disensor], [disensor], [disensor]"), true);
        assert.equal(piiSafeDynamicKnowledgeSchema.safeParse(snap).success, true);
        assert.doesNotThrow(() => assertNoPiiInString(JSON.stringify(snap)));
        assert.equal(JSON.stringify(snap).includes("0101") || JSON.stringify(snap).includes("4567"), false);

        const districtLiveOk = await handlePostAiAnalyze(
          makePostReq("/api/ai/analyze", { ...BASE_INPUT, kabupatenId: "demo-city", kecamatanId: "all" }, VALID_TOKEN),
          { generateContentFn: mockAnalyzeGemini }
        );
        assert.equal(districtLiveOk.status, 200);

        const districtTplOk = await handlePostAiTemplate(
          makePostReq("/api/ai/template", { ...BASE_INPUT, kabupatenId: "demo-city", kecamatanId: "all", category: "hazard_info" }, VALID_TOKEN),
          {
            generateContentFn: async () => ({
              text: JSON.stringify({
                category: "hazard_info", internalTitle: "Siaga Demo A",
                messageBody: "Warga Demo A harap pantau informasi resmi MAGMA Indonesia.",
                groundingNotes: ["MAGMA"], warnings: [],
              }),
            }),
          }
        );
        assert.equal(districtTplOk.status, 200);
      }
    );

    await withEnvAndAxiosAdapter({ BACKEND_API_URL: undefined, AI_DATA_MODE: "mock" }, null, async () => {
      const mockSession = {
        id: "op-demo",
        name: "Op Demo",
        email: "op@demo.cuak",
        agencyLabel: "BPBD",
        role: "operator" as const,
        allowedKabupatenIds: ["demo-a"],
        isSimulated: false,
      };
      const failClosedRes = await handlePostAiAnalyze(
        makePostReq("/api/ai/analyze", { ...BASE_INPUT, kabupatenId: "all", kecamatanId: "all" }),
        { getSession: async () => mockSession, generateContentFn: mockAnalyzeGemini }
      );
      assert.equal(failClosedRes.status, 503);

      const injectedDeps = {
        getSession: async () => mockSession,
        dataAdapter: {
          mode: "live" as const,
          getRegionSnapshot: async () => {
            throw new Error("should not run for out-of-scope");
          },
        },
        generateContentFn: mockAnalyzeGemini,
      };
      const allOutOfScope = await handlePostAiAnalyze(makePostReq("/api/ai/analyze", { ...BASE_INPUT, kabupatenId: "all", kecamatanId: "kec-cangkringan" }), injectedDeps);
      assert.equal(allOutOfScope.status, 403);
      const districtOutOfScope = await handlePostAiAnalyze(makePostReq("/api/ai/analyze", { ...BASE_INPUT, kabupatenId: "demo-a", kecamatanId: "kec-cangkringan" }), injectedDeps);
      assert.equal(districtOutOfScope.status, 403);
    });
  });
});
