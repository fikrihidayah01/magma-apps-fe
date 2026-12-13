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
import { SimulationDataAdapter } from "@/lib/ai/simulationDataAdapter";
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
  SimulationDataAdapter,
  STATIC_CUAK_KNOWLEDGE,
  type DataContextAdapter,
  type PiiSafeDynamicKnowledge,
  type RegionContextInput,
  type TemplateReadinessResult,
};

export function getDataContextAdapter(): DataContextAdapter {
  const mode = process.env.AI_DATA_MODE?.trim().toLowerCase();
  return mode === "live" && isBackendConfigured()
    ? new BackendDataAdapter()
    : new SimulationDataAdapter();
}
