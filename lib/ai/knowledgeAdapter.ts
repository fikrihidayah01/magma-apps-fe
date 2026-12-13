import { BackendDataAdapter } from "@/lib/ai/backendDataAdapter";
import {
  assertNoPiiInString,
  BackendUnavailableError,
  checkTemplateDataReadiness,
  PiiLeakDetectedError,
  STATIC_CUAK_KNOWLEDGE,
  type DataContextAdapter,
  type RegionContextInput,
  type TemplateReadinessResult,
} from "@/lib/ai/knowledgeContracts";
import { isBackendConfigured } from "@/lib/api/server";
import {
  piiSafeDynamicKnowledgeSchema,
  type PiiSafeDynamicKnowledge,
} from "@/lib/validation/schemas";

export {
  assertNoPiiInString,
  BackendDataAdapter,
  BackendUnavailableError,
  checkTemplateDataReadiness,
  PiiLeakDetectedError,
  piiSafeDynamicKnowledgeSchema,
  STATIC_CUAK_KNOWLEDGE,
  type DataContextAdapter,
  type PiiSafeDynamicKnowledge,
  type RegionContextInput,
  type TemplateReadinessResult,
};

export function getDataContextAdapter(): DataContextAdapter {
  const mode = process.env.AI_DATA_MODE?.trim().toLowerCase();
  if (mode !== "live") {
    throw new BackendUnavailableError(
      "Mode data AI belum aktif pada mode live (AI_DATA_MODE harus bernilai 'live'). Alur broadcast manual tetap tersedia."
    );
  }
  if (!isBackendConfigured()) {
    throw new BackendUnavailableError(
      "BACKEND_API_URL belum dikonfigurasi untuk layanan AI live."
    );
  }
  return new BackendDataAdapter();
}
