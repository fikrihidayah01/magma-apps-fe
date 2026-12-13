import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ALLOWLISTED_SMOKE_TEST_NUMBER,
  analyzeBroadcastTargets,
  applyAiTemplateToDraft,
  applyManualTemplateToDraft,
  computeSmsSegments,
  evaluateClientTemplateReadiness,
  getFailedRecipientIds,
  invalidateAiConfirmation,
  reconcileBroadcastBatches,
  resolveCategoryDraftChange,
  SMOKE_TEST_EXACT_MESSAGE,
  validateSmokeTestInput,
} from "@/features/broadcast/broadcastEditorUtils";
import {
  filterBroadcastBatches,
  mergeBatchRecoveryMeta,
  sanitizeStoredBatchRef,
  toStoredBatchRef,
  toWibDateKey,
} from "@/features/broadcast/broadcastHistoryUtils";
import { OPERATIONAL_BROADCAST_TEMPLATES } from "@/features/broadcast/broadcastTemplates";
import type {
  BroadcastBatchRecord,
  FamilyMemberRecord,
  MagmaHazardRecord,
  PoskoRecord,
} from "@/types/cuak";

const TEST_HAZARDS: MagmaHazardRecord[] = [
  {
    id: "hz-test-semeru",
    type: "volcano",
    title: "G. Semeru (Level III Siaga)",
    alertLevel: "siaga",
    kabupatenId: "kab-lumajang",
    latitude: -8.108,
    longitude: 112.922,
    recommendedRadiusKm: 8,
    summary: "Aktivitas vulkanik meningkat.",
    sourceLabel: "MAGMA Indonesia",
    updatedAt: "2026-12-12T08:00:00Z",
    isSimulated: false,
  },
];

const TEST_POSKO: PoskoRecord[] = [
  {
    id: "posko-test-pronojiwo",
    name: "Posko Lapangan Pronojiwo",
    kabupatenId: "kab-lumajang",
    kecamatanId: "kec-pronojiwo",
    locationLabel: "Kec. Pronojiwo",
    capacityTotal: 250,
    capacityAvailable: 120,
    accessStatus: "open",
    officialRouteLabel: "Jalur Selatan",
    officialRouteVerified: true,
    verificationStatus: "verified",
    sourceLabel: "BPBD Lumajang",
    updatedAt: "2026-12-12T08:00:00Z",
    isSimulated: false,
  },
];

function makeMember(
  userId: string,
  freshness: FamilyMemberRecord["location"]["freshness"],
  maskedPhone: string | null,
  hasSmsConsent: boolean
): FamilyMemberRecord {
  return {
    id: `mem-${userId}`,
    userId,
    displayName: `Warga ${userId}`,
    maskedPhone,
    hasSmsConsent,
    safetyStatus: "unconfirmed",
    checkInNote: null,
    checkInAt: null,
    geoRisk: "exposed",
    exposedHazardTitle: null,
    isSimulated: false,
    location: {
      latitude: freshness === "unavailable" ? null : -8.2,
      longitude: freshness === "unavailable" ? null : 112.95,
      accuracyMeters: freshness === "unavailable" ? null : 20,
      recordedAt: freshness === "unavailable" ? null : "2026-12-12T08:00:00Z",
      freshness,
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pronojiwo",
      locationLabel: "Pronojiwo",
    },
  };
}

const TEST_MEMBERS: FamilyMemberRecord[] = [
  makeMember("usr-01", "stale", "+62 812-****-0001", true),
  makeMember("usr-02", "current", "+62 812-****-0002", true),
  makeMember("usr-03", "current", "+62 812-****-0003", true),
  makeMember("usr-04", "current", "+62 812-****-0002", true),
  makeMember("usr-05", "current", null, false),
  makeMember("usr-06", "stale", "+62 812-****-0006", false),
  makeMember("usr-07", "unavailable", "+62 812-****-0007", true),
];

function makeBatch(overrides: Partial<BroadcastBatchRecord>): BroadcastBatchRecord {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    createdAt: "2026-12-12T17:30:00Z",
    operatorName: "Operator Lumajang",
    regionLabel: "Kab. Lumajang",
    internalTitle: "Peringatan Semeru",
    category: "hazard_info",
    messageBody: "Pantau arahan resmi.",
    targetCount: 2,
    summary: { accepted: 0, sent: 1, delivered: 0, failed: 1, unknown: 0 },
    recipients: [
      { recipientId: "usr-02", displayName: "Warga 2", maskedPhone: "+62 812-****-0002", freshness: "current", state: "sent" },
      { recipientId: "usr-07", displayName: "Warga 7", maskedPhone: "+62 812-****-0007", freshness: "current", state: "failed" },
    ],
    gatewayMode: "httpsms_live",
    isSimulated: false,
    ...overrides,
  };
}

describe("Broadcast Editor & History Utilities", () => {
  it("computeSmsSegments calculates 0, 1, 2, and 3 SMS segments accurately", () => {
    assert.equal(computeSmsSegments(""), 0);
    assert.equal(computeSmsSegments("A".repeat(160)), 1);
    assert.equal(computeSmsSegments("A".repeat(161)), 2);
    assert.equal(computeSmsSegments("A".repeat(306)), 2);
    assert.equal(computeSmsSegments("A".repeat(307)), 3);
    assert.equal(computeSmsSegments("A".repeat(459)), 3);
  });

  it("resolveCategoryDraftChange loads OPERATIONAL_BROADCAST_TEMPLATES in manual mode and preserves draft in AI mode", () => {
    const aiDraft = applyAiTemplateToDraft({
      category: "evacuation_instruction",
      internalTitle: "Evakuasi Jalur Selatan Pronojiwo",
      messageBody:
        "Warga Kec. Pronojiwo segera menuju Posko Lapangan Pronojiwo via Jalur Selatan.",
      segmentCount: 1,
      groundingNotes: ["Posko terverifikasi."],
      warnings: [],
      generatedAt: "2026-12-11T08:00:00Z",
      modelId: "gemini-2.5-flash",
    });

    assert.equal(aiDraft.category, "evacuation_instruction");
    assert.equal(aiDraft.isAiDraft, true);
    assert.equal(aiDraft.aiDraftConfirmed, false);

    const confirmedDraft = { ...aiDraft, aiDraftConfirmed: true };
    const invalidated = invalidateAiConfirmation(confirmedDraft);
    assert.equal(invalidated.aiDraftConfirmed, false);
    assert.equal(invalidated.isAiDraft, true);
    assert.equal(invalidateAiConfirmation(aiDraft), aiDraft);

    const manualSwitched = resolveCategoryDraftChange(
      confirmedDraft,
      "checkin_request",
      "manual",
      OPERATIONAL_BROADCAST_TEMPLATES
    );
    assert.equal(manualSwitched.category, "checkin_request");
    assert.equal(manualSwitched.isAiDraft, false);
    assert.equal(manualSwitched.aiDraftConfirmed, false);
    assert.equal(manualSwitched.internalTitle, OPERATIONAL_BROADCAST_TEMPLATES.checkin_request.defaultTitle);
    assert.equal(manualSwitched.messageBody, OPERATIONAL_BROADCAST_TEMPLATES.checkin_request.body);

    const aiCategoryChanged = resolveCategoryDraftChange(
      confirmedDraft,
      "post_change",
      "ai",
      OPERATIONAL_BROADCAST_TEMPLATES
    );
    assert.equal(aiCategoryChanged.category, "post_change");
    assert.equal(aiCategoryChanged.isAiDraft, true);
    assert.equal(aiCategoryChanged.aiDraftConfirmed, false);
    assert.equal(aiCategoryChanged.messageBody, confirmedDraft.messageBody);

    const defaultOperationalDraft = applyManualTemplateToDraft("hazard_info");
    assert.equal(defaultOperationalDraft.internalTitle.includes("[SIMULASI CUAK]"), false);
    assert.equal(defaultOperationalDraft.messageBody.includes("[SIMULASI CUAK]"), false);
    assert.ok(defaultOperationalDraft.messageBody.trim().length >= 10);

    const aidManualDraft = resolveCategoryDraftChange(
      confirmedDraft,
      "aid_info",
      "manual",
      OPERATIONAL_BROADCAST_TEMPLATES
    );
    assert.equal(aidManualDraft.category, "aid_info");
    assert.equal(aidManualDraft.isAiDraft, false);
    assert.equal(aidManualDraft.internalTitle, OPERATIONAL_BROADCAST_TEMPLATES.aid_info.defaultTitle);
    assert.equal(aidManualDraft.messageBody, OPERATIONAL_BROADCAST_TEMPLATES.aid_info.body);
  });

  it("evaluateClientTemplateReadiness uses explicit hazards/posko fixtures and blocks unverified defaults", () => {
    const pronojiwoReady = evaluateClientTemplateReadiness({
      category: "evacuation_instruction",
      faultMode: "normal",
      uniqueUsersInScope: 3,
      allowedKabupatenIds: ["kab-lumajang"],
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pronojiwo",
      hazards: TEST_HAZARDS,
      poskoList: TEST_POSKO,
    });
    assert.equal(pronojiwoReady.ready, true);

    const defaultsBlocked = evaluateClientTemplateReadiness({
      category: "evacuation_instruction",
      faultMode: "normal",
      uniqueUsersInScope: 3,
      allowedKabupatenIds: ["kab-lumajang"],
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pronojiwo",
    });
    assert.equal(defaultsBlocked.ready, false);

    const pasrujambeBlocked = evaluateClientTemplateReadiness({
      category: "evacuation_instruction",
      faultMode: "normal",
      uniqueUsersInScope: 2,
      allowedKabupatenIds: ["kab-lumajang"],
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pasrujambe",
      hazards: TEST_HAZARDS,
      poskoList: TEST_POSKO,
    });
    assert.equal(pasrujambeBlocked.ready, false);

    const magmaDownBlocked = evaluateClientTemplateReadiness({
      category: "hazard_info",
      faultMode: "magma_down",
      uniqueUsersInScope: 3,
      allowedKabupatenIds: ["kab-lumajang"],
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pronojiwo",
      hazards: TEST_HAZARDS,
    });
    assert.equal(magmaDownBlocked.ready, false);

    const emptyBlocked = evaluateClientTemplateReadiness({
      category: "checkin_request",
      faultMode: "empty",
      uniqueUsersInScope: 0,
      allowedKabupatenIds: ["kab-lumajang"],
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pronojiwo",
    });
    assert.equal(emptyBlocked.ready, false);
  });

  it("analyzeBroadcastTargets deduplicates shared phones, excludes unavailable/no-consent, and respects includeStaleGps", () => {
    const withoutStale = analyzeBroadcastTargets(TEST_MEMBERS, false);
    assert.equal(withoutStale.totalAreaUsers, 7);
    assert.equal(withoutStale.excludedUnavailableGps, 1);
    assert.equal(withoutStale.staleCount, 2);
    assert.equal(withoutStale.duplicatePhoneCount, 1);
    assert.deepEqual(
      withoutStale.validUniqueTargets.map((m) => m.userId),
      ["usr-02", "usr-03"]
    );

    const withStale = analyzeBroadcastTargets(TEST_MEMBERS, true);
    assert.equal(withStale.excludedNoPhoneOrConsent, 2);
    assert.equal(withStale.duplicatePhoneCount, 1);
    assert.deepEqual(
      withStale.validUniqueTargets.map((m) => m.userId),
      ["usr-01", "usr-02", "usr-03"]
    );
  });

  it("reconcileBroadcastBatches and getFailedRecipientIds manage batch updates cleanly", () => {
    const initial = makeBatch({});
    const updated = makeBatch({
      recipients: initial.recipients.map((r) =>
        r.recipientId === "usr-07" ? { ...r, state: "sent" } : r
      ),
    });
    const added = makeBatch({ id: "33333333-3333-4333-8333-333333333333" });

    const { toUpdate, toAdd } = reconcileBroadcastBatches([initial], [updated, added, added]);
    assert.equal(toUpdate.length, 1);
    assert.equal(toAdd.length, 1);
    assert.deepEqual(getFailedRecipientIds(initial), ["usr-07"]);
    assert.deepEqual(getFailedRecipientIds(updated), []);
  });

  it("broadcastHistoryUtils converts UTC to WIB dates, filters all 7 statuses, and sanitizes non-PII batch refs", () => {
    assert.equal(toWibDateKey("2026-12-12T17:30:00Z"), "2026-12-13");
    assert.equal(toWibDateKey("2026-12-12T16:59:59Z"), "2026-12-12");
    assert.equal(toWibDateKey("invalid-date"), null);

    const batches: BroadcastBatchRecord[] = [
      makeBatch({
        id: "11111111-1111-4111-8111-111111111111",
        createdAt: "2026-12-12T17:30:00Z",
        summary: { accepted: 2, sent: 0, delivered: 0, failed: 0, unknown: 0 },
      }),
      makeBatch({
        id: "22222222-2222-4222-8222-222222222222",
        createdAt: "2026-12-12T10:00:00Z",
        summary: { accepted: 0, sent: 1, delivered: 1, failed: 0, unknown: 0 },
      }),
      makeBatch({
        id: "33333333-3333-4333-8333-333333333333",
        createdAt: "2026-12-11T05:00:00Z",
        summary: { accepted: 0, sent: 0, delivered: 0, failed: 1, unknown: 1 },
      }),
    ];

    assert.equal(filterBroadcastBatches(batches, { statusFilter: "all", dateFrom: "", dateTo: "" }).length, 3);
    assert.equal(filterBroadcastBatches(batches, { statusFilter: "accepted", dateFrom: "", dateTo: "" }).length, 1);
    assert.equal(filterBroadcastBatches(batches, { statusFilter: "sent", dateFrom: "", dateTo: "" }).length, 1);
    assert.equal(filterBroadcastBatches(batches, { statusFilter: "delivered", dateFrom: "", dateTo: "" }).length, 1);
    assert.equal(filterBroadcastBatches(batches, { statusFilter: "failed", dateFrom: "", dateTo: "" }).length, 1);
    assert.equal(filterBroadcastBatches(batches, { statusFilter: "unknown", dateFrom: "", dateTo: "" }).length, 1);
    assert.equal(filterBroadcastBatches(batches, { statusFilter: "clean", dateFrom: "", dateTo: "" }).length, 2);
    assert.equal(
      filterBroadcastBatches(batches, { statusFilter: "all", dateFrom: "2026-12-13", dateTo: "2026-12-13" })[0]?.id,
      "11111111-1111-4111-8111-111111111111"
    );
    assert.equal(
      filterBroadcastBatches(batches, { statusFilter: "all", dateFrom: "2026-12-13", dateTo: "2026-12-12" }).length,
      0
    );

    const sanitized = sanitizeStoredBatchRef({
      id: "22222222-2222-4222-8222-222222222222",
      createdAt: "2026-12-12T10:00:00Z",
      internalTitle: "Siaga Semeru",
      regionLabel: "Kab. Lumajang",
      category: "hazard_info",
      recipients: [{ maskedPhone: "+62 812-****-0001" }],
      token: "secret-token",
    });
    assert.ok(sanitized);
    assert.equal("recipients" in sanitized, false);
    assert.equal("token" in sanitized, false);
    assert.equal(sanitizeStoredBatchRef({ id: "BATCH-SIM-001" }), null);

    const aidRef = sanitizeStoredBatchRef({
      id: "44444444-4444-4444-8444-444444444444",
      createdAt: "2026-12-12T10:00:00Z",
      internalTitle: "Bantuan Logistik",
      regionLabel: "Kab. Lumajang",
      category: "aid_info",
    });
    assert.equal(aidRef?.category, "aid_info");

    const coldBatch = makeBatch({
      internalTitle: "Batch Broadcast Backend",
      regionLabel: "Wilayah Scope Operator",
      category: "hazard_info",
      isAiDraft: undefined,
    });
    const storedRef = toStoredBatchRef(
      makeBatch({
        internalTitle: "Evakuasi Pronojiwo",
        regionLabel: "Kab. Lumajang - Kec. Pronojiwo",
        category: "evacuation_instruction",
        isAiDraft: true,
      })
    );
    const merged = mergeBatchRecoveryMeta(coldBatch, storedRef ?? undefined);
    assert.equal(merged.internalTitle, "Evakuasi Pronojiwo");
    assert.equal(merged.regionLabel, "Kab. Lumajang - Kec. Pronojiwo");
    assert.equal(merged.category, "evacuation_instruction");
    assert.equal(merged.isAiDraft, true);
  });

  it("validateSmokeTestInput allows only the allowlisted number and exact smoke message", () => {
    assert.equal(validateSmokeTestInput(ALLOWLISTED_SMOKE_TEST_NUMBER, SMOKE_TEST_EXACT_MESSAGE).valid, true);
    assert.equal(validateSmokeTestInput("+62 813-****-0102", SMOKE_TEST_EXACT_MESSAGE).valid, false);
    assert.equal(validateSmokeTestInput("+6281234567890", SMOKE_TEST_EXACT_MESSAGE).valid, false);
    assert.equal(validateSmokeTestInput(ALLOWLISTED_SMOKE_TEST_NUMBER, "Pesan diubah").valid, false);
  });
});
