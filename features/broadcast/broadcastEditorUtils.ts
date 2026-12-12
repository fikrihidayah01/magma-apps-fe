import { OPERATIONAL_BROADCAST_TEMPLATES } from "@/lib/data/operatorDataset";
import {
  evaluateClientTemplateReadiness,
  type ClientTemplateReadiness,
} from "@/features/broadcast/broadcastReadiness";
import { computeSmsSegments } from "@/lib/geo/hazardMath";
import type {
  AiBroadcastTemplateResult,
  BroadcastBatchRecord,
  BroadcastCategory,
  BroadcastGatewayMode,
  DemoFaultMode,
  FamilyMemberRecord,
  OperatorSession,
} from "@/types/cuak";

export { computeSmsSegments, evaluateClientTemplateReadiness };
export type { ClientTemplateReadiness };

export const MAX_SMS_LENGTH = 459;

export const ALLOWLISTED_SMOKE_TEST_NUMBER = "+6285717678317";
export const ALLOWLISTED_SMOKE_TEST_MASKED = "+62 857-****-8317";
export const SMOKE_TEST_EXACT_MESSAGE =
  "[TEST CUAK] Integrasi httpSMS Gateway Find My CUAK berhasil diuji. Pesan ini merupakan pengujian sistem, bukan peringatan bencana.";

export const BROADCAST_CATEGORIES: BroadcastCategory[] = [
  "hazard_info",
  "checkin_request",
  "evacuation_instruction",
  "post_change",
];

export const BROADCAST_CATEGORY_LABELS: Record<BroadcastCategory, string> = {
  hazard_info: "Informasi Bahaya",
  checkin_request: "Permintaan Konfirmasi",
  evacuation_instruction: "Instruksi Evakuasi Terverifikasi",
  post_change: "Perubahan Posko",
};

export const GATEWAY_MODE_META: Record<
  BroadcastGatewayMode,
  { label: string; badgeClass: string }
> = {
  simulation: {
    label: "Mode Lokal",
    badgeClass: "border-primary-strong/25 bg-primary-soft text-primary-strong",
  },
  offline_mock: {
    label: "Gateway Offline",
    badgeClass: "border-status-stale/30 bg-status-stale-soft text-status-stale",
  },
  httpsms_live: {
    label: "httpSMS Live",
    badgeClass: "border-status-safe/30 bg-status-safe-soft text-status-safe",
  },
};

export interface EditorDraftState {
  category: BroadcastCategory;
  internalTitle: string;
  messageBody: string;
  isAiDraft: boolean;
  aiDraftConfirmed: boolean;
}

export function applyAiTemplateToDraft(
  template: AiBroadcastTemplateResult
): EditorDraftState {
  return {
    category: template.category,
    internalTitle: template.internalTitle,
    messageBody: template.messageBody,
    isAiDraft: true,
    aiDraftConfirmed: false,
  };
}

export function applyManualTemplateToDraft(
  category: BroadcastCategory,
  templates: Record<
    BroadcastCategory,
    { label: string; defaultTitle: string; body: string }
  > = OPERATIONAL_BROADCAST_TEMPLATES
): EditorDraftState {
  return {
    category,
    internalTitle: templates[category].defaultTitle,
    messageBody: templates[category].body,
    isAiDraft: false,
    aiDraftConfirmed: false,
  };
}

export function isUntouchedManualDraft(
  draft: EditorDraftState,
  templates: Record<
    BroadcastCategory,
    { label: string; defaultTitle: string; body: string }
  > = OPERATIONAL_BROADCAST_TEMPLATES
): boolean {
  if (draft.isAiDraft) {
    return false;
  }
  const trimmedTitle = draft.internalTitle.trim();
  const trimmedBody = draft.messageBody.trim();
  if (trimmedTitle.length === 0 && trimmedBody.length === 0) {
    return true;
  }
  return Object.values(templates).some(
    (tpl) =>
      trimmedTitle === tpl.defaultTitle.trim() &&
      trimmedBody === tpl.body.trim()
  );
}

export function selectCategoryForManualOrAiDraft(
  prev: EditorDraftState,
  category: BroadcastCategory,
  modeTab: "manual" | "ai",
  templates: Record<
    BroadcastCategory,
    { label: string; defaultTitle: string; body: string }
  > = OPERATIONAL_BROADCAST_TEMPLATES
): EditorDraftState {
  if (modeTab === "manual" && isUntouchedManualDraft(prev, templates)) {
    return applyManualTemplateToDraft(category, templates);
  }
  return {
    ...prev,
    category,
    aiDraftConfirmed: false,
  };
}

export function invalidateAiConfirmation(
  draft: EditorDraftState
): EditorDraftState {
  if (!draft.aiDraftConfirmed) {
    return draft;
  }
  return {
    ...draft,
    aiDraftConfirmed: false,
  };
}

export interface TargetAnalysisResult {
  totalAreaUsers: number;
  validUniqueTargets: FamilyMemberRecord[];
  excludedUnavailableGps: number;
  excludedNoPhoneOrConsent: number;
  staleCount: number;
  duplicatePhoneCount: number;
}

export function analyzeBroadcastTargets(
  uniqueFilteredMembers: FamilyMemberRecord[],
  includeStaleGps: boolean
): TargetAnalysisResult {
  let excludedUnavailableGps = 0;
  let excludedNoPhoneOrConsent = 0;
  let staleCount = 0;
  let duplicatePhoneCount = 0;

  const seenPhones = new Set<string>();
  const validUniqueTargets: FamilyMemberRecord[] = [];

  for (const member of uniqueFilteredMembers) {
    if (member.location.freshness === "unavailable") {
      excludedUnavailableGps += 1;
      continue;
    }

    if (member.location.freshness === "stale") {
      staleCount += 1;
      if (!includeStaleGps) {
        continue;
      }
    }

    if (!member.maskedPhone || !member.hasSmsConsent) {
      excludedNoPhoneOrConsent += 1;
      continue;
    }

    if (seenPhones.has(member.maskedPhone)) {
      duplicatePhoneCount += 1;
      continue;
    }

    seenPhones.add(member.maskedPhone);
    validUniqueTargets.push(member);
  }

  return {
    totalAreaUsers: uniqueFilteredMembers.length,
    validUniqueTargets,
    excludedUnavailableGps,
    excludedNoPhoneOrConsent,
    staleCount,
    duplicatePhoneCount,
  };
}

export function dedupeBroadcastBatches(
  batches: BroadcastBatchRecord[]
): BroadcastBatchRecord[] {
  const seen = new Set<string>();
  const unique: BroadcastBatchRecord[] = [];
  for (const batch of batches) {
    if (seen.has(batch.id)) continue;
    seen.add(batch.id);
    unique.push(batch);
  }
  return unique;
}

export function isBroadcastBatchInOperatorScope(
  batch: BroadcastBatchRecord,
  operator: Pick<OperatorSession, "id" | "allowedKabupatenIds">
): boolean {
  if (batch.operatorId && batch.operatorId === operator.id) {
    return true;
  }
  const allowed = batch.allowedKabupatenIds ?? [];
  return allowed.some((kabId) =>
    operator.allowedKabupatenIds.includes(kabId)
  );
}

export function filterBroadcastBatchesForOperator(
  batches: BroadcastBatchRecord[],
  operator: Pick<OperatorSession, "id" | "allowedKabupatenIds">
): BroadcastBatchRecord[] {
  return batches.filter((batch) =>
    isBroadcastBatchInOperatorScope(batch, operator)
  );
}

export function reconcileBroadcastBatches(
  existing: BroadcastBatchRecord[],
  incoming: BroadcastBatchRecord[]
): {
  toUpdate: BroadcastBatchRecord[];
  toAdd: BroadcastBatchRecord[];
} {
  const existingIds = new Set(existing.map((batch) => batch.id));
  const toUpdate: BroadcastBatchRecord[] = [];
  const toAdd: BroadcastBatchRecord[] = [];
  const seenIncoming = new Set<string>();

  for (const batch of incoming) {
    if (seenIncoming.has(batch.id)) {
      continue;
    }
    seenIncoming.add(batch.id);
    if (existingIds.has(batch.id)) {
      toUpdate.push(batch);
    } else {
      toAdd.push(batch);
    }
  }

  return { toUpdate, toAdd };
}

export function getFailedRecipientIds(batch: BroadcastBatchRecord): string[] {
  return batch.recipients
    .filter((recipient) => recipient.state === "failed")
    .map((recipient) => recipient.recipientId);
}

export function validateSmokeTestInput(
  phoneE164: string,
  messageBody: string
): { valid: boolean; reason?: string } {
  if (phoneE164.trim() !== ALLOWLISTED_SMOKE_TEST_NUMBER) {
    return {
      valid: false,
      reason:
        "Nomor tujuan tidak berada pada allowlist uji terbatas. Pengiriman ke nomor simulasi atau umum diblokir.",
    };
  }
  if (messageBody.trim() !== SMOKE_TEST_EXACT_MESSAGE) {
    return {
      valid: false,
      reason:
        "Isi pesan uji terbatas harus sama persis dengan pesan standar pengujian sistem.",
    };
  }
  return { valid: true };
}

export function createClientRequestId(prefix = "cuak-req"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 18)}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function buildBroadcastPreviewMessage(messageBody: string): string {
  return messageBody.trim();
}

export function buildAiScopePayload(
  filter: {
    kabupatenId: string;
    kecamatanId: string;
    useRadiusFilter: boolean;
    radiusKm: number;
    radiusCenterLat: number;
    radiusCenterLng: number;
  },
  faultMode: DemoFaultMode = "normal"
) {
  return {
    kabupatenId: filter.kabupatenId,
    kecamatanId: filter.kecamatanId,
    useRadiusFilter: filter.useRadiusFilter,
    radiusKm: filter.radiusKm,
    radiusCenterLat: filter.radiusCenterLat,
    radiusCenterLng: filter.radiusCenterLng,
    faultMode,
  };
}

export function getTargetSummaryRows(analysis: TargetAnalysisResult) {
  return [
    {
      label: "Tanpa nomor / tanpa izin SMS:",
      value: `${analysis.excludedNoPhoneOrConsent} dikecualikan`,
      valueClass: "text-ink",
    },
    {
      label: "Lokasi GPS tidak tersedia:",
      value: `${analysis.excludedUnavailableGps} dikecualikan`,
      valueClass: "text-ink",
    },
    {
      label: "Duplikat nomor sama dide-duplikasi:",
      value: `${analysis.duplicatePhoneCount} digabung`,
      valueClass: "text-ink",
    },
    {
      label: "Warga dengan GPS basi (>30m):",
      value: `${analysis.staleCount} ditemukan`,
      valueClass: "text-status-stale",
    },
  ];
}
