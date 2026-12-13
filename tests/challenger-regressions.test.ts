import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { handlePostAiAnalyze } from "@/lib/ai/aiRouteHandlers";
import {
  assertNoPiiInString,
  PiiLeakDetectedError,
  type DataContextAdapter,
} from "@/lib/ai/knowledgeAdapter";
import {
  ALLOWLISTED_SMOKE_TEST_NUMBER,
  sendHttpSmsMessage,
  SMOKE_TEST_EXACT_MESSAGE,
  type HttpSmsHttpClient,
} from "@/lib/api/external/httpsms";
import type { OperatorSession } from "@/types/cuak";

const TEST_LUMAJANG_OPERATOR: OperatorSession = {
  id: "op-test-lmj-01",
  name: "Operator PVMBG Lumajang",
  email: "operator.lumajang@cuak.id",
  agencyLabel: "PVMBG / Pos Pengamatan",
  role: "operator",
  allowedKabupatenIds: ["kab-lumajang", "kab-malang", "kec-pronojiwo"],
  isSimulated: false,
};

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

describe("Gate 2 Challenger Regression Tests", () => {
  it("handlePostAiAnalyze allows 3-decimal non-coordinate radiusKm scalar without false-positive PiiLeakDetectedError", async () => {
    const req = new Request("http://localhost:3000/api/ai/analyze", {
      method: "POST",
      headers: {
        Host: "localhost:3000",
        Origin: "http://localhost:3000",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kabupatenId: "kab-lumajang",
        kecamatanId: "kec-pronojiwo",
        useRadiusFilter: true,
        radiusKm: 8.125,
        radiusCenterLat: -8.203,
        radiusCenterLng: 112.938,
      }),
    });

    const mockAdapter: DataContextAdapter = {
      mode: "live",
      getRegionSnapshot: async () => ({
        dataSourceMode: "live_backend",
        regionLabel: "Kab. Lumajang, Kec. Pronojiwo",
        radiusFilterSummary: { active: true, radiusKm: 8.125 },
        magmaAvailable: true,
        magmaHazards: [],
        aggregateStats: {
          totalUniqueUsers: 3,
          totalFamiliesInScope: 1,
          sosUsers: 1,
          sosWithStaleGpsCount: 0,
          unconfirmedUsers: 1,
          safeUsers: 1,
          currentGpsUsers: 3,
          staleGpsUsers: 0,
          unavailableGpsUsers: 0,
          exposedUsers: 0,
          outsideZoneUsers: 3,
          unknownRiskUsers: 0,
          latestCheckInAt: null,
        },
        kecamatanBreakdown: [],
        poskoList: [],
        telemetryUnavailable: false,
      }),
    };

    const res = await handlePostAiAnalyze(req, {
      getSession: async () => TEST_LUMAJANG_OPERATOR,
      dataAdapter: mockAdapter,
      generateContentFn: async () => ({
        text: JSON.stringify({
          situationSummary: "Ringkasan situasi aman.",
          prioritySummary: "Prioritas warga SOS.",
          proposedOperatorActions: ["Pantau kondisi lapangan."],
          evacuationCandidates: [],
          recommendedCategory: "hazard_info",
          recommendedCategoryReason: "Terdapat aktivitas gunung.",
          informationSources: ["MAGMA Indonesia"],
          dataLimitations: ["Belum ada data posko terverifikasi."],
        }),
      }),
    });

    assert.equal(res.status, 200);
  });

  it("assertNoPiiInString catches parenthesized and dot-grouped Indonesian phone formats", () => {
    for (const phone of ["+62 (812) 3456-7890", "0812.34.56.78"]) {
      assert.throws(
        () => assertNoPiiInString(`Hubungi ${phone} segera`),
        (err: unknown) => err instanceof PiiLeakDetectedError,
        `Expected PiiLeakDetectedError for phone format: ${phone}`
      );
    }
  });

  it("sendHttpSmsMessage sends trimmed E.164 recipient when whitespace surrounds allowlisted number", async () => {
    let sentTo = "";
    const mockClient: HttpSmsHttpClient = {
      post: async (_url, data) => {
        sentTo = (data as { to: string }).to;
        return {
          data: {
            status: "success",
            data: { id: "msg-trim-1", request_id: "req-trim-1", status: "pending" },
          },
        } as never;
      },
      get: async () => ({ data: {} } as never),
    };

    await sendHttpSmsMessage({
      to: ` ${ALLOWLISTED_SMOKE_TEST_NUMBER} `,
      content: SMOKE_TEST_EXACT_MESSAGE,
      requestId: "req-trim-1",
      client: mockClient,
      senderNumber: "+628111111111",
    });

    assert.equal(sentTo, ALLOWLISTED_SMOKE_TEST_NUMBER);
  });
});
