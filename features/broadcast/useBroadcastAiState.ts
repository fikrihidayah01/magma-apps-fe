"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  applyAiTemplateToDraft,
  buildAiScopePayload,
  type ClientTemplateReadiness,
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
  RegionFilterState,
} from "@/types/cuak";

interface UseBroadcastAiStateParams {
  filter: RegionFilterState;
  aiScopeKey: string;
  draft: EditorDraftState;
  setDraft: Dispatch<SetStateAction<EditorDraftState>>;
  templateReadiness: ClientTemplateReadiness;
}

export function useBroadcastAiState({
  filter,
  aiScopeKey,
  draft,
  setDraft,
  templateReadiness,
}: UseBroadcastAiStateParams) {
  const [modeTab, setModeTab] = useState<"manual" | "ai">("manual");
  const modeTabRef = useRef<"manual" | "ai">("manual");
  const aiScopeKeyRef = useRef(aiScopeKey);
  const templateRequestSeqRef = useRef(0);
  const analyzeRequestSeqRef = useRef(0);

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

  useEffect(() => {
    aiScopeKeyRef.current = aiScopeKey;
  }, [aiScopeKey]);

  const cancelInFlightAiTemplate = useCallback(() => {
    templateRequestSeqRef.current += 1;
    setGeneratingTemplate(false);
  }, []);

  const handleChangeModeTab = useCallback(
    (nextTab: "manual" | "ai") => {
      modeTabRef.current = nextTab;
      setModeTab(nextTab);
      if (nextTab === "manual") {
        cancelInFlightAiTemplate();
      }
    },
    [cancelInFlightAiTemplate]
  );

  const resetTemplateFeedback = useCallback(
    (clearLastTemplate = false) => {
      cancelInFlightAiTemplate();
      setTemplateFeedback(null);
      if (clearLastTemplate) {
        setLastAiTemplate(null);
      }
    },
    [cancelInFlightAiTemplate]
  );

  const handleAnalyzeSituation = useCallback(async () => {
    if (analyzingAi) return;
    const requestSeq = ++analyzeRequestSeqRef.current;
    const requestScope = aiScopeKey;

    setAnalyzingAi(true);
    setAnalysisUi((prev) =>
      prev?.scopeKey === requestScope ? { ...prev, error: null } : null
    );
    try {
      const response = await analyzeEvacuation(buildAiScopePayload(filter));
      if (
        analyzeRequestSeqRef.current !== requestSeq ||
        aiScopeKeyRef.current !== requestScope
      ) {
        return;
      }
      setAnalysisUi({
        scopeKey: requestScope,
        result: response.analysis,
        knowledgeSummary: response.knowledgeSummary,
        error: null,
      });
    } catch (error: unknown) {
      if (
        analyzeRequestSeqRef.current !== requestSeq ||
        aiScopeKeyRef.current !== requestScope
      ) {
        return;
      }
      const normalized = toBroadcastServiceError(
        error,
        "Gagal menjalankan analisis situasi AI."
      );
      setAnalysisUi({
        scopeKey: requestScope,
        result: null,
        knowledgeSummary: null,
        error: normalized.message,
      });
    } finally {
      if (analyzeRequestSeqRef.current === requestSeq) {
        setAnalyzingAi(false);
      }
    }
  }, [analyzingAi, aiScopeKey, filter]);

  const handleGenerateAiTemplate = useCallback(async () => {
    if (
      generatingTemplate ||
      !templateReadiness.ready ||
      modeTabRef.current !== "ai"
    ) {
      return;
    }

    const requestSeq = ++templateRequestSeqRef.current;
    const requestScope = aiScopeKey;
    const requestCategory = draft.category;

    setGeneratingTemplate(true);
    setTemplateFeedback(null);
    setDraft((prev) => ({ ...prev, aiDraftConfirmed: false }));

    try {
      const { template } = await generateTemplate({
        ...buildAiScopePayload(filter),
        category: requestCategory,
      });
      if (
        templateRequestSeqRef.current !== requestSeq ||
        modeTabRef.current !== "ai" ||
        aiScopeKeyRef.current !== requestScope
      ) {
        return;
      }
      setLastAiTemplate(template);
      setDraft(applyAiTemplateToDraft(template));
    } catch (error: unknown) {
      if (
        templateRequestSeqRef.current !== requestSeq ||
        modeTabRef.current !== "ai" ||
        aiScopeKeyRef.current !== requestScope
      ) {
        return;
      }
      const normalized = toBroadcastServiceError(
        error,
        "Gagal membuat draft template AI."
      );
      setTemplateFeedback({
        scopeKey: requestScope,
        category: requestCategory,
        missingFields:
          normalized.status === 422 && normalized.missingFields?.length
            ? normalized.missingFields
            : null,
        error: normalized.message,
      });
    } finally {
      if (templateRequestSeqRef.current === requestSeq) {
        setGeneratingTemplate(false);
      }
    }
  }, [
    aiScopeKey,
    draft.category,
    filter,
    generatingTemplate,
    setDraft,
    templateReadiness.ready,
  ]);

  const scopedAnalysis = analysisUi?.scopeKey === aiScopeKey ? analysisUi : null;
  const scopedFeedback =
    templateFeedback?.scopeKey === aiScopeKey &&
    templateFeedback.category === draft.category
      ? templateFeedback
      : null;

  return {
    modeTab,
    handleChangeModeTab,
    analyzingAi,
    scopedAnalysis,
    generatingTemplate,
    lastAiTemplate,
    scopedFeedback,
    resetTemplateFeedback,
    handleAnalyzeSituation,
    handleGenerateAiTemplate,
  };
}
