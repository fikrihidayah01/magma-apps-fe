import { isUuidString } from "@/features/broadcast/broadcastBackendUtils";
import type { BroadcastBatchRecord, BroadcastCategory } from "@/types/cuak";

export type BroadcastHistoryStatusFilter =
  | "all"
  | "accepted"
  | "sent"
  | "delivered"
  | "failed"
  | "unknown"
  | "clean";

export const BROADCAST_HISTORY_STATUS_OPTIONS: ReadonlyArray<{
  value: BroadcastHistoryStatusFilter;
  label: string;
}> = [
  { value: "all", label: "Semua Status" },
  { value: "accepted", label: "Accepted / Antrean Gateway" },
  { value: "sent", label: "Sent (Diteruskan Gateway)" },
  { value: "delivered", label: "Delivered (Bukti Tersedia)" },
  { value: "failed", label: "Failed (Ada Penerima Gagal)" },
  { value: "unknown", label: "Unknown (Belum Diketahui)" },
  { value: "clean", label: "Tanpa Kegagalan" },
];

const BATCH_REF_STORAGE_PREFIX = "cuak:broadcast_batch_refs:";
const MAX_STORED_BATCH_REFS = 50;

const VALID_CATEGORIES = new Set<BroadcastCategory>([
  "hazard_info",
  "checkin_request",
  "evacuation_instruction",
  "post_change",
  "aid_info",
]);

export interface StoredBatchRecoveryRef {
  id: string;
  createdAt: string;
  internalTitle: string;
  regionLabel: string;
  category: BroadcastCategory;
  isAiDraft?: boolean;
}

const wibDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function toWibDateKey(iso: string): string | null {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  const parts = wibDateFormatter.formatToParts(new Date(parsed));
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  if (!year || !month || !day) {
    return null;
  }
  return `${year}-${month}-${day}`;
}

export function isBatchDateRangeInvalid(
  dateFrom: string,
  dateTo: string
): boolean {
  return Boolean(dateFrom && dateTo && dateFrom > dateTo);
}

export function filterBroadcastBatches(
  batches: BroadcastBatchRecord[],
  criteria: {
    statusFilter: BroadcastHistoryStatusFilter;
    dateFrom: string;
    dateTo: string;
  }
): BroadcastBatchRecord[] {
  const { statusFilter, dateFrom, dateTo } = criteria;
  if (isBatchDateRangeInvalid(dateFrom, dateTo)) {
    return [];
  }

  return batches.filter((batch) => {
    switch (statusFilter) {
      case "accepted":
        if (batch.summary.accepted <= 0) return false;
        break;
      case "sent":
        if (batch.summary.sent <= 0) return false;
        break;
      case "delivered":
        if (batch.summary.delivered <= 0) return false;
        break;
      case "failed":
        if (batch.summary.failed <= 0) return false;
        break;
      case "unknown":
        if (batch.summary.unknown <= 0) return false;
        break;
      case "clean":
        if (batch.summary.failed !== 0) return false;
        break;
      case "all":
      default:
        break;
    }

    if (dateFrom || dateTo) {
      const dateKey = toWibDateKey(batch.createdAt);
      if (!dateKey) return false;
      if (dateFrom && dateKey < dateFrom) return false;
      if (dateTo && dateKey > dateTo) return false;
    }

    return true;
  });
}

function storageKeyForOperator(operatorId: string): string {
  return `${BATCH_REF_STORAGE_PREFIX}${operatorId}`;
}

export function sanitizeStoredBatchRef(
  raw: unknown
): StoredBatchRecoveryRef | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id.trim() : "";
  if (!isUuidString(id)) return null;

  const createdAt =
    typeof record.createdAt === "string" ? record.createdAt.trim() : "";
  const internalTitle =
    typeof record.internalTitle === "string"
      ? record.internalTitle.trim().slice(0, 80)
      : "";
  const regionLabel =
    typeof record.regionLabel === "string"
      ? record.regionLabel.trim().slice(0, 160)
      : "";
  const rawCategory = record.category;
  const category: BroadcastCategory =
    typeof rawCategory === "string" &&
    VALID_CATEGORIES.has(rawCategory as BroadcastCategory)
      ? (rawCategory as BroadcastCategory)
      : "hazard_info";

  return {
    id,
    createdAt,
    internalTitle,
    regionLabel,
    category,
    ...(typeof record.isAiDraft === "boolean"
      ? { isAiDraft: record.isAiDraft }
      : {}),
  };
}

export function toStoredBatchRef(
  batch: BroadcastBatchRecord
): StoredBatchRecoveryRef | null {
  if (!isUuidString(batch.id)) return null;
  return {
    id: batch.id,
    createdAt: batch.createdAt,
    internalTitle: batch.internalTitle.trim().slice(0, 80),
    regionLabel: batch.regionLabel.trim().slice(0, 160),
    category: batch.category,
    ...(typeof batch.isAiDraft === "boolean"
      ? { isAiDraft: batch.isAiDraft }
      : {}),
  };
}

export function loadStoredBatchRefs(
  operatorId: string
): StoredBatchRecoveryRef[] {
  if (typeof window === "undefined" || !operatorId) return [];
  try {
    const raw = window.sessionStorage.getItem(storageKeyForOperator(operatorId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const refs: StoredBatchRecoveryRef[] = [];
    for (const item of parsed) {
      const clean = sanitizeStoredBatchRef(item);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      refs.push(clean);
      if (refs.length >= MAX_STORED_BATCH_REFS) break;
    }
    return refs;
  } catch {
    return [];
  }
}

export function saveStoredBatchRef(
  operatorId: string,
  ref: StoredBatchRecoveryRef | null
): void {
  if (typeof window === "undefined" || !operatorId || !ref) return;
  const clean = sanitizeStoredBatchRef(ref);
  if (!clean) return;
  try {
    const existing = loadStoredBatchRefs(operatorId).filter(
      (item) => item.id !== clean.id
    );
    const next = [clean, ...existing].slice(0, MAX_STORED_BATCH_REFS);
    window.sessionStorage.setItem(
      storageKeyForOperator(operatorId),
      JSON.stringify(next)
    );
  } catch {
    // Ignore storage quota or private-mode restriction
  }
}

export function removeStoredBatchRef(
  operatorId: string,
  batchId: string
): void {
  if (typeof window === "undefined" || !operatorId || !batchId) return;
  try {
    const next = loadStoredBatchRefs(operatorId).filter(
      (item) => item.id !== batchId
    );
    window.sessionStorage.setItem(
      storageKeyForOperator(operatorId),
      JSON.stringify(next)
    );
  } catch {
    // Ignore storage restriction
  }
}

export function clearAllStoredBatchRefs(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(BATCH_REF_STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage restriction
  }
}

export function mergeBatchRecoveryMeta(
  batch: BroadcastBatchRecord,
  ref?: StoredBatchRecoveryRef
): BroadcastBatchRecord {
  if (!ref) return batch;
  const internalTitle =
    batch.internalTitle === "Batch Broadcast Backend" && ref.internalTitle
      ? ref.internalTitle
      : batch.internalTitle;
  const regionLabel =
    batch.regionLabel === "Wilayah Scope Operator" && ref.regionLabel
      ? ref.regionLabel
      : batch.regionLabel;
  const category =
    batch.internalTitle === "Batch Broadcast Backend" && ref.category
      ? ref.category
      : batch.category;
  const isAiDraft =
    batch.isAiDraft === undefined && ref.isAiDraft !== undefined
      ? ref.isAiDraft
      : batch.isAiDraft;

  return {
    ...batch,
    internalTitle,
    regionLabel,
    category,
    isAiDraft,
  };
}

export async function hydrateAndRecoverStoredBatches(params: {
  operatorId: string;
  listBatches: () => Promise<{ batches: BroadcastBatchRecord[] }>;
  pollBatch: (batchId: string) => Promise<{
    batch: BroadcastBatchRecord;
    backendBatch?: { status: "queued" | "completed" | "partial" | "failed" | "unknown" | "cancelled" };
  }>;
  getErrorStatus: (error: unknown) => number;
  maxRecoveryPolls?: number;
}): Promise<{
  batches: BroadcastBatchRecord[];
  nextStatuses: Record<string, "queued" | "completed" | "partial" | "failed" | "unknown" | "cancelled">;
}> {
  const res = await params.listBatches();
  const storedRefs = loadStoredBatchRefs(params.operatorId);
  const refById = new Map<string, StoredBatchRecoveryRef>(
    storedRefs.map((ref) => [ref.id, ref])
  );

  const serverBatches = res.batches.map((batch) => {
    const merged = mergeBatchRecoveryMeta(batch, refById.get(batch.id));
    saveStoredBatchRef(params.operatorId, toStoredBatchRef(merged));
    return merged;
  });

  const seenIds = new Set(serverBatches.map((b) => b.id));
  const missingRefs = storedRefs
    .filter((ref) => !seenIds.has(ref.id))
    .slice(0, params.maxRecoveryPolls ?? 10);

  const recovered: BroadcastBatchRecord[] = [];
  const nextStatuses: Record<
    string,
    "queued" | "completed" | "partial" | "failed" | "unknown" | "cancelled"
  > = {};

  if (missingRefs.length > 0) {
    const settled = await Promise.allSettled(
      missingRefs.map((ref) => params.pollBatch(ref.id))
    );
    for (let i = 0; i < settled.length; i += 1) {
      const result = settled[i];
      const ref = missingRefs[i];
      if (result.status === "fulfilled") {
        const merged = mergeBatchRecoveryMeta(result.value.batch, ref);
        saveStoredBatchRef(params.operatorId, toStoredBatchRef(merged));
        recovered.push(merged);
        if (result.value.backendBatch) {
          nextStatuses[merged.id] = result.value.backendBatch.status;
        }
      } else {
        const status = params.getErrorStatus(result.reason);
        if (status === 404 || status === 403) {
          removeStoredBatchRef(params.operatorId, ref.id);
        }
      }
    }
  }

  return { batches: [...serverBatches, ...recovered], nextStatuses };
}
