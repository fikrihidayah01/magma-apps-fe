import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeFloatingMenuStyle } from "@/components/ui/useFloatingDropdown";
import {
  ALLOWLISTED_SMOKE_TEST_NUMBER,
  analyzeBroadcastTargets,
  applyAiTemplateToDraft,
  applyManualTemplateToDraft,
  BROADCAST_CATEGORIES,
  computeSmsSegments,
  dedupeBroadcastBatches,
  evaluateClientTemplateReadiness,
  filterBroadcastBatchesForOperator,
  getFailedRecipientIds,
  invalidateAiConfirmation,
  isUntouchedManualDraft,
  reconcileBroadcastBatches,
  selectCategoryForManualOrAiDraft,
  SMOKE_TEST_EXACT_MESSAGE,
  validateSmokeTestInput,
} from "@/features/broadcast/broadcastEditorUtils";
import {
  INITIAL_OPERATIONAL_BROADCAST_BATCHES,
  OPERATIONAL_BROADCAST_TEMPLATES,
} from "@/lib/data/operatorDataset";
import {
  BROADCAST_TEMPLATES,
  INITIAL_BROADCAST_BATCHES,
  OPERATOR_PROFILES,
  SIMULATED_MEMBERS,
} from "@/lib/data/simulationDataset";
import type { BroadcastBatchRecord } from "@/types/cuak";

describe("Broadcast Editor & History Utilities", () => {
  it("computeSmsSegments calculates 0, 1, 2, and 3 SMS segments accurately", () => {
    assert.equal(computeSmsSegments(""), 0);
    assert.equal(computeSmsSegments("A".repeat(160)), 1);
    assert.equal(computeSmsSegments("A".repeat(161)), 2);
    assert.equal(computeSmsSegments("A".repeat(306)), 2);
    assert.equal(computeSmsSegments("A".repeat(307)), 3);
    assert.equal(computeSmsSegments("A".repeat(459)), 3);
  });

  it("applyAiTemplateToDraft, applyManualTemplateToDraft, and invalidateAiConfirmation manage AI draft confirmation safely", () => {
    const aiDraft = applyAiTemplateToDraft({
      category: "evacuation_instruction",
      internalTitle: "Evakuasi Jalur Selatan Pronojiwo",
      messageBody:
        "[SIMULASI CUAK] Warga Kec. Pronojiwo segera menuju Posko Lapangan Pronojiwo via Jalur Selatan.",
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

    const alreadyUnconfirmed = invalidateAiConfirmation(aiDraft);
    assert.equal(alreadyUnconfirmed, aiDraft);

    const manualDraft = applyManualTemplateToDraft(
      "hazard_info",
      BROADCAST_TEMPLATES
    );
    assert.equal(manualDraft.isAiDraft, false);
    assert.equal(manualDraft.aiDraftConfirmed, false);
    assert.equal(
      manualDraft.internalTitle,
      BROADCAST_TEMPLATES.hazard_info.defaultTitle
    );
    assert.equal(manualDraft.messageBody, BROADCAST_TEMPLATES.hazard_info.body);

    const defaultOperationalDraft = applyManualTemplateToDraft("hazard_info");
    assert.equal(defaultOperationalDraft.isAiDraft, false);
    assert.equal(defaultOperationalDraft.aiDraftConfirmed, false);
    assert.equal(
      defaultOperationalDraft.internalTitle.includes("[SIMULASI CUAK]"),
      false
    );
    assert.equal(
      defaultOperationalDraft.messageBody.includes("[SIMULASI CUAK]"),
      false
    );
    assert.ok(defaultOperationalDraft.messageBody.trim().length >= 10);
  });

  it("selectCategoryForManualOrAiDraft switches built-in manual templates across all 4 categories while preserving custom edits", () => {
    let manualDraft = applyManualTemplateToDraft(
      "hazard_info",
      OPERATIONAL_BROADCAST_TEMPLATES
    );
    assert.equal(isUntouchedManualDraft(manualDraft), true);

    for (const category of BROADCAST_CATEGORIES) {
      manualDraft = selectCategoryForManualOrAiDraft(
        manualDraft,
        category,
        "manual",
        OPERATIONAL_BROADCAST_TEMPLATES
      );
      assert.equal(manualDraft.category, category);
      assert.equal(manualDraft.isAiDraft, false);
      assert.equal(
        manualDraft.internalTitle,
        OPERATIONAL_BROADCAST_TEMPLATES[category].defaultTitle
      );
      assert.equal(
        manualDraft.messageBody,
        OPERATIONAL_BROADCAST_TEMPLATES[category].body
      );
    }

    const customizedDraft = {
      ...manualDraft,
      internalTitle: "Judul Khusus Operator",
      messageBody: "Pesan khusus operator lapangan untuk warga Pronojiwo.",
    };
    assert.equal(isUntouchedManualDraft(customizedDraft), false);

    const afterCategorySwitch = selectCategoryForManualOrAiDraft(
      customizedDraft,
      "checkin_request",
      "manual",
      OPERATIONAL_BROADCAST_TEMPLATES
    );
    assert.equal(afterCategorySwitch.category, "checkin_request");
    assert.equal(afterCategorySwitch.internalTitle, "Judul Khusus Operator");
    assert.equal(
      afterCategorySwitch.messageBody,
      "Pesan khusus operator lapangan untuk warga Pronojiwo."
    );

    const explicitReset = applyManualTemplateToDraft(
      "checkin_request",
      OPERATIONAL_BROADCAST_TEMPLATES
    );
    assert.equal(
      explicitReset.messageBody,
      OPERATIONAL_BROADCAST_TEMPLATES.checkin_request.body
    );

    const aiDraft = {
      ...applyAiTemplateToDraft({
        category: "hazard_info",
        internalTitle: "Draft AI Bahaya",
        messageBody: "Warga Kec. Pronojiwo harap pantau status resmi PVMBG.",
        segmentCount: 1,
        groundingNotes: ["MAGMA aktif."],
        warnings: [],
        generatedAt: "2026-12-12T10:00:00Z",
        modelId: "gemini-2.5-flash",
      }),
      aiDraftConfirmed: true,
    };
    const aiCategoryChanged = selectCategoryForManualOrAiDraft(
      aiDraft,
      "post_change",
      "ai",
      OPERATIONAL_BROADCAST_TEMPLATES
    );
    assert.equal(aiCategoryChanged.category, "post_change");
    assert.equal(aiCategoryChanged.isAiDraft, true);
    assert.equal(aiCategoryChanged.aiDraftConfirmed, false);
    assert.equal(aiCategoryChanged.internalTitle, "Draft AI Bahaya");
  });

  it("evaluateClientTemplateReadiness mirrors server readiness rules across regions and fault modes", () => {
    const pronojiwoReady = evaluateClientTemplateReadiness({
      category: "evacuation_instruction",
      faultMode: "normal",
      uniqueUsersInScope: 3,
      allowedKabupatenIds: ["kab-lumajang"],
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pronojiwo",
    });
    assert.equal(pronojiwoReady.ready, true);

    const pasrujambeBlocked = evaluateClientTemplateReadiness({
      category: "evacuation_instruction",
      faultMode: "normal",
      uniqueUsersInScope: 2,
      allowedKabupatenIds: ["kab-lumajang"],
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pasrujambe",
    });
    assert.equal(pasrujambeBlocked.ready, false);

    const magmaDownBlocked = evaluateClientTemplateReadiness({
      category: "hazard_info",
      faultMode: "magma_down",
      uniqueUsersInScope: 3,
      allowedKabupatenIds: ["kab-lumajang"],
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pronojiwo",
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
    const lumajangMembers = SIMULATED_MEMBERS.filter(
      (member) => member.location.kabupatenId === "kab-lumajang"
    );

    const withoutStale = analyzeBroadcastTargets(lumajangMembers, false);
    assert.equal(withoutStale.totalAreaUsers, 7);
    assert.equal(withoutStale.excludedUnavailableGps, 1);
    assert.equal(withoutStale.staleCount, 2);
    assert.equal(withoutStale.duplicatePhoneCount, 1);
    assert.deepEqual(
      withoutStale.validUniqueTargets.map((m) => m.userId),
      ["usr-02", "usr-03", "usr-07"]
    );

    const withStale = analyzeBroadcastTargets(lumajangMembers, true);
    assert.equal(withStale.excludedNoPhoneOrConsent, 1);
    assert.equal(withStale.duplicatePhoneCount, 1);
    assert.deepEqual(
      withStale.validUniqueTargets.map((m) => m.userId),
      ["usr-01", "usr-02", "usr-03", "usr-07"]
    );
  });

  it("reconcileBroadcastBatches updates existing IDs, adds unseen IDs once, and getFailedRecipientIds extracts failed recipients", () => {
    const existing = INITIAL_BROADCAST_BATCHES;
    const updatedSim002: BroadcastBatchRecord = {
      ...existing[0],
      recipients: existing[0].recipients.map((r) =>
        r.recipientId === "usr-07" ? { ...r, state: "sent" } : r
      ),
    };
    const newLiveBatch: BroadcastBatchRecord = {
      ...existing[1],
      id: "BATCH-LIVE-9999",
      gatewayMode: "httpsms_live",
      isSimulated: false,
    };

    const { toUpdate, toAdd } = reconcileBroadcastBatches(existing, [
      updatedSim002,
      newLiveBatch,
      newLiveBatch,
    ]);

    assert.equal(toUpdate.length, 1);
    assert.equal(toUpdate[0].id, "BATCH-SIM-002");
    assert.equal(toAdd.length, 1);
    assert.equal(toAdd[0].id, "BATCH-LIVE-9999");

    assert.deepEqual(getFailedRecipientIds(existing[0]), ["usr-07"]);
    assert.deepEqual(getFailedRecipientIds(updatedSim002), []);
  });

  it("validateSmokeTestInput allows only the allowlisted number and exact smoke message", () => {
    assert.equal(
      validateSmokeTestInput(
        ALLOWLISTED_SMOKE_TEST_NUMBER,
        SMOKE_TEST_EXACT_MESSAGE
      ).valid,
      true
    );
    assert.equal(
      validateSmokeTestInput("+62 813-****-0102", SMOKE_TEST_EXACT_MESSAGE).valid,
      false
    );
    assert.equal(
      validateSmokeTestInput("+6281234567890", SMOKE_TEST_EXACT_MESSAGE).valid,
      false
    );
    assert.equal(
      validateSmokeTestInput(ALLOWLISTED_SMOKE_TEST_NUMBER, "Pesan diubah").valid,
      false
    );
  });

  it("filterBroadcastBatchesForOperator excludes out-of-scope initial batches for operator_sleman", () => {
    const lumajangBatches = filterBroadcastBatchesForOperator(
      INITIAL_OPERATIONAL_BROADCAST_BATCHES,
      OPERATOR_PROFILES.operator_lumajang
    );
    assert.equal(lumajangBatches.length, 2);

    const slemanBatches = filterBroadcastBatchesForOperator(
      INITIAL_OPERATIONAL_BROADCAST_BATCHES,
      OPERATOR_PROFILES.operator_sleman
    );
    assert.equal(slemanBatches.length, 0);

    const deduped = dedupeBroadcastBatches([
      ...lumajangBatches,
      ...lumajangBatches,
    ]);
    assert.equal(deduped.length, 2);
  });

  it("computeFloatingMenuStyle flips upward and clamps maxHeight when bottom space is insufficient", () => {
    const style = computeFloatingMenuStyle(
      { top: 786, bottom: 830, left: 783, right: 1210, width: 427 },
      { width: 1440, height: 900 },
      { align: "left", placement: "down" }
    );
    assert.equal(style.top, undefined);
    assert.equal(style.bottom, 120);
    assert.equal(style.maxHeight, "256px");

    const tightDownStyle = computeFloatingMenuStyle(
      { top: 40, bottom: 84, left: 16, right: 200, width: 184 },
      { width: 1440, height: 220 },
      { align: "left", placement: "up" }
    );
    assert.equal(tightDownStyle.bottom, undefined);
    assert.equal(tightDownStyle.top, 90);
    assert.equal(tightDownStyle.maxHeight, "122px");
  });
});
