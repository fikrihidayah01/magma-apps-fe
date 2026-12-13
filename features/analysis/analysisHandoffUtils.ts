import type { AiBroadcastTemplateResult, BroadcastCategory } from "@/types/cuak";

const ANALYSIS_HANDOFF_PREFIX = "cuak:analysis_draft_handoff:";

const VALID_CATEGORIES = new Set<BroadcastCategory>([
  "hazard_info",
  "checkin_request",
  "evacuation_instruction",
  "post_change",
  "aid_info",
]);

export interface AnalysisDraftHandoff {
  category: BroadcastCategory;
  internalTitle: string;
  messageBody: string;
  isAiDraft: boolean;
  createdAt: string;
  lastAiTemplate?: AiBroadcastTemplateResult;
}

function handoffStorageKey(operatorId: string): string {
  return `${ANALYSIS_HANDOFF_PREFIX}${operatorId}`;
}

function sanitizeTemplateMeta(
  raw: unknown,
  fallbackCategory: BroadcastCategory
): AiBroadcastTemplateResult | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const record = raw as Record<string, unknown>;
  const internalTitle =
    typeof record.internalTitle === "string"
      ? record.internalTitle.trim().slice(0, 80)
      : "";
  const messageBody =
    typeof record.messageBody === "string"
      ? record.messageBody.trim().slice(0, 459)
      : "";
  if (!internalTitle || !messageBody) return undefined;

  const rawCategory = record.category;
  const category: BroadcastCategory =
    typeof rawCategory === "string" &&
    VALID_CATEGORIES.has(rawCategory as BroadcastCategory)
      ? (rawCategory as BroadcastCategory)
      : fallbackCategory;

  const groundingNotes = Array.isArray(record.groundingNotes)
    ? record.groundingNotes.filter(
        (item): item is string => typeof item === "string" && item.trim().length > 0
      )
    : [];
  const warnings = Array.isArray(record.warnings)
    ? record.warnings.filter(
        (item): item is string => typeof item === "string" && item.trim().length > 0
      )
    : [];

  return {
    category,
    internalTitle,
    messageBody,
    segmentCount:
      typeof record.segmentCount === "number" && Number.isFinite(record.segmentCount)
        ? Math.max(1, Math.round(record.segmentCount))
        : 1,
    groundingNotes,
    warnings,
    generatedAt:
      typeof record.generatedAt === "string" && record.generatedAt.trim()
        ? record.generatedAt.trim()
        : new Date().toISOString(),
    modelId:
      typeof record.modelId === "string" && record.modelId.trim()
        ? record.modelId.trim()
        : "gemini",
  };
}

export function sanitizeAnalysisDraftHandoff(
  raw: unknown
): AnalysisDraftHandoff | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;

  const rawCategory = record.category;
  const category: BroadcastCategory =
    typeof rawCategory === "string" &&
    VALID_CATEGORIES.has(rawCategory as BroadcastCategory)
      ? (rawCategory as BroadcastCategory)
      : "hazard_info";

  const internalTitle =
    typeof record.internalTitle === "string"
      ? record.internalTitle.trim().slice(0, 80)
      : "";
  const messageBody =
    typeof record.messageBody === "string"
      ? record.messageBody.trim().slice(0, 459)
      : "";

  if (!internalTitle || !messageBody) {
    return null;
  }

  const createdAt =
    typeof record.createdAt === "string" && record.createdAt.trim()
      ? record.createdAt.trim()
      : new Date().toISOString();

  const lastAiTemplate = sanitizeTemplateMeta(record.lastAiTemplate, category);

  return {
    category,
    internalTitle,
    messageBody,
    isAiDraft: typeof record.isAiDraft === "boolean" ? record.isAiDraft : true,
    createdAt,
    ...(lastAiTemplate ? { lastAiTemplate } : {}),
  };
}

export function saveAnalysisDraftHandoff(
  operatorId: string,
  payload: AnalysisDraftHandoff
): boolean {
  if (typeof window === "undefined" || !operatorId) return false;
  const clean = sanitizeAnalysisDraftHandoff(payload);
  if (!clean) return false;
  try {
    window.sessionStorage.setItem(
      handoffStorageKey(operatorId),
      JSON.stringify(clean)
    );
    return true;
  } catch {
    return false;
  }
}

export function consumeAnalysisDraftHandoff(
  operatorId: string
): AnalysisDraftHandoff | null {
  if (typeof window === "undefined" || !operatorId) return null;
  const key = handoffStorageKey(operatorId);
  try {
    const raw = window.sessionStorage.getItem(key);
    window.sessionStorage.removeItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return sanitizeAnalysisDraftHandoff(parsed);
  } catch {
    return null;
  }
}

export function clearAllAnalysisDraftHandoffs(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(ANALYSIS_HANDOFF_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}
