"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildBackendMonitoringFilter, buildPreviewRequestKey, isPreviewExpiredTimestamp,
  isTerminalBackendBatchStatus, isUuidString, stripSimulationPrefix,
} from "@/features/broadcast/broadcastBackendUtils";
import {
  analyzeBroadcastTargets, applyAiTemplateToDraft, applyManualTemplateToDraft,
  buildAiScopePayload, computeSmsSegments, createClientRequestId,
  evaluateClientTemplateReadiness, type EditorDraftState,
} from "@/features/broadcast/broadcastEditorUtils";
import {
  analyzeEvacuation, confirmBackendBroadcast, createBroadcastPreview,
  generateTemplate, listBroadcastBatchesWithMeta, pollBatchStatus,
  sendBroadcast, toBroadcastServiceError, type AiAnalyzeKnowledgeSummary,
} from "@/features/broadcast/services/broadcastAiService";
import { useConsole } from "@/features/console/ConsoleContext";
import type { BackendBroadcastBatch, BackendBroadcastPreview } from "@/lib/api/broadcastBackendSchemas";
import { OPERATIONAL_BROADCAST_TEMPLATES } from "@/lib/data/operatorDataset";
import type {
  AiBroadcastTemplateResult, AiEvacuationAnalysisResult,
  BroadcastBatchRecord, BroadcastCategory,
} from "@/types/cuak";

const MAX_AUTO_POLL_ATTEMPTS = 12;
const AUTO_POLL_INTERVAL_MS = 2500;

export function useBroadcastController() {
  const {
    operator, dataSource, allowedRegions, dashboardSummary, scopedHazards,
    uniqueFilteredMembers, filter, activeRegionLabel,
    broadcastBatches, addBroadcastBatch, updateBroadcastBatch,
  } = useConsole();

  const [backendMode, setBackendMode] = useState(dataSource === "live");
  const [includeStaleGps, setIncludeStaleGps] = useState(false);
  const [draft, setDraft] = useState<EditorDraftState>(() => ({
    category: "hazard_info",
    internalTitle: OPERATIONAL_BROADCAST_TEMPLATES.hazard_info.defaultTitle,
    messageBody: OPERATIONAL_BROADCAST_TEMPLATES.hazard_info.body,
    isAiDraft: false,
    aiDraftConfirmed: false,
  }));

  const targetAnalysis = useMemo(
    () => analyzeBroadcastTargets(uniqueFilteredMembers, includeStaleGps),
    [uniqueFilteredMembers, includeStaleGps]
  );
  const sortedTargetUserIds = useMemo(
    () => targetAnalysis.validUniqueTargets.map((m) => m.userId).sort().join(","),
    [targetAnalysis.validUniqueTargets]
  );

  const scopeFingerprint = `${activeRegionLabel}|${filter.useRadiusFilter}|${filter.radiusKm}|${filter.radiusCenterLat}|${filter.radiusCenterLng}|${includeStaleGps}|${sortedTargetUserIds}`;
  const aiScopeKey = `${filter.kabupatenId}|${filter.kecamatanId}|${filter.useRadiusFilter}|${filter.radiusKm}|${filter.radiusCenterLat}|${filter.radiusCenterLng}`;
  const [confirmedFingerprint, setConfirmedFingerprint] = useState(scopeFingerprint);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingRequest, setPendingRequest] = useState<{ key: string; id: string } | null>(null);
  const [latestBatchId, setLatestBatchId] = useState<string | null>(broadcastBatches[0]?.id ?? null);

  const [bePreviewState, setBePreviewState] = useState<{ key: string; preview: BackendBroadcastPreview } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [backendStatusById, setBackendStatusById] = useState<Record<string, BackendBroadcastBatch["status"]>>({});
  const [pollingLatest, setPollingLatest] = useState(false);
  const idempotencyKeysRef = useRef<Map<string, string>>(new Map());
  const pollTimerRef = useRef<number | null>(null);

  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [analysisUi, setAnalysisUi] = useState<{
    scopeKey: string;
    result: AiEvacuationAnalysisResult | null;
    knowledgeSummary: AiAnalyzeKnowledgeSummary | null;
    error: string | null;
  } | null>(null);
  const [generatingTemplate, setGeneratingTemplate] = useState(false);
  const [lastAiTemplate, setLastAiTemplate] = useState<AiBroadcastTemplateResult | null>(null);
  const [templateFeedback, setTemplateFeedback] = useState<{
    scopeKey: string;
    category: BroadcastCategory;
    missingFields: string[] | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void listBroadcastBatchesWithMeta()
      .then((meta) => {
        if (!active) return;
        setBackendMode(meta.backendMode);
        for (const batch of [...meta.batches].reverse()) addBroadcastBatch(batch);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
    };
  }, [addBroadcastBatch]);

  const effectiveBackendMode = backendMode || dataSource === "live";
  const liveUsersInScope = dashboardSummary?.kpi.users ?? uniqueFilteredMembers.length;
  const templateReadiness = useMemo(
    () =>
      evaluateClientTemplateReadiness({
        category: draft.category,
        uniqueUsersInScope: effectiveBackendMode ? liveUsersInScope : uniqueFilteredMembers.length,
        allowedKabupatenIds: operator.allowedKabupatenIds,
        kabupatenId: filter.kabupatenId,
        kecamatanId: filter.kecamatanId,
        poskoList: effectiveBackendMode ? [] : undefined,
        hazards: effectiveBackendMode ? scopedHazards : undefined,
        mode: effectiveBackendMode ? "live" : "simulation",
      }),
    [draft.category, effectiveBackendMode, liveUsersInScope, uniqueFilteredMembers.length, operator.allowedKabupatenIds, filter.kabupatenId, filter.kecamatanId, scopedHazards]
  );

  const visibleBatches = useMemo(
    () => (effectiveBackendMode ? broadcastBatches.filter((b) => !b.id.startsWith("BATCH-SIM-")) : broadcastBatches),
    [broadcastBatches, effectiveBackendMode]
  );
  const latestBatch = useMemo(
    () => visibleBatches.find((b) => b.id === latestBatchId) ?? visibleBatches[0] ?? null,
    [visibleBatches, latestBatchId]
  );

  const [expiryNowMs, setExpiryNowMs] = useState(() => Date.now());
  const trimmedMessage = draft.messageBody.trim();
  const strippedMessage = stripSimulationPrefix(trimmedMessage);
  const previewRequestKey = buildPreviewRequestKey(filter, draft.category, strippedMessage);
  const matchingBePreview = bePreviewState?.key === previewRequestKey ? bePreviewState.preview : null;
  const bePreviewExpired = matchingBePreview ? isPreviewExpiredTimestamp(matchingBePreview.expires_at, expiryNowMs) : false;
  const activeBePreview = matchingBePreview && !bePreviewExpired ? matchingBePreview : null;

  useEffect(() => {
    if (!reviewModalOpen || !matchingBePreview || bePreviewExpired) return;
    const remainingMs = Math.max(0, Date.parse(matchingBePreview.expires_at) - Date.now());
    const timer = window.setTimeout(() => setExpiryNowMs(Date.now()), remainingMs + 50);
    return () => window.clearTimeout(timer);
  }, [reviewModalOpen, matchingBePreview, bePreviewExpired]);

  const previewExpired = !effectiveBackendMode && confirmedFingerprint !== scopeFingerprint;
  const segments = computeSmsSegments(trimmedMessage);
  const effectiveRegionLabel = filter.useRadiusFilter ? `${activeRegionLabel} (Radius ${filter.radiusKm} km)` : activeRegionLabel;
  const requestDedupeKey = `${scopeFingerprint}|${draft.category}|${draft.internalTitle.trim()}|${trimmedMessage}`;
  const activeRequestId = pendingRequest?.key === requestDedupeKey ? pendingRequest.id : null;
  const canOpenReview = effectiveBackendMode
    ? draft.internalTitle.trim().length >= 3 && strippedMessage.length >= 1 && !submitting && !previewLoading
    : !previewExpired && targetAnalysis.validUniqueTargets.length > 0 && draft.internalTitle.trim().length >= 3 && trimmedMessage.length >= 10 && !submitting;

  const upsertBatchInContext = useCallback(
    (batch: BroadcastBatchRecord) => {
      if (broadcastBatches.some((item) => item.id === batch.id)) updateBroadcastBatch(batch);
      else addBroadcastBatch(batch);
      setLatestBatchId(batch.id);
    },
    [addBroadcastBatch, broadcastBatches, updateBroadcastBatch]
  );

  const pollOnce = useCallback(
    async (batchId: string): Promise<BackendBroadcastBatch["status"] | null> => {
      setPollingLatest(true);
      try {
        const res = await pollBatchStatus(batchId);
        upsertBatchInContext(res.batch);
        if (!res.backendBatch) return null;
        const nextStatus = res.backendBatch.status;
        setBackendStatusById((prev) => ({ ...prev, [batchId]: nextStatus }));
        return nextStatus;
      } finally {
        setPollingLatest(false);
      }
    },
    [upsertBatchInContext]
  );

  const startAutoPoll = useCallback(
    (batchId: string) => {
      const scheduleNext = (attempt: number) => {
        if (attempt >= MAX_AUTO_POLL_ATTEMPTS) return;
        if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = window.setTimeout(async () => {
          try {
            const status = await pollOnce(batchId);
            if (status && !isTerminalBackendBatchStatus(status)) scheduleNext(attempt + 1);
          } catch {
            // Stop automatic retries cleanly; operator can poll manually
          }
        }, AUTO_POLL_INTERVAL_MS);
      };
      scheduleNext(0);
    },
    [pollOnce]
  );

  async function requestBackendPreview(): Promise<BackendBroadcastPreview | null> {
    if (previewLoading) return null;
    if (strippedMessage.length < 1) {
      setPreviewError("Isi pesan minimal 1 karakter sebelum membuat preview backend.");
      return null;
    }
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const response = await createBroadcastPreview({
        filter: buildBackendMonitoringFilter(filter, operator.allowedKabupatenIds, allowedRegions),
        category: draft.category,
        message: strippedMessage,
        internalTitle: draft.internalTitle.trim(),
        regionLabel: effectiveRegionLabel,
        isAiDraft: draft.isAiDraft,
      });
      setBackendMode(response.backendMode);
      setExpiryNowMs(Date.now());
      setBePreviewState({ key: previewRequestKey, preview: response.preview });
      return response.preview;
    } catch (error: unknown) {
      setPreviewError(toBroadcastServiceError(error, "Gagal membuat preview target dari backend.").message);
      return null;
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleOpenReview() {
    setSubmitError(null);
    if (!effectiveBackendMode) {
      if (!activeRequestId) setPendingRequest({ key: requestDedupeKey, id: createClientRequestId("cuak-bcast") });
      setReviewModalOpen(true);
      return;
    }
    const preview = activeBePreview ?? (await requestBackendPreview());
    if (!preview) return;
    if (preview.unique_numbers === 0) {
      setPreviewError("Tidak ada penerima eligible pada backend untuk filter wilayah dan pesan saat ini.");
      return;
    }
    setReviewModalOpen(true);
  }

  async function confirmLiveBackendSend(): Promise<void> {
    if (!activeBePreview) {
      setSubmitError("Preview broadcast sudah kedaluwarsa atau berubah. Tutup dialog dan buat preview baru.");
      return;
    }
    let idempotencyKey = idempotencyKeysRef.current.get(activeBePreview.preview_id);
    if (!idempotencyKey) {
      idempotencyKey = createClientRequestId("cuak-idem");
      idempotencyKeysRef.current.set(activeBePreview.preview_id, idempotencyKey);
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await confirmBackendBroadcast({
        preview_id: activeBePreview.preview_id,
        idempotencyKey,
        internalTitle: draft.internalTitle.trim(),
        regionLabel: effectiveRegionLabel,
        category: draft.category,
        messageBody: activeBePreview.message,
        isAiDraft: draft.isAiDraft,
        aiDraftConfirmed: draft.isAiDraft ? draft.aiDraftConfirmed : undefined,
      });
      upsertBatchInContext(res.batch);
      setBackendStatusById((prev) => ({ ...prev, [res.batch.id]: res.backendBatch.status }));
      idempotencyKeysRef.current.delete(activeBePreview.preview_id);
      setBePreviewState(null);
      setReviewModalOpen(false);
      if (!isTerminalBackendBatchStatus(res.backendBatch.status)) startAutoPoll(res.batch.id);
    } catch (error: unknown) {
      const normalized = toBroadcastServiceError(error, "Gagal mengirim batch broadcast ke backend.");
      if (normalized.status === 409) {
        idempotencyKeysRef.current.delete(activeBePreview.preview_id);
        setBePreviewState(null);
        setSubmitError("Preview broadcast sudah kedaluwarsa atau penerima berubah. Silakan buat preview baru.");
      } else {
        setSubmitError(normalized.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmSend() {
    if (submitting || (draft.isAiDraft && !draft.aiDraftConfirmed)) return;
    if (effectiveBackendMode) {
      await confirmLiveBackendSend();
      return;
    }
    if (previewExpired) return;
    const requestId = activeRequestId ?? createClientRequestId("cuak-bcast");
    if (!activeRequestId) setPendingRequest({ key: requestDedupeKey, id: requestId });
    setSubmitting(true);
    setSubmitError(null);
    try {
      const batch = await sendBroadcast({
        internalTitle: draft.internalTitle.trim(),
        category: draft.category,
        messageBody: trimmedMessage,
        regionLabel: effectiveRegionLabel,
        recipientIds: targetAnalysis.validUniqueTargets.map((m) => m.userId),
        includeStaleGps,
        isAiDraft: draft.isAiDraft,
        aiDraftConfirmed: draft.isAiDraft ? draft.aiDraftConfirmed : undefined,
        clientRequestId: requestId,
      });
      upsertBatchInContext(batch);
      setPendingRequest(null);
      setReviewModalOpen(false);
    } catch (error: unknown) {
      setSubmitError(toBroadcastServiceError(error, "Gagal mengirim batch SMS.").message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAnalyzeSituation() {
    if (analyzingAi) return;
    setAnalyzingAi(true);
    setAnalysisUi((prev) => (prev?.scopeKey === aiScopeKey ? { ...prev, error: null } : null));
    try {
      const res = await analyzeEvacuation(buildAiScopePayload(filter));
      setAnalysisUi({ scopeKey: aiScopeKey, result: res.analysis, knowledgeSummary: res.knowledgeSummary, error: null });
    } catch (error: unknown) {
      setAnalysisUi({
        scopeKey: aiScopeKey, result: null, knowledgeSummary: null,
        error: toBroadcastServiceError(error, "Gagal menjalankan analisis situasi AI.").message,
      });
    } finally {
      setAnalyzingAi(false);
    }
  }

  async function handleGenerateAiTemplate() {
    if (generatingTemplate || !templateReadiness.ready) return;
    setGeneratingTemplate(true);
    setTemplateFeedback(null);
    setDraft((prev) => ({ ...prev, aiDraftConfirmed: false }));
    try {
      const { template } = await generateTemplate({ ...buildAiScopePayload(filter), category: draft.category });
      setLastAiTemplate(template);
      setDraft(applyAiTemplateToDraft(template));
    } catch (error: unknown) {
      const normalized = toBroadcastServiceError(error, "Gagal membuat draft template AI.");
      setTemplateFeedback({
        scopeKey: aiScopeKey, category: draft.category,
        missingFields: normalized.status === 422 && normalized.missingFields?.length ? normalized.missingFields : null,
        error: normalized.message,
      });
    } finally {
      setGeneratingTemplate(false);
    }
  }

  return {
    filter, activeRegionLabel, effectiveRegionLabel, backendMode: effectiveBackendMode,
    includeStaleGps, setIncludeStaleGps, draft, setDraft, targetAnalysis,
    bePreview: activeBePreview, modalBePreview: matchingBePreview, bePreviewExpired,
    previewLoading, previewError, requestBackendPreview,
    previewExpired, confirmLocalPreview: () => setConfirmedFingerprint(scopeFingerprint),
    reviewModalOpen, setReviewModalOpen, submitting, submitError, canOpenReview,
    trimmedLength: trimmedMessage.length, segments, latestBatch,
    latestBatchIsBackend: latestBatch ? isUuidString(latestBatch.id) : false,
    latestBatchStatus: latestBatch ? backendStatusById[latestBatch.id] : undefined,
    pollingLatest, pollLatestBatch: () => { if (latestBatch) void pollOnce(latestBatch.id); },
    analyzingAi, scopedAnalysis: analysisUi?.scopeKey === aiScopeKey ? analysisUi : null,
    handleAnalyzeSituation, generatingTemplate, lastAiTemplate, templateReadiness,
    scopedFeedback: templateFeedback?.scopeKey === aiScopeKey && templateFeedback.category === draft.category ? templateFeedback : null,
    handleGenerateAiTemplate,
    handleSwitchManualTemplate: (category: BroadcastCategory) => {
      setTemplateFeedback(null); setLastAiTemplate(null);
      setDraft(applyManualTemplateToDraft(category, OPERATIONAL_BROADCAST_TEMPLATES));
    },
    handleSelectCategory: (category: BroadcastCategory) => {
      setTemplateFeedback(null); setDraft((prev) => ({ ...prev, category, aiDraftConfirmed: false }));
    },
    handleOpenReview, handleConfirmSend,
  };
}
