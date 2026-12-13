import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  handlePostAiAnalyze,
  handlePostAiTemplate,
  NO_STORE_HEADERS,
} from "@/lib/ai/aiRouteHandlers";
import {
  GeminiWrapperError,
  generateBroadcastTemplate,
  generateEvacuationAnalysis,
  type GenerateContentFn,
} from "@/lib/ai/geminiClient";
import type {
  DataContextAdapter,
  PiiSafeDynamicKnowledge,
} from "@/lib/ai/knowledgeAdapter";
import type { OperatorSession } from "@/types/cuak";

let savedEnv: {
  AI_ENABLED?: string;
  GEMINI_MODEL?: string;
  GEMINI_API_KEY?: string;
};

beforeEach(() => {
  savedEnv = {
    AI_ENABLED: process.env.AI_ENABLED,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
  process.env.AI_ENABLED = "true";
  process.env.GEMINI_MODEL = "gemini-2.5-flash";
  process.env.GEMINI_API_KEY = "test-mock-key-never-used";
});

afterEach(() => {
  if (savedEnv.AI_ENABLED === undefined) delete process.env.AI_ENABLED;
  else process.env.AI_ENABLED = savedEnv.AI_ENABLED;

  if (savedEnv.GEMINI_MODEL === undefined) delete process.env.GEMINI_MODEL;
  else process.env.GEMINI_MODEL = savedEnv.GEMINI_MODEL;

  if (savedEnv.GEMINI_API_KEY === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = savedEnv.GEMINI_API_KEY;
});

const TEST_OPERATOR_LUMAJANG: OperatorSession = {
  id: "op-test-lmj-01",
  name: "Operator PVMBG Lumajang",
  email: "operator.lumajang@cuak.id",
  agencyLabel: "Posko PVMBG / BPBD Lumajang",
  role: "operator",
  allowedKabupatenIds: ["kab-lumajang", "kab-malang", "kec-pronojiwo", "kec-pasrujambe"],
  isSimulated: false,
};

const TEST_MOBILE_USER: OperatorSession = {
  id: "usr-test-mobile-01",
  name: "Pengguna Aplikasi Mobile",
  email: "warga.mobile@cuak.id",
  agencyLabel: "Pengguna Aplikasi Mobile (Non-Operator)",
  role: "mobile_user",
  allowedKabupatenIds: [],
  isSimulated: false,
};

function makePronojiwoKnowledge(
  overrides: Partial<PiiSafeDynamicKnowledge> = {}
): PiiSafeDynamicKnowledge {
  return {
    dataSourceMode: "simulation",
    regionLabel: "Kab. Lumajang, Kec. Pronojiwo",
    radiusFilterSummary: { active: false, radiusKm: null },
    magmaAvailable: true,
    magmaHazards: [
      {
        title: "G. Semeru (Level III Siaga)",
        type: "volcano",
        alertLevel: "siaga",
        kabupatenName: "Kab. Lumajang",
        recommendedRadiusKm: 8,
        summary: "Aktivitas vulkanik meningkat.",
        sourceLabel: "MAGMA Indonesia",
        updatedAt: "2026-12-10T21:00:00+07:00",
      },
    ],
    aggregateStats: {
      totalUniqueUsers: 3,
      totalFamiliesInScope: 1,
      sosUsers: 1,
      sosWithStaleGpsCount: 1,
      unconfirmedUsers: 1,
      safeUsers: 1,
      currentGpsUsers: 2,
      staleGpsUsers: 1,
      unavailableGpsUsers: 0,
      exposedUsers: 2,
      outsideZoneUsers: 1,
      unknownRiskUsers: 0,
      latestCheckInAt: null,
    },
    kecamatanBreakdown: [
      {
        kecamatanName: "Kec. Pronojiwo",
        totalUsers: 3,
        sosCount: 1,
        unconfirmedCount: 1,
        safeCount: 1,
        staleGpsCount: 1,
        exposedCount: 2,
      },
    ],
    poskoList: [
      {
        name: "Posko Lapangan Pronojiwo",
        kecamatanName: "Kec. Pronojiwo",
        capacityTotal: 250,
        capacityAvailable: 140,
        accessStatus: "open",
        officialRouteLabel: "Jalur Selatan Pronojiwo",
        officialRouteVerified: true,
        verificationStatus: "verified",
        sourceLabel: "BPBD Lumajang",
        updatedAt: "2026-12-10T21:00:00+07:00",
      },
    ],
    telemetryUnavailable: false,
    ...overrides,
  };
}

function buildSameOriginPostRequest(
  path: string,
  body: unknown,
  headers?: Record<string, string>
): Request {
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Host: "localhost:3000",
      Origin: "http://localhost:3000",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("Gemini Wrapper & AI Route Handlers", () => {
  it("generateEvacuationAnalysis reconciles hallucinated and unverified shelters to candidate_unverified", async () => {
    const knowledge = makePronojiwoKnowledge();
    const mockGemini: GenerateContentFn = async () => ({
      text: JSON.stringify({
        situationSummary:
          "Terdapat 1 warga SOS dengan GPS basi dan aktivitas G. Semeru Siaga di Kec. Pronojiwo.",
        prioritySummary: "Prioritaskan pengecekan 1 warga SOS dan warga berstatus belum konfirmasi.",
        proposedOperatorActions: [
          "Hubungi keluarga terkait untuk memverifikasi kondisi warga SOS.",
        ],
        evacuationCandidates: [
          {
            poskoName: "Posko Lapangan Pronojiwo",
            kecamatanName: "Kec. Pronojiwo",
            verificationStatus: "verified",
            rationale: "Posko terverifikasi dengan jalur resmi terbuka.",
            missingChecks: [],
          },
          {
            poskoName: "Posko Fiktif Balai Kota",
            kecamatanName: "Kec. Pronojiwo",
            verificationStatus: "verified",
            rationale: "Kandidat tambahan.",
            missingChecks: [],
          },
        ],
        recommendedCategory: "evacuation_instruction",
        recommendedCategoryReason: "Terdapat posko dan jalur resmi terverifikasi.",
        informationSources: ["MAGMA Indonesia"],
        dataLimitations: ["Data terbatas pada cakupan wilayah aktif."],
      }),
    });

    const result = await generateEvacuationAnalysis(knowledge, mockGemini);
    assert.equal(result.modelId, "gemini-2.5-flash");
    assert.equal(result.evacuationCandidates[0].verificationStatus, "verified");
    assert.equal(
      result.evacuationCandidates[1].verificationStatus,
      "candidate_unverified"
    );
    assert.equal(
      result.evacuationCandidates[1].missingChecks.some((item) =>
        item.includes("Verifikasi resmi")
      ),
      true
    );
  });

  it("supports aid_info across generateEvacuationAnalysis and generateBroadcastTemplate", async () => {
    const liveKnowledge = makePronojiwoKnowledge({
      dataSourceMode: "live_backend",
      poskoList: [],
    });

    const analysis = await generateEvacuationAnalysis(liveKnowledge, async () => ({
      text: JSON.stringify({
        situationSummary: "Ringkasan wilayah Pronojiwo.",
        prioritySummary: "Koordinasi bantuan bagi warga terdampak.",
        proposedOperatorActions: ["Sampaikan informasi layanan bantuan resmi."],
        evacuationCandidates: [],
        recommendedCategory: "aid_info",
        recommendedCategoryReason: "Diperlukan penyampaian informasi bantuan warga.",
        informationSources: ["Backend Live Find My CUAK"],
        dataLimitations: ["Daftar posko terverifikasi belum tersedia di backend."],
      }),
    }));
    assert.equal(analysis.recommendedCategory, "aid_info");

    const tpl = await generateBroadcastTemplate(liveKnowledge, "aid_info", async () => ({
      text: JSON.stringify({
        category: "aid_info",
        internalTitle: "Informasi Bantuan Kec. Pronojiwo",
        messageBody:
          "Informasi bantuan resmi untuk warga Kec. Pronojiwo: koordinasi bantuan logistik dan layanan kesehatan tersedia melalui posko BPBD setempat.",
        groundingNotes: ["Konteks wilayah Kec. Pronojiwo."],
        warnings: ["Verifikasi jadwal distribusi lokal bersama petugas."],
      }),
    }));
    assert.equal(tpl.category, "aid_info");
    assert.equal(tpl.segmentCount, 1);
  });

  it("generateBroadcastTemplate normalizes simulation prefix before max-length & segment computation", async () => {
    const knowledge = makePronojiwoKnowledge();
    const bodyWithoutPrefix =
      "Warga Kec. Pronojiwo harap waspada peningkatan aktivitas G. Semeru Level III Siaga. Gunakan jalur selatan menuju Posko Lapangan Pronojiwo sesuai arahan petugas.";
    const mockGemini: GenerateContentFn = async () => ({
      text: JSON.stringify({
        category: "evacuation_instruction",
        internalTitle: "Arahan Evakuasi Pronojiwo",
        messageBody: bodyWithoutPrefix,
        groundingNotes: ["Mengacu pada Posko Lapangan Pronojiwo."],
        warnings: ["Perlu verifikasi rute lapangan."],
      }),
    });

    const result = await generateBroadcastTemplate(
      knowledge,
      "evacuation_instruction",
      mockGemini
    );
    assert.equal(result.messageBody.startsWith("[SIMULASI CUAK] "), true);
    assert.equal(result.segmentCount, 2);

    const tooLongMock: GenerateContentFn = async () => ({
      text: JSON.stringify({
        category: "hazard_info",
        internalTitle: "Peringatan Panjang",
        messageBody: "A".repeat(450),
        groundingNotes: [],
        warnings: [],
      }),
    });
    await assert.rejects(
      () => generateBroadcastTemplate(knowledge, "hazard_info", tooLongMock),
      (err: unknown) => err instanceof GeminiWrapperError && err.status === 502
    );
  });

  it("generateBroadcastTemplate retries transient 503 once and maps persistent 503 to status 503", async () => {
    const knowledge = makePronojiwoKnowledge();
    let attempts = 0;
    const flakyRunner: GenerateContentFn = async () => {
      attempts += 1;
      if (attempts === 1) {
        const err = new Error("This model is currently experiencing high demand.") as Error & {
          status?: number;
        };
        err.status = 503;
        throw err;
      }
      return {
        text: JSON.stringify({
          category: "hazard_info",
          internalTitle: "Peringatan Semeru Pronojiwo",
          messageBody:
            "[SIMULASI CUAK] Warga Kec. Pronojiwo harap waspada aktivitas G. Semeru Level III Siaga. Pantau arahan resmi petugas.",
          groundingNotes: ["MAGMA Indonesia"],
          warnings: ["Perlu pemantauan berkala."],
        }),
      };
    };

    const recovered = await generateBroadcastTemplate(
      knowledge,
      "hazard_info",
      flakyRunner
    );
    assert.equal(attempts, 2);
    assert.equal(recovered.category, "hazard_info");

    const always503Runner: GenerateContentFn = async () => {
      const err = new Error("UNAVAILABLE") as Error & { status?: number };
      err.status = 503;
      throw err;
    };
    await assert.rejects(
      () => generateBroadcastTemplate(knowledge, "hazard_info", always503Runner),
      (err: unknown) => err instanceof GeminiWrapperError && err.status === 503
    );
  });

  it("generateBroadcastTemplate maps malformed JSON, placeholders, 429, timeout, and disabled/missing env", async () => {
    const knowledge = makePronojiwoKnowledge();

    await assert.rejects(
      () =>
        generateBroadcastTemplate(knowledge, "hazard_info", async () => ({
          text: "{not-valid-json",
        })),
      (err: unknown) => err instanceof GeminiWrapperError && err.status === 502
    );

    await assert.rejects(
      () =>
        generateBroadcastTemplate(knowledge, "hazard_info", async () => ({
          text: JSON.stringify({
            category: "hazard_info",
            internalTitle: "Judul Resmi",
            messageBody: "[SIMULASI CUAK] Segera ke {nama_posko} di Kec. Pronojiwo.",
            groundingNotes: [],
            warnings: [],
          }),
        })),
      (err: unknown) => err instanceof GeminiWrapperError && err.status === 502
    );

    await assert.rejects(
      () =>
        generateBroadcastTemplate(knowledge, "hazard_info", async () => {
          const rateErr = new Error("RESOURCE_EXHAUSTED") as Error & { status?: number };
          rateErr.status = 429;
          throw rateErr;
        }),
      (err: unknown) => err instanceof GeminiWrapperError && err.status === 429
    );

    await assert.rejects(
      () =>
        generateBroadcastTemplate(knowledge, "hazard_info", async () => {
          const abortErr = new Error("Request aborted");
          abortErr.name = "AbortError";
          throw abortErr;
        }),
      (err: unknown) => err instanceof GeminiWrapperError && err.status === 504
    );

    process.env.AI_ENABLED = "false";
    await assert.rejects(
      () =>
        generateBroadcastTemplate(knowledge, "hazard_info", async () => ({
          text: "{}",
        })),
      (err: unknown) => err instanceof GeminiWrapperError && err.status === 503
    );

    process.env.AI_ENABLED = "true";
    delete process.env.GEMINI_MODEL;
    await assert.rejects(
      () =>
        generateBroadcastTemplate(knowledge, "hazard_info", async () => ({
          text: "{}",
        })),
      (err: unknown) => err instanceof GeminiWrapperError && err.status === 503
    );
  });

  it("handlePostAiAnalyze and handlePostAiTemplate enforce auth, scope, same-origin, 422 missing-data gate, and no-store headers", async () => {
    const validAnalyzePayload = {
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pronojiwo",
      useRadiusFilter: false,
      radiusKm: 10,
      radiusCenterLat: -8.203,
      radiusCenterLng: 112.938,
    };

    const mockAdapter: DataContextAdapter = {
      mode: "live",
      getRegionSnapshot: async () =>
        makePronojiwoKnowledge({
          dataSourceMode: "live_backend",
          poskoList: [],
        }),
    };

    const unauthRes = await handlePostAiAnalyze(
      buildSameOriginPostRequest("/api/ai/analyze", validAnalyzePayload),
      { getSession: async () => null, dataAdapter: mockAdapter }
    );
    assert.equal(unauthRes.status, 401);
    assert.equal(unauthRes.headers.get("cache-control"), NO_STORE_HEADERS["Cache-Control"]);

    const mobileRes = await handlePostAiAnalyze(
      buildSameOriginPostRequest("/api/ai/analyze", validAnalyzePayload),
      { getSession: async () => TEST_MOBILE_USER, dataAdapter: mockAdapter }
    );
    assert.equal(mobileRes.status, 403);

    const outOfScopeRes = await handlePostAiAnalyze(
      buildSameOriginPostRequest("/api/ai/analyze", {
        ...validAnalyzePayload,
        kabupatenId: "kab-sleman",
        kecamatanId: "all",
      }),
      { getSession: async () => TEST_OPERATOR_LUMAJANG, dataAdapter: mockAdapter }
    );
    assert.equal(outOfScopeRes.status, 403);

    const crossOriginRes = await handlePostAiTemplate(
      buildSameOriginPostRequest(
        "/api/ai/template",
        { ...validAnalyzePayload, category: "hazard_info" },
        { Origin: "https://evil.example" }
      ),
      { getSession: async () => TEST_OPERATOR_LUMAJANG, dataAdapter: mockAdapter }
    );
    assert.equal(crossOriginRes.status, 403);

    let geminiCalled = false;
    const missingDataRes = await handlePostAiTemplate(
      buildSameOriginPostRequest("/api/ai/template", {
        ...validAnalyzePayload,
        kecamatanId: "kec-pasrujambe",
        category: "evacuation_instruction",
      }),
      {
        getSession: async () => TEST_OPERATOR_LUMAJANG,
        dataAdapter: mockAdapter,
        generateContentFn: async () => {
          geminiCalled = true;
          return { text: "{}" };
        },
      }
    );
    assert.equal(missingDataRes.status, 422);
    assert.equal(geminiCalled, false);
    assert.equal(missingDataRes.headers.get("cache-control"), NO_STORE_HEADERS["Cache-Control"]);
    const missingJson = (await missingDataRes.json()) as {
      code?: string;
      missingFields?: string[];
    };
    assert.equal(missingJson.code, "MISSING_REQUIRED_DATA");
    assert.equal(Array.isArray(missingJson.missingFields), true);
  });
});
