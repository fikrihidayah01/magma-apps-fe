"use client";

import Link from "next/link";
import { AmbientGlassBackdrop } from "@/components/ui/AmbientGlassBackdrop";
import { ArrowUpRightIcon } from "@/components/ui/Icons";
import { RegionScopeControls } from "@/components/ui/RegionScopeControls";
import { AiTemplateWorkspacePanel } from "@/features/analysis/components/AiTemplateWorkspacePanel";
import { AnalysisContextSummary } from "@/features/analysis/components/AnalysisContextSummary";
import { useAnalysisController } from "@/features/analysis/useAnalysisController";
import { AiEvacuationAnalysisPanel } from "@/features/broadcast/components/AiEvacuationAnalysisPanel";

export function AnalysisView() {
  const c = useAnalysisController();

  return (
    <div className="relative space-y-6">
      <AmbientGlassBackdrop />

      <div className="relative z-20 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-navy">
            Analisis Situasi &amp; Draft Pesan AI
          </h1>
          <p className="mt-1 text-sm text-muted">
            Cakupan aktif:{" "}
            <span className="font-semibold text-ink">{c.activeRegionLabel}</span>
            {c.filter.useRadiusFilter
              ? ` (Radius ${c.filter.radiusKm} km)`
              : ""}
            . Seluruh keputusan evakuasi dan pengiriman SMS tetap disahkan operator.
          </p>
        </div>

        <Link
          href="/broadcast"
          className="cuak-liquid-btn inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-navy hover:text-primary-strong"
        >
          <span>Buka Broadcast Manual</span>
          <ArrowUpRightIcon className="h-4 w-4 shrink-0" />
        </Link>
      </div>

      <section
        aria-label="Filter cakupan wilayah analisis AI"
        className="cuak-liquid-glass relative z-20 p-4 sm:p-5"
      >
        <RegionScopeControls
          idPrefix="analysis"
          variant="glass"
          layout="row"
          showLabels
          showRadiusBadge
        />
      </section>

      <AnalysisContextSummary
        regionLabel={c.activeRegionLabel}
        dashboardSummary={c.dashboardSummary}
        hazardsCount={c.scopedHazardsCount}
        isLoading={c.isLoading}
        isStale={c.isStale}
        error={c.error}
        lastUpdatedAt={c.lastUpdatedAt}
        onRetry={c.refreshData}
      />

      <AiEvacuationAnalysisPanel
        regionLabel={c.activeRegionLabel}
        useRadiusFilter={c.filter.useRadiusFilter}
        radiusKm={c.filter.radiusKm}
        analyzing={c.analyzingAi}
        analysis={c.scopedAnalysis?.result ?? null}
        knowledgeSummary={c.scopedAnalysis?.knowledgeSummary ?? null}
        error={c.scopedAnalysis?.error ?? null}
        onAnalyze={() => {
          void c.handleAnalyzeSituation();
        }}
        onApplyRecommendedCategory={c.handleApplyRecommendedCategory}
      />

      <AiTemplateWorkspacePanel
        selectedCategory={c.selectedCategory}
        onSelectCategory={c.handleSelectCategory}
        readiness={c.templateReadiness}
        generating={c.generatingTemplate}
        onGenerate={() => {
          void c.handleGenerateTemplate();
        }}
        draft={c.scopedDraft}
        trimmedLength={c.trimmedLength}
        segments={c.segments}
        onChangeTitle={c.updateDraftTitle}
        onChangeBody={c.updateDraftBody}
        serverMissingFields={c.scopedFeedback?.missingFields ?? null}
        error={c.scopedFeedback?.error ?? null}
        copyStatus={c.copyStatus}
        onCopyDraft={c.handleCopyDraft}
        onHandoffToBroadcast={c.handleHandoffToBroadcast}
      />
    </div>
  );
}
