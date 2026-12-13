import { GoogleGenAI, type Schema } from "@google/genai";
import {
  BROADCAST_TEMPLATE_RESPONSE_SCHEMA,
  EVACUATION_ANALYSIS_RESPONSE_SCHEMA,
  normalizeSimulationPrefix,
  reconcileCandidates,
} from "@/lib/ai/geminiSchemas";
import {
  assertNoPiiInString,
  PiiLeakDetectedError,
  STATIC_CUAK_KNOWLEDGE,
  type PiiSafeDynamicKnowledge,
} from "@/lib/ai/knowledgeAdapter";
import { computeSmsSegments } from "@/lib/geo/hazardMath";
import {
  aiBroadcastTemplateSchema,
  aiEvacuationAnalysisSchema,
} from "@/lib/validation/schemas";
import type {
  AiBroadcastTemplateResult,
  AiEvacuationAnalysisResult,
  BroadcastCategory,
} from "@/types/cuak";

const GEMINI_TIMEOUT_MS = 15000;
const GEMINI_TRANSIENT_RETRY_DELAY_MS = 600;

export class GeminiWrapperError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "GeminiWrapperError";
    this.status = status;
  }
}

export interface GenerateContentCallParams {
  model: string;
  contents: string;
  config: {
    systemInstruction: string;
    responseMimeType: "application/json";
    responseSchema: Schema;
    temperature: number;
    abortSignal?: AbortSignal;
  };
}

export type GenerateContentFn = (
  params: GenerateContentCallParams
) => Promise<{ text?: string | undefined }>;

function getDefaultRunner(apiKey: string): GenerateContentFn {
  const ai = new GoogleGenAI({ apiKey });
  return (params) => ai.models.generateContent(params);
}

function resolveAiRuntimeConfig(generateContentFn?: GenerateContentFn): {
  modelId: string;
  runner: GenerateContentFn;
} {
  if (process.env.AI_ENABLED?.trim().toLowerCase() === "false") {
    throw new GeminiWrapperError(
      503,
      "Layanan asisten AI sedang dinonaktifkan; alur broadcast manual tetap tersedia."
    );
  }
  const modelId = process.env.GEMINI_MODEL?.trim();
  if (!modelId) {
    throw new GeminiWrapperError(
      503,
      "Konfigurasi model AI (GEMINI_MODEL) belum tersedia; alur broadcast manual tetap tersedia."
    );
  }
  if (generateContentFn) return { modelId, runner: generateContentFn };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiWrapperError(
      503,
      "Kredensial layanan AI belum terkonfigurasi; alur broadcast manual tetap tersedia."
    );
  }
  return { modelId, runner: getDefaultRunner(apiKey) };
}

function isTransientGeminiUnavailable(error: unknown): boolean {
  const maybeObj = error as { status?: unknown; message?: unknown } | undefined;
  const status = typeof maybeObj?.status === "number" ? maybeObj.status : undefined;
  const message = typeof maybeObj?.message === "string" ? maybeObj.message : "";
  return status === 503 || /503|unavailable|high demand|overloaded/i.test(message);
}

function mapGeminiError(error: unknown): GeminiWrapperError {
  if (error instanceof GeminiWrapperError) return error;
  if (error instanceof PiiLeakDetectedError) {
    return new GeminiWrapperError(500, "Pengiriman ke AI diblokir oleh pemeriksaan privasi internal.");
  }

  const maybeObj = error as { name?: unknown; status?: unknown; message?: unknown } | undefined;
  const message = typeof maybeObj?.message === "string" ? maybeObj.message : "";
  const status = typeof maybeObj?.status === "number" ? maybeObj.status : undefined;

  if (maybeObj?.name === "AbortError" || /timeout|timed out|abort/i.test(message)) {
    return new GeminiWrapperError(
      504,
      "Permintaan ke layanan AI melebihi batas waktu; alur broadcast manual tetap tersedia."
    );
  }
  if (status === 429 || /429|resource_exhausted|quota|rate limit/i.test(message)) {
    return new GeminiWrapperError(
      429,
      "Kuota layanan AI sedang penuh; alur broadcast manual tetap tersedia."
    );
  }
  if (status === 401 || status === 403 || /api key|permission/i.test(message)) {
    return new GeminiWrapperError(503, "Konfigurasi kredensial layanan AI tidak valid atau belum siap.");
  }
  if (isTransientGeminiUnavailable(error)) {
    return new GeminiWrapperError(
      503,
      "Layanan AI Gemini sedang sibuk sementara (high demand). Silakan coba lagi atau gunakan editor manual."
    );
  }
  return new GeminiWrapperError(
    502,
    "Respons AI tidak memenuhi format terverifikasi; silakan coba lagi atau gunakan editor manual."
  );
}

async function invokeGeminiWithTimeout(
  runner: GenerateContentFn,
  params: GenerateContentCallParams
): Promise<string> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        const timeoutErr = new Error("Gemini request timeout");
        timeoutErr.name = "AbortError";
        reject(timeoutErr);
      }, GEMINI_TIMEOUT_MS);
    });

    const runAttempt = async (): Promise<{ text?: string | undefined }> => {
      try {
        return await runner({
          ...params,
          config: { ...params.config, abortSignal: controller.signal },
        });
      } catch (err: unknown) {
        if (!controller.signal.aborted && isTransientGeminiUnavailable(err)) {
          await new Promise((resolve) =>
            setTimeout(resolve, GEMINI_TRANSIENT_RETRY_DELAY_MS)
          );
          if (!controller.signal.aborted) {
            return await runner({
              ...params,
              config: { ...params.config, abortSignal: controller.signal },
            });
          }
        }
        throw err;
      }
    };

    const response = await Promise.race([runAttempt(), timeoutPromise]);

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new GeminiWrapperError(
        502,
        "Respons AI tidak memenuhi format terverifikasi; silakan coba lagi atau gunakan editor manual."
      );
    }
    return rawText;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function generateEvacuationAnalysis(
  knowledge: PiiSafeDynamicKnowledge,
  generateContentFn?: GenerateContentFn
): Promise<AiEvacuationAnalysisResult> {
  const { modelId, runner } = resolveAiRuntimeConfig(generateContentFn);
  const prompt = [
    "Analisis situasi kesiapsiagaan dan evakuasi untuk operator Find My CUAK berdasarkan DYNAMIC_KNOWLEDGE terverifikasi berikut.",
    "Hasilkan JSON sesuai skema: situationSummary, prioritySummary, proposedOperatorActions (1-6), evacuationCandidates (dari poskoList), recommendedCategory, recommendedCategoryReason, informationSources (1-6), dan dataLimitations (1-6).",
    `DYNAMIC_KNOWLEDGE=${JSON.stringify(knowledge)}`,
  ].join("\n");

  assertNoPiiInString(prompt);

  try {
    const rawText = await invokeGeminiWithTimeout(runner, {
      model: modelId,
      contents: prompt,
      config: {
        systemInstruction: STATIC_CUAK_KNOWLEDGE,
        responseMimeType: "application/json",
        responseSchema: EVACUATION_ANALYSIS_RESPONSE_SCHEMA,
        temperature: 0.2,
      },
    });

    const parsedJson = JSON.parse(rawText) as {
      evacuationCandidates?: unknown;
      [key: string]: unknown;
    };
    const validated = aiEvacuationAnalysisSchema.safeParse({
      ...parsedJson,
      evacuationCandidates: reconcileCandidates(parsedJson.evacuationCandidates, knowledge),
    });

    if (!validated.success) {
      throw new GeminiWrapperError(
        502,
        "Respons AI tidak memenuhi format terverifikasi; silakan coba lagi atau gunakan editor manual."
      );
    }

    assertNoPiiInString(JSON.stringify(validated.data));
    return { ...validated.data, generatedAt: new Date().toISOString(), modelId };
  } catch (error: unknown) {
    throw mapGeminiError(error);
  }
}

export async function generateBroadcastTemplate(
  knowledge: PiiSafeDynamicKnowledge,
  category: BroadcastCategory,
  generateContentFn?: GenerateContentFn
): Promise<AiBroadcastTemplateResult> {
  const { modelId, runner } = resolveAiRuntimeConfig(generateContentFn);
  const categoryGuidance =
    category === "aid_info"
      ? "Untuk kategori aid_info (Informasi Bantuan), fokus pada koordinasi layanan dan informasi bantuan resmi (logistik, air bersih, layanan kesehatan) tanpa mengarang nama posko atau titik distribusi yang tidak ada dalam DYNAMIC_KNOWLEDGE."
      : "";
  const prompt = [
    `Buat draft SMS operator Find My CUAK untuk kategori "${category}" berdasarkan DYNAMIC_KNOWLEDGE berikut.`,
    "Aturan: isi internalTitle (3-80 karakter) dan messageBody (10-459 karakter) siap pakai tanpa placeholder atau koordinat desimal, sebutkan wilayah target dan sumber resmi.",
    ...(categoryGuidance ? [categoryGuidance] : []),
    knowledge.dataSourceMode === "simulation"
      ? "Karena dataSourceMode='simulation', awali messageBody dengan '[SIMULASI CUAK] '."
      : "Mode dataSourceMode='live_backend': jangan sertakan '[SIMULASI CUAK]'.",
    `DYNAMIC_KNOWLEDGE=${JSON.stringify(knowledge)}`,
  ].join("\n");

  assertNoPiiInString(prompt);

  try {
    const rawText = await invokeGeminiWithTimeout(runner, {
      model: modelId,
      contents: prompt,
      config: {
        systemInstruction: STATIC_CUAK_KNOWLEDGE,
        responseMimeType: "application/json",
        responseSchema: BROADCAST_TEMPLATE_RESPONSE_SCHEMA,
        temperature: 0.2,
      },
    });

    const parsedJson = JSON.parse(rawText) as {
      internalTitle?: unknown;
      messageBody?: unknown;
      [key: string]: unknown;
    };

    const normalizedBody =
      typeof parsedJson.messageBody === "string"
        ? normalizeSimulationPrefix(parsedJson.messageBody, knowledge.dataSourceMode)
        : parsedJson.messageBody;

    const validated = aiBroadcastTemplateSchema.safeParse({
      ...parsedJson,
      category,
      messageBody: normalizedBody,
    });

    if (!validated.success) {
      throw new GeminiWrapperError(
        502,
        "Respons AI tidak memenuhi format terverifikasi; silakan coba lagi atau gunakan editor manual."
      );
    }

    assertNoPiiInString(`${validated.data.internalTitle}\n${validated.data.messageBody}`);

    return {
      ...validated.data,
      segmentCount: computeSmsSegments(validated.data.messageBody),
      generatedAt: new Date().toISOString(),
      modelId,
    };
  } catch (error: unknown) {
    throw mapGeminiError(error);
  }
}
