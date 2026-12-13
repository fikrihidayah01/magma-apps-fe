import { Type, type Schema } from "@google/genai";
import type { PiiSafeDynamicKnowledge } from "@/lib/ai/knowledgeAdapter";

const SIMULATION_PREFIX = "[SIMULASI CUAK]";
const UNVERIFIED_POSKO_CHECK =
  "Verifikasi resmi lokasi, rute, dan kapasitas posko oleh petugas berwenang";
const CATEGORY_ENUM = [
  "hazard_info",
  "checkin_request",
  "evacuation_instruction",
  "post_change",
  "aid_info",
];

export const EVACUATION_ANALYSIS_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    situationSummary: { type: Type.STRING },
    prioritySummary: { type: Type.STRING },
    proposedOperatorActions: { type: Type.ARRAY, items: { type: Type.STRING } },
    evacuationCandidates: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          poskoName: { type: Type.STRING },
          kecamatanName: { type: Type.STRING },
          verificationStatus: {
            type: Type.STRING,
            format: "enum",
            enum: ["verified", "candidate_unverified"],
          },
          rationale: { type: Type.STRING },
          missingChecks: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          "poskoName",
          "kecamatanName",
          "verificationStatus",
          "rationale",
          "missingChecks",
        ],
      },
    },
    recommendedCategory: { type: Type.STRING, format: "enum", enum: CATEGORY_ENUM },
    recommendedCategoryReason: { type: Type.STRING },
    informationSources: { type: Type.ARRAY, items: { type: Type.STRING } },
    dataLimitations: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    "situationSummary",
    "prioritySummary",
    "proposedOperatorActions",
    "evacuationCandidates",
    "recommendedCategory",
    "recommendedCategoryReason",
    "informationSources",
    "dataLimitations",
  ],
};

export const BROADCAST_TEMPLATE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    category: { type: Type.STRING, format: "enum", enum: CATEGORY_ENUM },
    internalTitle: { type: Type.STRING },
    messageBody: { type: Type.STRING },
    groundingNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    "category",
    "internalTitle",
    "messageBody",
    "groundingNotes",
    "warnings",
  ],
};

function normalizePoskoName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeSimulationPrefix(
  messageBody: string,
  mode: PiiSafeDynamicKnowledge["dataSourceMode"]
): string {
  const trimmed = messageBody.trim();
  if (mode === "simulation") {
    if (trimmed.startsWith(`${SIMULATION_PREFIX} `)) return trimmed;
    if (trimmed.startsWith(SIMULATION_PREFIX)) {
      return `${SIMULATION_PREFIX} ${trimmed.slice(SIMULATION_PREFIX.length).trimStart()}`;
    }
    return `${SIMULATION_PREFIX} ${trimmed}`;
  }
  return trimmed.replace(/^\[SIMULASI CUAK\]\s*/i, "").trim();
}

export function reconcileCandidates(
  rawCandidates: unknown,
  knowledge: PiiSafeDynamicKnowledge
): unknown {
  if (!Array.isArray(rawCandidates)) return rawCandidates;
  const poskoLookup = new Map(
    knowledge.poskoList.map((p) => [normalizePoskoName(p.name), p])
  );

  return rawCandidates.map((item) => {
    const candidate = item as {
      poskoName?: string;
      kecamatanName?: string;
      missingChecks?: unknown[];
      [key: string]: unknown;
    };
    const matched =
      typeof candidate.poskoName === "string"
        ? poskoLookup.get(normalizePoskoName(candidate.poskoName))
        : undefined;
    const existingChecks = Array.isArray(candidate.missingChecks)
      ? candidate.missingChecks.filter(
          (entry): entry is string =>
            typeof entry === "string" && entry.trim().length > 0
        )
      : [];

    if (matched && matched.verificationStatus === "verified") {
      const checks =
        matched.officialRouteVerified ||
        existingChecks.includes(UNVERIFIED_POSKO_CHECK)
          ? existingChecks
          : [...existingChecks, UNVERIFIED_POSKO_CHECK];
      return {
        ...candidate,
        poskoName: matched.name,
        kecamatanName: matched.kecamatanName,
        verificationStatus: matched.verificationStatus,
        missingChecks: checks,
      };
    }

    const checks = existingChecks.includes(UNVERIFIED_POSKO_CHECK)
      ? existingChecks
      : [...existingChecks, UNVERIFIED_POSKO_CHECK];
    return {
      ...candidate,
      poskoName: matched?.name ?? candidate.poskoName,
      kecamatanName: matched?.kecamatanName ?? candidate.kecamatanName,
      verificationStatus: "candidate_unverified" as const,
      missingChecks: checks,
    };
  });
}
