"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { consumeAnalysisDraftHandoff } from "@/features/analysis/analysisHandoffUtils";
import {
  buildBackendMonitoringFilter,
  buildPreviewRequestKey,
  isPreviewExpiredTimestamp,
  isTerminalBackendBatchStatus,
  isUuidString,
  stripSimulationPrefix,
} from "@/features/broadcast/broadcastBackendUtils";
import {
  applyManualTemplateToDraft,
  computeSmsSegments,
  createClientRequestId,
  resolveCategoryDraftChange,
  type BroadcastEditorModeTab,
  type EditorDraftState,
} from "@/features/broadcast/broadcastEditorUtils";
import {
  saveStoredBatchRef,
  toStoredBatchRef,
} from "@/features/broadcast/broadcastHistoryUtils";
import { OPERATIONAL_BROADCAST_TEMPLATES } from "@/features/broadcast/broadcastTemplates";
import {
  confirmBackendBroadcast,
  createBroadcastPreview,
  listBroadcastBatchesWithMeta,
  pollBatchStatus,
  toBroadcastServiceError,
} from "@/features/broadcast/services/broadcastAiService";
import { useBroadcastAiState } from "@/features/broadcast/useBroadcastAiState";
import { useConsole } from "@/features/console/ConsoleContext";
import type {
  BackendBroadcastBatch,
  BackendBroadcastPreview,
} from "@/lib/api/broadcastBackendSchemas";
import type { BroadcastBatchRecord, BroadcastCategory } from "@/types/cuak";

const MAX_AUTO_POLL_ATTEMPTS = 12;
const AUTO_POLL_INTERVAL_MS = 2500;

export function useBroadcastController() {
  const {
    operator, allowedRegions, dashboardSummary, scopedHazards,
    uniqueFilteredMembers, filter, activeRegionLabel,
    broadcastBatches, addBroadcastBatch, updateBroadcastBatch,
  } = useConsole();

  const [modeTab, setModeTab] = useState<BroadcastEditorModeTab>("manual");
  const [includeStaleGps, setIncludeStaleGps] = useState(false);
  const [draft, setDraft] = useState<EditorDraftState>(() =>
    applyManualTemplateToDraft("hazard_info", OPERATIONAL_BROADCAST_TEMPLATES)
  );

  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [latestBatchId, setLatestBatchId] = useState<string | null>(
    broadcastBatches[0]?.id ?? null
  );

  const [bePreviewState, setBePreviewState] = useState<{
    key: string;
    preview: BackendBroadcastPreview;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [backendStatusById, setBackendStatusById] = useState<
    Record<string, BackendBroadcastBatch["status"]>
  >({});
  const [pollingLatest, setPollingLatest] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const idempotencyKeysRef = useRef<Map<string, string>>(new Map());
  const pollTimerRef = useRef<number | null>(null);

  const liveUsersInScope = dashboardSummary?.kpi.users ?? uniqueFilteredMembers.length;

  const aiState = useBroadcastAiState({
    filter, allowedKabupatenIds: operator.allowedKabupatenIds,
    liveUsersInScope, scopedHazards, selectedCategory: draft.category, setDraft,
  });
  const { setLastAiTemplate, setTemplateFeedback } = aiState;

  useEffect(() => {
    let active = true;
    const handoffTimer = window.setTimeout(() => {
      if (!active) return;
      const handoff = consumeAnalysisDraftHandoff(operator.id);
      if (!handoff) return;
      setModeTab("ai");
      setTemplateFeedback(null);
      setLastAiTemplate(handoff.lastAiTemplate ?? null);
      setDraft({
        category: handoff.category,
        internalTitle: handoff.internalTitle,
        messageBody: handoff.messageBody,
        isAiDraft: handoff.isAiDraft,
        aiDraftConfirmed: false,
      });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(handoffTimer);
    };
  }, [operator.id, setLastAiTemplate, setTemplateFeedback]);

  useEffect(() => {
    let active = true;
    void listBroadcastBatchesWithMeta()
      .then((meta) => {
        if (!active) return;
        for (const batch of [...meta.batches].reverse()) {
          addBroadcastBatch(batch);
          saveStoredBatchRef(operator.id, toStoredBatchRef(batch));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
    };
  }, [addBroadcastBatch, operator.id]);

  const visibleBatches = useMemo(
    () => broadcastBatches.filter((b) => isUuidString(b.id)),
    [broadcastBatches]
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
  const bePreviewExpired = matchingBePreview
    ? isPreviewExpiredTimestamp(matchingBePreview.expires_at, expiryNowMs)
    : false;
  const activeBePreview = matchingBePreview && !bePreviewExpired ? matchingBePreview : null;

  useEffect(() => {
    if (!reviewModalOpen || !matchingBePreview || bePreviewExpired) return;
    const remainingMs = Math.max(0, Date.parse(matchingBePreview.expires_at) - Date.now());
    const timer = window.setTimeout(() => setExpiryNowMs(Date.now()), remainingMs + 50);
    return () => window.clearTimeout(timer);
  }, [reviewModalOpen, matchingBePreview, bePreviewExpired]);

  const segments = computeSmsSegments(trimmedMessage);
  const effectiveRegionLabel = filter.useRadiusFilter
    ? `${activeRegionLabel} (Radius ${filter.radiusKm} km)`
    : activeRegionLabel;
  const canOpenReview =
    draft.internalTitle.trim().length >= 3 &&
    strippedMessage.length >= 1 &&
    !submitting &&
    !previewLoading;

  const upsertBatchInContext = useCallback(
    (batch: BroadcastBatchRecord) => {
      if (broadcastBatches.some((item) => item.id === batch.id)) {
        updateBroadcastBatch(batch);
      } else {
        addBroadcastBatch(batch);
      }
      saveStoredBatchRef(operator.id, toStoredBatchRef(batch));
      setLatestBatchId(batch.id);
    },
    [addBroadcastBatch, broadcastBatches, operator.id, updateBroadcastBatch]
  );

  const pollOnce = useCallback(
    async (batchId: string): Promise<BackendBroadcastBatch["status"] | null> => {
      setPollingLatest(true);
      setPollError(null);
      try {
        const res = await pollBatchStatus(batchId);
        upsertBatchInContext(res.batch);
        if (res.pollError) setPollError(res.pollError);
        if (!res.backendBatch) return null;
        const nextStatus = res.backendBatch.status;
        setBackendStatusById((prev) => ({ ...prev, [batchId]: nextStatus }));
        return nextStatus;
      } catch (error: unknown) {
        setPollError(
          toBroadcastServiceError(
            error,
            "Gagal memeriksa status batch broadcast dari server."
          ).message
        );
        throw error;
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
        if (pollTimerRef.current !== null) {
          window.clearTimeout(pollTimerRef.current);
        }
        pollTimerRef.current = window.setTimeout(async () => {
          try {
            const status = await pollOnce(batchId);
            if (status && !isTerminalBackendBatchStatus(status)) {
              scheduleNext(attempt + 1);
            }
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
      setExpiryNowMs(Date.now());
      setBePreviewState({ key: previewRequestKey, preview: response.preview });
      return response.preview;
    } catch (error: unknown) {
      setPreviewError(
        toBroadcastServiceError(error, "Gagal membuat preview target dari backend.").message
      );
      return null;
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleOpenReview() {
    setSubmitError(null);
    const preview = activeBePreview ?? (await requestBackendPreview());
    if (!preview) return;
    if (preview.unique_numbers === 0) {
      setPreviewError(
        "Tidak ada penerima eligible pada backend untuk filter wilayah dan pesan saat ini."
      );
      return;
    }
    setReviewModalOpen(true);
  }

  async function handleConfirmSend() {
    if (submitting || (draft.isAiDraft && !draft.aiDraftConfirmed)) return;
    if (!activeBePreview) {
      setSubmitError(
        "Preview broadcast sudah kedaluwarsa atau berubah. Tutup dialog dan buat preview baru."
      );
      return;
    }
    let idempotencyKey = idempotencyKeysRef.current.get(activeBePreview.preview_id);
    if (!idempotencyKey) {
      idempotencyKey = createClientRequestId("cuak-idem");
      idempotencyKeysRef.current.set(activeBePreview.preview_id, idempotencyKey);
    }
    setSubmitting(true);
    setSubmitError(null);
    setPollError(null);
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

  function handleChangeModeTab(nextTab: BroadcastEditorModeTab) {
    setModeTab(nextTab);
    if (nextTab === "manual" && draft.isAiDraft) {
      aiState.setTemplateFeedback(null);
      aiState.setLastAiTemplate(null);
      setDraft(
        applyManualTemplateToDraft(
          draft.category,
          OPERATIONAL_BROADCAST_TEMPLATES
        )
      );
    }
  }

  function handleSelectCategory(category: BroadcastCategory) {
    aiState.setTemplateFeedback(null);
    if (modeTab === "manual") {
      aiState.setLastAiTemplate(null);
    }
    setDraft((prev) =>
      resolveCategoryDraftChange(
        prev,
        category,
        modeTab,
        OPERATIONAL_BROADCAST_TEMPLATES
      )
    );
  }

  return {
    filter,
    activeRegionLabel,
    effectiveRegionLabel,
    modeTab,
    handleChangeModeTab,
    includeStaleGps,
    setIncludeStaleGps,
    draft,
    setDraft,
    bePreview: activeBePreview,
    modalBePreview: matchingBePreview,
    bePreviewExpired,
    previewLoading,
    previewError,
    requestBackendPreview,
    reviewModalOpen,
    setReviewModalOpen,
    submitting,
    submitError,
    canOpenReview,
    trimmedLength: trimmedMessage.length,
    segments,
    latestBatch,
    latestBatchIsBackend: latestBatch ? isUuidString(latestBatch.id) : false,
    latestBatchStatus: latestBatch ? backendStatusById[latestBatch.id] : undefined,
    pollingLatest,
    pollError,
    pollLatestBatch: () => {
      if (latestBatch) void pollOnce(latestBatch.id).catch(() => undefined);
    },
    analyzingAi: aiState.analyzingAi,
    scopedAnalysis: aiState.scopedAnalysis,
    handleAnalyzeSituation: aiState.handleAnalyzeSituation,
    generatingTemplate: aiState.generatingTemplate,
    lastAiTemplate: aiState.lastAiTemplate,
    templateReadiness: aiState.templateReadiness,
    scopedFeedback: aiState.scopedFeedback,
    handleGenerateAiTemplate: aiState.handleGenerateAiTemplate,
    handleSelectCategory,
    handleOpenReview,
    handleConfirmSend,
  };
}
