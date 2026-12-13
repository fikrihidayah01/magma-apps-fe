"use client";

import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  applyAiTemplateToDraft,
  buildAiScopePayload,
  evaluateClientTemplateReadiness,
  type EditorDraftState,
} from "@/features/broadcast/broadcastEditorUtils";
import {
  analyzeEvacuation,
  generateTemplate,
  toBroadcastServiceError,
  type AiAnalyzeKnowledgeSummary,
} from "@/features/broadcast/services/broadcastAiService";
import type {
  AiBroadcastTemplateResult,
  AiEvacuationAnalysisResult,
  BroadcastCategory,
  MagmaHazardRecord,
  RegionFilterState,
} from "@/types/cuak";

export function useBroadcastAiState(params: {
  filter: RegionFilterState;
  allowedKabupatenIds: string[];
  liveUsersInScope: number;
  scopedHazards: MagmaHazardRecord[];
  selectedCategory: BroadcastCategory;
  setDraft: Dispatch<SetStateAction<EditorDraftState>>;
}) {
  const {
    filter,
    allowedKabupatenIds,
    liveUsersInScope,
    scopedHazards,
    selectedCategory,
    setDraft,
  } = params;

  const aiScopeKey = `${filter.kabupatenId}|${filter.kecamatanId}|${filter.useRadiusFilter}|${filter.radiusKm}|${filter.radiusCenterLat}|${filter.radiusCenterLng}`;

  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [analysisUi, setAnalysisUi] = useState<{
    scopeKey: string;
    result: AiEvacuationAnalysisResult | null;
    knowledgeSummary: AiAnalyzeKnowledgeSummary | null;
    error: string | null;
  } | null>(null);
  const [generatingTemplate, setGeneratingTemplate] = useState(false);
  const [lastAiTemplate, setLastAiTemplate] =
    useState<AiBroadcastTemplateResult | null>(null);
  const [templateFeedback, setTemplateFeedback] = useState<{
    scopeKey: string;
    category: BroadcastCategory;
    missingFields: string[] | null;
    error: string | null;
  } | null>(null);

  const templateReadiness = useMemo(
    () =>
      evaluateClientTemplateReadiness({
        category: selectedCategory,
        uniqueUsersInScope: liveUsersInScope,
        allowedKabupatenIds,
        kabupatenId: filter.kabupatenId,
        kecamatanId: filter.kecamatanId,
        poskoList: [],
        hazards: scopedHazards,
        mode: "live",
      }),
    [
      selectedCategory,
      liveUsersInScope,
      allowedKabupatenIds,
      filter.kabupatenId,
      filter.kecamatanId,
      scopedHazards,
    ]
  );

  const handleAnalyzeSituation = useCallback(async () => {
    if (analyzingAi) return;
    setAnalyzingAi(true);
    setAnalysisUi((prev) =>
      prev?.scopeKey === aiScopeKey ? { ...prev, error: null } : null
    );
    try {
      const res = await analyzeEvacuation(buildAiScopePayload(filter));
      setAnalysisUi({
        scopeKey: aiScopeKey,
        result: res.analysis,
        knowledgeSummary: res.knowledgeSummary,
        error: null,
      });
    } catch (error: unknown) {
      setAnalysisUi({
        scopeKey: aiScopeKey,
        result: null,
        knowledgeSummary: null,
        error: toBroadcastServiceError(
          error,
          "Gagal menjalankan analisis situasi AI."
        ).message,
      });
    } finally {
      setAnalyzingAi(false);
    }
  }, [aiScopeKey, analyzingAi, filter]);

  const handleGenerateAiTemplate = useCallback(async () => {
    if (generatingTemplate || !templateReadiness.ready) return;
    setGeneratingTemplate(true);
    setTemplateFeedback(null);
    setDraft((prev) => ({ ...prev, aiDraftConfirmed: false }));
    try {
      const { template } = await generateTemplate({
        ...buildAiScopePayload(filter),
        category: selectedCategory,
      });
      setLastAiTemplate(template);
      setDraft(applyAiTemplateToDraft(template));
    } catch (error: unknown) {
      const normalized = toBroadcastServiceError(
        error,
        "Gagal membuat draft template AI."
      );
      setTemplateFeedback({
        scopeKey: aiScopeKey,
        category: selectedCategory,
        missingFields:
          normalized.status === 422 && normalized.missingFields?.length
            ? normalized.missingFields
            : null,
        error: normalized.message,
      });
    } finally {
      setGeneratingTemplate(false);
    }
  }, [aiScopeKey, filter, generatingTemplate, selectedCategory, setDraft, templateReadiness.ready]);

  return {
    analyzingAi,
    scopedAnalysis: analysisUi?.scopeKey === aiScopeKey ? analysisUi : null,
    handleAnalyzeSituation,
    generatingTemplate,
    lastAiTemplate,
    setLastAiTemplate,
    setTemplateFeedback,
    templateReadiness,
    scopedFeedback:
      templateFeedback?.scopeKey === aiScopeKey &&
      templateFeedback.category === selectedCategory
        ? templateFeedback
        : null,
    handleGenerateAiTemplate,
  };
}
