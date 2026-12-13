"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveAnalysisDraftHandoff } from "@/features/analysis/analysisHandoffUtils";
import {
  buildAiScopePayload,
  computeSmsSegments,
  evaluateClientTemplateReadiness,
} from "@/features/broadcast/broadcastEditorUtils";
import {
  analyzeEvacuation,
  generateTemplate,
  toBroadcastServiceError,
  type AiAnalyzeKnowledgeSummary,
} from "@/features/broadcast/services/broadcastAiService";
import { useConsole } from "@/features/console/ConsoleContext";
import type {
  AiBroadcastTemplateResult,
  AiEvacuationAnalysisResult,
  BroadcastCategory,
} from "@/types/cuak";

interface ScopedDraftState {
  scopeKey: string;
  template: AiBroadcastTemplateResult;
  internalTitle: string;
  messageBody: string;
}

export function useAnalysisController() {
  const router = useRouter();
  const {
    operator,
    filter,
    activeRegionLabel,
    dashboardSummary,
    scopedHazards,
    uniqueFilteredMembers,
    isLoading,
    isRefreshing,
    error,
    isStale,
    lastUpdatedAt,
    refreshData,
  } = useConsole();

  const aiScopeKey = `${filter.kabupatenId}|${filter.kecamatanId}|${filter.useRadiusFilter}|${filter.radiusKm}|${filter.radiusCenterLat}|${filter.radiusCenterLng}`;
  const liveUsersInScope =
    dashboardSummary?.kpi.users ?? uniqueFilteredMembers.length;

  const [selectedCategory, setSelectedCategory] =
    useState<BroadcastCategory>("hazard_info");
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [analysisUi, setAnalysisUi] = useState<{
    scopeKey: string;
    result: AiEvacuationAnalysisResult | null;
    knowledgeSummary: AiAnalyzeKnowledgeSummary | null;
    error: string | null;
  } | null>(null);

  const [generatingTemplate, setGeneratingTemplate] = useState(false);
  const [draftState, setDraftState] = useState<ScopedDraftState | null>(null);
  const [templateFeedback, setTemplateFeedback] = useState<{
    scopeKey: string;
    category: BroadcastCategory;
    missingFields: string[] | null;
    error: string | null;
  } | null>(null);

  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const templateReadiness = useMemo(
    () =>
      evaluateClientTemplateReadiness({
        category: selectedCategory,
        uniqueUsersInScope: liveUsersInScope,
        allowedKabupatenIds: operator.allowedKabupatenIds,
        kabupatenId: filter.kabupatenId,
        kecamatanId: filter.kecamatanId,
        poskoList: [],
        hazards: scopedHazards,
        mode: "live",
      }),
    [
      selectedCategory,
      liveUsersInScope,
      operator.allowedKabupatenIds,
      filter.kabupatenId,
      filter.kecamatanId,
      scopedHazards,
    ]
  );

  const scopedDraft =
    draftState?.scopeKey === aiScopeKey ? draftState : null;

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
    } catch (err: unknown) {
      setAnalysisUi({
        scopeKey: aiScopeKey,
        result: null,
        knowledgeSummary: null,
        error: toBroadcastServiceError(
          err,
          "Gagal menjalankan analisis situasi AI."
        ).message,
      });
    } finally {
      setAnalyzingAi(false);
    }
  }, [aiScopeKey, analyzingAi, filter]);

  const handleSelectCategory = useCallback((category: BroadcastCategory) => {
    setSelectedCategory(category);
    setTemplateFeedback(null);
    setCopyStatus("idle");
  }, []);

  const handleApplyRecommendedCategory = useCallback(
    (category: BroadcastCategory) => {
      handleSelectCategory(category);
      const target = document.getElementById("ai-template-workspace");
      if (target) {
        const reduceMotion =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      }
    },
    [handleSelectCategory]
  );

  const handleGenerateTemplate = useCallback(async () => {
    if (generatingTemplate || !templateReadiness.ready) return;
    setGeneratingTemplate(true);
    setTemplateFeedback(null);
    setCopyStatus("idle");
    try {
      const { template } = await generateTemplate({
        ...buildAiScopePayload(filter),
        category: selectedCategory,
      });
      setDraftState({
        scopeKey: aiScopeKey,
        template,
        internalTitle: template.internalTitle,
        messageBody: template.messageBody,
      });
    } catch (err: unknown) {
      const normalized = toBroadcastServiceError(
        err,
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
  }, [
    aiScopeKey,
    filter,
    generatingTemplate,
    selectedCategory,
    templateReadiness.ready,
  ]);

  const updateDraftTitle = useCallback(
    (value: string) => {
      setDraftState((prev) =>
        prev && prev.scopeKey === aiScopeKey
          ? { ...prev, internalTitle: value }
          : prev
      );
    },
    [aiScopeKey]
  );

  const updateDraftBody = useCallback(
    (value: string) => {
      setCopyStatus("idle");
      setDraftState((prev) =>
        prev && prev.scopeKey === aiScopeKey
          ? { ...prev, messageBody: value }
          : prev
      );
    },
    [aiScopeKey]
  );

  const handleCopyDraft = useCallback(async () => {
    if (!scopedDraft || !scopedDraft.messageBody.trim()) return;
    try {
      await navigator.clipboard.writeText(scopedDraft.messageBody.trim());
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus("idle");
    }, 3000);
  }, [scopedDraft]);

  const handleHandoffToBroadcast = useCallback(() => {
    if (!scopedDraft) return;
    const title = scopedDraft.internalTitle.trim();
    const body = scopedDraft.messageBody.trim();
    if (!title || !body) return;

    saveAnalysisDraftHandoff(operator.id, {
      category: scopedDraft.template.category,
      internalTitle: title,
      messageBody: body,
      isAiDraft: true,
      createdAt: new Date().toISOString(),
      lastAiTemplate: scopedDraft.template,
    });
    router.push("/broadcast");
  }, [operator.id, router, scopedDraft]);

  const trimmedLength = scopedDraft ? scopedDraft.messageBody.trim().length : 0;
  const segments = scopedDraft
    ? computeSmsSegments(scopedDraft.messageBody.trim())
    : 0;

  return {
    filter,
    activeRegionLabel,
    dashboardSummary,
    scopedHazardsCount: scopedHazards.length,
    isLoading,
    isRefreshing,
    error,
    isStale,
    lastUpdatedAt,
    refreshData,
    selectedCategory,
    handleSelectCategory,
    analyzingAi,
    scopedAnalysis: analysisUi?.scopeKey === aiScopeKey ? analysisUi : null,
    handleAnalyzeSituation,
    handleApplyRecommendedCategory,
    generatingTemplate,
    templateReadiness,
    scopedDraft,
    trimmedLength,
    segments,
    scopedFeedback:
      templateFeedback?.scopeKey === aiScopeKey &&
      templateFeedback.category === selectedCategory
        ? templateFeedback
        : null,
    handleGenerateTemplate,
    updateDraftTitle,
    updateDraftBody,
    copyStatus,
    handleCopyDraft,
    handleHandoffToBroadcast,
  };
}
