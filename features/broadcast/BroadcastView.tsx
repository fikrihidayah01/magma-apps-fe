"use client";

import Link from "next/link";
import { AmbientGlassBackdrop } from "@/components/ui/AmbientGlassBackdrop";
import { ArrowUpRightIcon } from "@/components/ui/Icons";
import { RegionScopeControls } from "@/components/ui/RegionScopeControls";
import { AiEvacuationAnalysisPanel } from "@/features/broadcast/components/AiEvacuationAnalysisPanel";
import { BroadcastEditorSection } from "@/features/broadcast/components/AiTemplateGeneratorBar";
import { BroadcastConfirmModal } from "@/features/broadcast/components/BroadcastConfirmModal";
import { BroadcastTargetPreviewSection } from "@/features/broadcast/components/BroadcastTargetPreviewSection";
import { LatestBatchSummaryCard } from "@/features/broadcast/components/LatestBatchSummaryCard";
import { useBroadcastController } from "@/features/broadcast/useBroadcastController";

export function BroadcastView() {
  const c = useBroadcastController();

  return (
    <div className="relative space-y-6">
      <AmbientGlassBackdrop />

      <div className="relative z-20 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-navy">
            Broadcast SMS Berbasis Lokasi
          </h1>
          <p className="mt-1 text-sm text-muted">
            Cakupan aktif:{" "}
            <span className="font-semibold text-ink">{c.activeRegionLabel}</span>
            {c.filter.useRadiusFilter
              ? ` (Radius seleksi ${c.filter.radiusKm} km)`
              : ""}
            . Nomor yang sama otomatis dide-duplikasi menjadi 1 SMS per batch.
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

      {c.previewExpired ? (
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
            onClick={c.confirmLocalPreview}
            className="cuak-liquid-btn min-h-11 shrink-0 px-4 py-2 text-xs font-semibold text-status-warn hover:text-navy"
          >
            Perbarui Preview Target
          </button>
        </section>
      ) : null}

      <AiEvacuationAnalysisPanel
        regionLabel={c.activeRegionLabel}
        useRadiusFilter={c.filter.useRadiusFilter}
        radiusKm={c.filter.radiusKm}
        analyzing={c.analyzingAi}
        analysis={c.scopedAnalysis?.result ?? null}
        knowledgeSummary={c.scopedAnalysis?.knowledgeSummary ?? null}
        error={c.scopedAnalysis?.error ?? null}
        onAnalyze={c.handleAnalyzeSituation}
        onApplyRecommendedCategory={c.handleSelectCategory}
      />

      <div className="grid gap-6 lg:grid-cols-5">
        <BroadcastTargetPreviewSection
          targetAnalysis={c.targetAnalysis}
          includeStaleGps={c.includeStaleGps}
          onToggleIncludeStaleGps={c.setIncludeStaleGps}
          backendMode={c.backendMode}
          bePreview={c.bePreview}
          previewLoading={c.previewLoading}
          previewError={c.previewError}
          onRequestBackendPreview={() => {
            void c.requestBackendPreview();
          }}
        />

        <BroadcastEditorSection
          draft={c.draft}
          readiness={c.templateReadiness}
          generating={c.generatingTemplate}
          lastTemplate={c.lastAiTemplate}
          serverMissingFields={c.scopedFeedback?.missingFields ?? null}
          templateError={c.scopedFeedback?.error ?? null}
          trimmedLength={c.trimmedLength}
          segments={c.segments}
          submitError={c.submitError}
          canOpenReview={c.canOpenReview}
          onSelectCategory={c.handleSelectCategory}
          onGenerateAi={c.handleGenerateAiTemplate}
          onSwitchToManualTemplate={c.handleSwitchManualTemplate}
          onChangeTitle={(value) =>
            c.setDraft((prev) => ({
              ...prev,
              internalTitle: value,
              aiDraftConfirmed: false,
            }))
          }
          onChangeBody={(value) =>
            c.setDraft((prev) => ({
              ...prev,
              messageBody: value,
              aiDraftConfirmed: false,
            }))
          }
          onOpenReview={() => {
            void c.handleOpenReview();
          }}
        />
      </div>

      {c.latestBatch ? (
        <LatestBatchSummaryCard
          batch={c.latestBatch}
          isBackendBatch={c.latestBatchIsBackend}
          backendStatus={c.latestBatchStatus}
          pollingStatus={c.pollingLatest}
          onPollStatus={c.pollLatestBatch}
        />
      ) : null}

      <BroadcastConfirmModal
        open={c.reviewModalOpen}
        activeRegionLabel={c.effectiveRegionLabel}
        targetCount={c.targetAnalysis.validUniqueTargets.length}
        segments={c.segments}
        messageBody={c.draft.messageBody}
        isAiDraft={c.draft.isAiDraft}
        aiDraftConfirmed={c.draft.aiDraftConfirmed}
        submitting={c.submitting}
        submitError={c.submitError}
        backendMode={c.backendMode}
        bePreview={c.modalBePreview}
        bePreviewExpired={c.bePreviewExpired}
        onChangeAiDraftConfirmed={(checked) =>
          c.setDraft((prev) => ({ ...prev, aiDraftConfirmed: checked }))
        }
        onClose={() => {
          if (!c.submitting) c.setReviewModalOpen(false);
        }}
        onConfirmSend={() => {
          void c.handleConfirmSend();
        }}
      />
    </div>
  );
}
