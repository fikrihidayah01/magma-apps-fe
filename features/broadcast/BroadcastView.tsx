"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AmbientGlassBackdrop } from "@/components/ui/AmbientGlassBackdrop";
import { ArrowUpRightIcon } from "@/components/ui/Icons";
import { RegionScopeControls } from "@/components/ui/RegionScopeControls";
import {
  analyzeBroadcastTargets,
  applyAiTemplateToDraft,
  applyManualTemplateToDraft,
  buildAiScopePayload,
  computeSmsSegments,
  createClientRequestId,
  evaluateClientTemplateReadiness,
  type EditorDraftState,
} from "@/features/broadcast/broadcastEditorUtils";
import { AiEvacuationAnalysisPanel } from "@/features/broadcast/components/AiEvacuationAnalysisPanel";
import { BroadcastEditorSection } from "@/features/broadcast/components/AiTemplateGeneratorBar";
import { LatestBatchSummaryCard } from "@/features/broadcast/components/BroadcastBatchCard";
import {
  BroadcastConfirmModal,
  BroadcastTargetPreviewSection,
} from "@/features/broadcast/components/BroadcastConfirmModal";
import {
  analyzeEvacuation,
  generateTemplate,
  sendBroadcast,
  toBroadcastServiceError,
  type AiAnalyzeKnowledgeSummary,
} from "@/features/broadcast/services/broadcastAiService";
import { useConsole } from "@/features/console/ConsoleContext";
import { OPERATIONAL_BROADCAST_TEMPLATES } from "@/lib/data/operatorDataset";
import type {
  AiBroadcastTemplateResult,
  AiEvacuationAnalysisResult,
  BroadcastBatchRecord,
  BroadcastCategory,
} from "@/types/cuak";

export function BroadcastView() {
  const {
    operator,
    uniqueFilteredMembers,
    filter,
    activeRegionLabel,
    broadcastBatches,
    addBroadcastBatch,
    updateBroadcastBatch,
  } = useConsole();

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
    () =>
      targetAnalysis.validUniqueTargets
        .map((member) => member.userId)
        .sort()
        .join(","),
    [targetAnalysis.validUniqueTargets]
  );

  const scopeFingerprint = `${activeRegionLabel}|${filter.useRadiusFilter}|${filter.radiusKm}|${filter.radiusCenterLat}|${filter.radiusCenterLng}|${includeStaleGps}|${sortedTargetUserIds}`;
  const aiScopeKey = `${filter.kabupatenId}|${filter.kecamatanId}|${filter.useRadiusFilter}|${filter.radiusKm}|${filter.radiusCenterLat}|${filter.radiusCenterLng}`;
  const [confirmedFingerprint, setConfirmedFingerprint] = useState(scopeFingerprint);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingRequest, setPendingRequest] = useState<{
    key: string;
    id: string;
  } | null>(null);
  const [latestBatchId, setLatestBatchId] = useState<string | null>(
    broadcastBatches[0]?.id ?? null
  );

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

  const templateReadiness = useMemo(
    () =>
      evaluateClientTemplateReadiness({
        category: draft.category,
        uniqueUsersInScope: uniqueFilteredMembers.length,
        allowedKabupatenIds: operator.allowedKabupatenIds,
        kabupatenId: filter.kabupatenId,
        kecamatanId: filter.kecamatanId,
      }),
    [draft.category, uniqueFilteredMembers.length, operator.allowedKabupatenIds, filter.kabupatenId, filter.kecamatanId]
  );

  const latestBatch = useMemo(
    () => broadcastBatches.find((b) => b.id === latestBatchId) ?? broadcastBatches[0] ?? null,
    [broadcastBatches, latestBatchId]
  );

  const previewExpired = confirmedFingerprint !== scopeFingerprint;
  const trimmedMessage = draft.messageBody.trim();
  const segments = computeSmsSegments(trimmedMessage);
  const effectiveRegionLabel = filter.useRadiusFilter
    ? `${activeRegionLabel} (Radius ${filter.radiusKm} km)`
    : activeRegionLabel;
  const requestDedupeKey = `${scopeFingerprint}|${draft.category}|${draft.internalTitle.trim()}|${trimmedMessage}`;
  const activeRequestId =
    pendingRequest?.key === requestDedupeKey ? pendingRequest.id : null;
  const canOpenReview =
    !previewExpired &&
    targetAnalysis.validUniqueTargets.length > 0 &&
    draft.internalTitle.trim().length >= 3 &&
    trimmedMessage.length >= 10 &&
    !submitting;

  const scopedAnalysis = analysisUi?.scopeKey === aiScopeKey ? analysisUi : null;
  const scopedFeedback =
    templateFeedback?.scopeKey === aiScopeKey && templateFeedback.category === draft.category
      ? templateFeedback
      : null;

  function upsertBatchInContext(batch: BroadcastBatchRecord) {
    if (broadcastBatches.some((item) => item.id === batch.id)) {
      updateBroadcastBatch(batch);
    } else {
      addBroadcastBatch(batch);
    }
    setLatestBatchId(batch.id);
  }

  async function handleAnalyzeSituation() {
    if (analyzingAi) return;
    setAnalyzingAi(true);
    setAnalysisUi((prev) =>
      prev?.scopeKey === aiScopeKey ? { ...prev, error: null } : null
    );
    try {
      const response = await analyzeEvacuation(buildAiScopePayload(filter));
      setAnalysisUi({
        scopeKey: aiScopeKey,
        result: response.analysis,
        knowledgeSummary: response.knowledgeSummary,
        error: null,
      });
    } catch (error: unknown) {
      const normalized = toBroadcastServiceError(error, "Gagal menjalankan analisis situasi AI.");
      setAnalysisUi({
        scopeKey: aiScopeKey,
        result: null,
        knowledgeSummary: null,
        error: normalized.message,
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
      const { template } = await generateTemplate({
        ...buildAiScopePayload(filter),
        category: draft.category,
      });
      setLastAiTemplate(template);
      setDraft(applyAiTemplateToDraft(template));
    } catch (error: unknown) {
      const normalized = toBroadcastServiceError(error, "Gagal membuat draft template AI.");
      setTemplateFeedback({
        scopeKey: aiScopeKey,
        category: draft.category,
        missingFields:
          normalized.status === 422 && normalized.missingFields?.length
            ? normalized.missingFields
            : null,
        error: normalized.message,
      });
    } finally {
      setGeneratingTemplate(false);
    }
  }

  function handleSwitchManualTemplate(category: BroadcastCategory) {
    setTemplateFeedback(null);
    setLastAiTemplate(null);
    setDraft(applyManualTemplateToDraft(category, OPERATIONAL_BROADCAST_TEMPLATES));
  }

  function handleSelectCategory(category: BroadcastCategory) {
    setTemplateFeedback(null);
    setDraft((prev) => ({ ...prev, category, aiDraftConfirmed: false }));
  }

  async function handleConfirmSend() {
    if (submitting || previewExpired) return;
    if (draft.isAiDraft && !draft.aiDraftConfirmed) return;

    const requestId = activeRequestId ?? createClientRequestId("cuak-bcast");
    if (!activeRequestId) {
      setPendingRequest({ key: requestDedupeKey, id: requestId });
    }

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
      const normalized = toBroadcastServiceError(error, "Gagal mengirim batch SMS.");
      setSubmitError(normalized.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative space-y-6">
      <AmbientGlassBackdrop />

      <div className="relative z-20 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-navy">Broadcast SMS Berbasis Lokasi</h1>
          <p className="mt-1 text-sm text-muted">
            Cakupan aktif: <span className="font-semibold text-ink">{activeRegionLabel}</span>
            {filter.useRadiusFilter ? ` (Radius seleksi ${filter.radiusKm} km)` : ""}. Nomor yang sama otomatis dide-duplikasi menjadi 1 SMS per batch.
          </p>
        </div>
        <Link
          href="/broadcast/history"
          className="cuak-liquid-btn inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-navy hover:text-primary-strong"
        >
          <span>Lihat Riwayat Broadcast</span>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0" />
        </Link>
      </div>

      <section
        aria-label="Filter cakupan wilayah target broadcast"
        className="cuak-liquid-glass relative z-20 p-4 sm:p-5"
      >
        <RegionScopeControls
          idPrefix="broadcast"
          variant="glass"
          layout="row"
          showLabels
          showRadiusBadge
        />
      </section>

      {previewExpired ? (
        <section
          role="alert"
          className="cuak-liquid-glass cuak-glass-tone-warn flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <h2 className="text-sm font-bold text-status-warn">
              Preview target kedaluwarsa karena cakupan filter berubah
            </h2>
            <p className="mt-0.5 text-xs text-ink">
              Perbarui preview target sebelum tombol kirim diaktifkan kembali agar jumlah penerima sesuai filter terbaru.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmedFingerprint(scopeFingerprint)}
            className="cuak-liquid-btn min-h-11 shrink-0 px-4 py-2 text-xs font-semibold text-status-warn hover:text-navy"
          >
            Perbarui Preview Target
          </button>
        </section>
      ) : null}

      <AiEvacuationAnalysisPanel
        regionLabel={activeRegionLabel}
        useRadiusFilter={filter.useRadiusFilter}
        radiusKm={filter.radiusKm}
        analyzing={analyzingAi}
        analysis={scopedAnalysis?.result ?? null}
        knowledgeSummary={scopedAnalysis?.knowledgeSummary ?? null}
        error={scopedAnalysis?.error ?? null}
        onAnalyze={handleAnalyzeSituation}
        onApplyRecommendedCategory={handleSelectCategory}
      />

      <div className="grid gap-6 lg:grid-cols-5">
        <BroadcastTargetPreviewSection
          targetAnalysis={targetAnalysis}
          includeStaleGps={includeStaleGps}
          onToggleIncludeStaleGps={setIncludeStaleGps}
        />

        <BroadcastEditorSection
          draft={draft}
          readiness={templateReadiness}
          generating={generatingTemplate}
          lastTemplate={lastAiTemplate}
          serverMissingFields={scopedFeedback?.missingFields ?? null}
          templateError={scopedFeedback?.error ?? null}
          trimmedLength={trimmedMessage.length}
          segments={segments}
          submitError={submitError}
          canOpenReview={canOpenReview}
          onSelectCategory={handleSelectCategory}
          onGenerateAi={handleGenerateAiTemplate}
          onSwitchToManualTemplate={handleSwitchManualTemplate}
          onChangeTitle={(value) =>
            setDraft((prev) => ({ ...prev, internalTitle: value, aiDraftConfirmed: false }))
          }
          onChangeBody={(value) =>
            setDraft((prev) => ({ ...prev, messageBody: value, aiDraftConfirmed: false }))
          }
          onOpenReview={() => {
            setSubmitError(null);
            if (!activeRequestId) {
              setPendingRequest({
                key: requestDedupeKey,
                id: createClientRequestId("cuak-bcast"),
              });
            }
            setReviewModalOpen(true);
          }}
        />
      </div>

      {latestBatch ? <LatestBatchSummaryCard batch={latestBatch} /> : null}

      <BroadcastConfirmModal
        open={reviewModalOpen}
        activeRegionLabel={effectiveRegionLabel}
        targetCount={targetAnalysis.validUniqueTargets.length}
        segments={segments}
        messageBody={draft.messageBody}
        isAiDraft={draft.isAiDraft}
        aiDraftConfirmed={draft.aiDraftConfirmed}
        submitting={submitting}
        submitError={submitError}
        onChangeAiDraftConfirmed={(checked) =>
          setDraft((prev) => ({ ...prev, aiDraftConfirmed: checked }))
        }
        onClose={() => {
          if (!submitting) setReviewModalOpen(false);
        }}
        onConfirmSend={handleConfirmSend}
      />
    </div>
  );
}
