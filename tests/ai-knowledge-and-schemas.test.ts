import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertNoPiiInString,
  BackendDataAdapter,
  BackendUnavailableError,
  checkTemplateDataReadiness,
  getDataContextAdapter,
  PiiLeakDetectedError,
  piiSafeDynamicKnowledgeSchema,
  type PiiSafeDynamicKnowledge,
} from "@/lib/ai/knowledgeAdapter";
import {
  aiAnalyzeRequestSchema,
  aiBroadcastTemplateSchema,
} from "@/lib/validation/schemas";
import type { BroadcastCategory } from "@/types/cuak";

const ALL_CATEGORIES: BroadcastCategory[] = [
  "hazard_info",
  "checkin_request",
  "evacuation_instruction",
  "post_change",
  "aid_info",
];

function makeKnowledgeSnapshot(
  overrides: Partial<PiiSafeDynamicKnowledge> = {}
): PiiSafeDynamicKnowledge {
  return {
    dataSourceMode: "live_backend",
    regionLabel: "Kabupaten Lumajang, Pronojiwo",
    radiusFilterSummary: { active: false, radiusKm: null },
    magmaAvailable: true,
    magmaHazards: [
      {
        title: "G. Semeru Level III Siaga",
        type: "volcano",
        alertLevel: "siaga",
        kabupatenName: "Kabupaten Lumajang",
        recommendedRadiusKm: 8,
        summary: "Aktivitas gunung api status SIAGA.",
        sourceLabel: "MAGMA Indonesia",
        updatedAt: "2026-12-12T08:00:00Z",
      },
    ],
    aggregateStats: {
      totalUniqueUsers: 5,
      totalFamiliesInScope: 2,
      sosUsers: 1,
      sosWithStaleGpsCount: 1,
      unconfirmedUsers: 2,
      safeUsers: 2,
      currentGpsUsers: 3,
      staleGpsUsers: 2,
      unavailableGpsUsers: 0,
      exposedUsers: 2,
      outsideZoneUsers: 3,
      unknownRiskUsers: 0,
      latestCheckInAt: null,
    },
    kecamatanBreakdown: [
      {
        kecamatanName: "Pronojiwo",
        totalUsers: 5,
        sosCount: 1,
        unconfirmedCount: 2,
        safeCount: 2,
        staleGpsCount: 2,
        exposedCount: 2,
      },
    ],
    poskoList: [],
    telemetryUnavailable: false,
    ...overrides,
  };
}

describe("AI Knowledge Adapter & Schemas", () => {
  it("piiSafeDynamicKnowledgeSchema validates strict non-PII aggregate snapshots", () => {
    const snapshot = makeKnowledgeSnapshot({
      poskoList: [
        {
          name: "Posko Lapangan Pronojiwo",
          kecamatanName: "Pronojiwo",
          capacityTotal: 250,
          capacityAvailable: 120,
          accessStatus: "open",
          officialRouteLabel: "Jalur Selatan",
          officialRouteVerified: true,
          verificationStatus: "verified",
          sourceLabel: "BPBD Lumajang",
          updatedAt: "2026-12-12T08:00:00Z",
        },
      ],
    });

    const parsed = piiSafeDynamicKnowledgeSchema.safeParse(snapshot);
    assert.equal(parsed.success, true);

    const serialized = JSON.stringify(snapshot);
    assert.doesNotThrow(() => assertNoPiiInString(serialized));

    const forbiddenKeys = [
      "displayName",
      "userId",
      "maskedPhone",
      "checkInNote",
      "latitude",
      "longitude",
      "accuracyMeters",
      "locationLabel",
    ];
    for (const key of forbiddenKeys) {
      assert.equal(serialized.includes(`"${key}"`), false, `Unexpected PII key: ${key}`);
    }
  });

  it("assertNoPiiInString allows ISO-8601 timestamps and fails fast on PII patterns, keys, emails, and extra tokens", () => {
    assert.doesNotThrow(() =>
      assertNoPiiInString(
        '{"updatedAt":"2026-12-10T21:10:00+07:00","syncedAt":"2026-12-10T14:10:00.250Z","radiusKm":8}'
      )
    );

    const piiSamples = [
      "Hubungi +6281234567890 untuk informasi",
      "Nomor warga 081234567890 terdeteksi",
      "Telepon tersamar +62 812-****-0101",
      "Masking **** tidak diizinkan",
      "Koordinat lintang -8.176 dan bujur 112.948",
      "Nama warga: Budi Santoso",
      "Kode keluarga FC-LMJ-01",
      "Email warga@example.com tidak boleh dikirim",
      '{"displayName":"Budi"}',
      '{"phone_e164":"+62811"}',
      '{"latitude": -8.1}',
    ];

    for (const sample of piiSamples) {
      assert.throws(
        () => assertNoPiiInString(sample),
        (err: unknown) => err instanceof PiiLeakDetectedError,
        `Expected PiiLeakDetectedError for sample: ${sample}`
      );
    }

    assert.throws(
      () => assertNoPiiInString("Ringkasan wilayah atas nama Sari", ["Sari"]),
      (err: unknown) => err instanceof PiiLeakDetectedError
    );
  });

  it("BackendDataAdapter and getDataContextAdapter fail closed when BACKEND_API_URL is unset or AI_DATA_MODE !== live", async () => {
    const previousUrl = process.env.BACKEND_API_URL;
    const previousMode = process.env.AI_DATA_MODE;
    delete process.env.BACKEND_API_URL;
    process.env.AI_DATA_MODE = "live";
    try {
      const adapter = new BackendDataAdapter();
      await assert.rejects(
        () => adapter.getRegionSnapshot(),
        (err: unknown) =>
          err instanceof BackendUnavailableError && err.status === 503
      );
      assert.throws(
        () => getDataContextAdapter(),
        (err: unknown) =>
          err instanceof BackendUnavailableError && err.status === 503
      );

      process.env.BACKEND_API_URL = "http://127.0.0.1:18080";
      process.env.AI_DATA_MODE = "mock";
      assert.throws(
        () => getDataContextAdapter(),
        (err: unknown) =>
          err instanceof BackendUnavailableError && err.status === 503
      );
    } finally {
      if (previousUrl === undefined) delete process.env.BACKEND_API_URL;
      else process.env.BACKEND_API_URL = previousUrl;
      if (previousMode === undefined) delete process.env.AI_DATA_MODE;
      else process.env.AI_DATA_MODE = previousMode;
    }
  });

  it("checkTemplateDataReadiness enforces verified posko/route, magma availability, aid_info live readiness, and telemetry faults", () => {
    const withVerifiedPosko = makeKnowledgeSnapshot({
      poskoList: [
        {
          name: "Posko Lapangan Pronojiwo",
          kecamatanName: "Pronojiwo",
          capacityTotal: 250,
          capacityAvailable: 120,
          accessStatus: "open",
          officialRouteLabel: "Jalur Selatan",
          officialRouteVerified: true,
          verificationStatus: "verified",
          sourceLabel: "BPBD Lumajang",
          updatedAt: "2026-12-12T08:00:00Z",
        },
      ],
    });
    for (const category of ALL_CATEGORIES) {
      assert.equal(
        checkTemplateDataReadiness(withVerifiedPosko, category).ready,
        true,
        `Expected ${category} ready when posko & magma verified`
      );
    }

    // Live BE mode with poskoList: [] allows checkin_request, hazard_info, and aid_info
    const liveWithoutPosko = makeKnowledgeSnapshot({ poskoList: [] });
    assert.equal(checkTemplateDataReadiness(liveWithoutPosko, "evacuation_instruction").ready, false);
    assert.equal(checkTemplateDataReadiness(liveWithoutPosko, "post_change").ready, false);
    assert.equal(checkTemplateDataReadiness(liveWithoutPosko, "checkin_request").ready, true);
    assert.equal(checkTemplateDataReadiness(liveWithoutPosko, "hazard_info").ready, true);
    assert.equal(checkTemplateDataReadiness(liveWithoutPosko, "aid_info").ready, true);

    const magmaDown = makeKnowledgeSnapshot({
      magmaAvailable: false,
      magmaHazards: [],
      poskoList: withVerifiedPosko.poskoList,
    });
    assert.equal(checkTemplateDataReadiness(magmaDown, "hazard_info").ready, false);
    assert.equal(checkTemplateDataReadiness(magmaDown, "evacuation_instruction").ready, false);
    assert.equal(checkTemplateDataReadiness(magmaDown, "aid_info").ready, true);

    const noTelemetry = makeKnowledgeSnapshot({
      telemetryUnavailable: true,
      aggregateStats: {
        ...makeKnowledgeSnapshot().aggregateStats,
        totalUniqueUsers: 0,
      },
      poskoList: withVerifiedPosko.poskoList,
    });
    for (const category of ALL_CATEGORIES) {
      assert.equal(
        checkTemplateDataReadiness(noTelemetry, category).ready,
        false,
        `Expected ${category} blocked when telemetryUnavailable=true`
      );
    }
  });

  it("aiBroadcastTemplateSchema rejects placeholders and decimal coordinates on title & body while allowing aid_info", () => {
    const valid = aiBroadcastTemplateSchema.safeParse({
      category: "aid_info",
      internalTitle: "Informasi Bantuan Logistik Pronojiwo",
      messageBody:
        "Informasi bantuan resmi: distribusi air bersih dan logistik dibuka di posko kecamatan sesuai arahan petugas BPBD.",
      groundingNotes: ["Berdasarkan status wilayah Kab. Lumajang."],
      warnings: ["Pastikan verifikasi stok dengan petugas posko."],
    });
    assert.equal(valid.success, true);

    const invalidTokens = [
      "Pesan wilayah {kecamatan}",
      "Posko di <lokasi_resmi>",
      "Isi titik ____ berikut",
      "Kode wilayah XXX segera",
      "Segera menuju [PLACEHOLDER]",
      "Koordinat -8.176 atau 112.948",
    ];

    for (const token of invalidTokens) {
      const badTitle = aiBroadcastTemplateSchema.safeParse({
        category: "hazard_info",
        internalTitle: `Judul ${token}`,
        messageBody:
          "Warga Kec. Pronojiwo diminta memantau informasi resmi petugas.",
        groundingNotes: [],
        warnings: [],
      });
      assert.equal(
        badTitle.success,
        false,
        `Expected internalTitle rejection for: ${token}`
      );

      const badBody = aiBroadcastTemplateSchema.safeParse({
        category: "hazard_info",
        internalTitle: "Peringatan Resmi Wilayah Pronojiwo",
        messageBody: `Warga Kec. Pronojiwo harap perhatian: ${token}`,
        groundingNotes: [],
        warnings: [],
      });
      assert.equal(
        badBody.success,
        false,
        `Expected messageBody rejection for: ${token}`
      );
    }
  });

  it("aiAnalyzeRequestSchema allows null radius center when useRadiusFilter=false and requires coordinates when true", () => {
    const inactiveNull = aiAnalyzeRequestSchema.safeParse({
      kabupatenId: "all",
      kecamatanId: "all",
      useRadiusFilter: false,
      radiusKm: 8,
      radiusCenterLat: null,
      radiusCenterLng: null,
    });
    assert.equal(inactiveNull.success, true);

    const activeNull = aiAnalyzeRequestSchema.safeParse({
      kabupatenId: "all",
      kecamatanId: "all",
      useRadiusFilter: true,
      radiusKm: 8,
      radiusCenterLat: null,
      radiusCenterLng: null,
    });
    assert.equal(activeNull.success, false);
  });
});
