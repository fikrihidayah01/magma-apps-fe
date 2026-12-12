"use client";

import {
  CheckMarkIcon,
  RadarMapIcon,
  RefreshSpinIcon,
  ShieldCheckIcon,
  SosBeaconIcon,
  UnconfirmedQuestionIcon,
} from "@/components/ui/Icons";
import { BROADCAST_CATEGORY_LABELS } from "@/features/broadcast/broadcastEditorUtils";
import type { AiAnalyzeKnowledgeSummary } from "@/features/broadcast/services/broadcastAiService";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type {
  AiEvacuationAnalysisResult,
  BroadcastCategory,
} from "@/types/cuak";

interface AiEvacuationAnalysisPanelProps {
  regionLabel: string;
  useRadiusFilter: boolean;
  radiusKm: number;
  analyzing: boolean;
  analysis: AiEvacuationAnalysisResult | null;
  knowledgeSummary: AiAnalyzeKnowledgeSummary | null;
  error: string | null;
  onAnalyze: () => void;
  onApplyRecommendedCategory: (category: BroadcastCategory) => void;
}

export function AiEvacuationAnalysisPanel({
  regionLabel,
  useRadiusFilter,
  radiusKm,
  analyzing,
  analysis,
  knowledgeSummary,
  error,
  onAnalyze,
  onApplyRecommendedCategory,
}: AiEvacuationAnalysisPanelProps) {
  return (
    <section
      aria-labelledby="ai-analysis-heading"
      className="cuak-liquid-glass space-y-4 p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="ai-analysis-heading"
              className="flex items-center gap-2 text-base font-bold text-navy"
            >
              <RadarMapIcon className="h-4 w-4 shrink-0 text-primary-strong" />
              <span>Analisis Situasi &amp; Kandidat Evakuasi (AI)</span>
            </h2>
            <span className="rounded-full border border-white/75 bg-white/55 px-2.5 py-0.5 text-xs font-semibold text-navy backdrop-blur-xs">
              Cakupan: {regionLabel}
              {useRadiusFilter ? ` (Radius ${radiusKm} km)` : ""}
            </span>
            {knowledgeSummary ? (
              <span className="rounded-full border border-primary-strong/25 bg-primary-soft/85 px-2.5 py-0.5 text-xs font-semibold text-primary-strong">
                {knowledgeSummary.dataSourceMode === "simulation"
                  ? "Sumber: Data Wilayah Teragregasi (Bebas PII)"
                  : "Sumber: Backend Live (Bebas PII)"}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-muted">
            Meringkas bahaya MAGMA, agregat SOS/check-in, kesegaran GPS, dan status verifikasi posko tanpa mengirim nama, nomor telepon, atau koordinat pribadi warga.
          </p>
        </div>

        <button
          type="button"
          disabled={analyzing}
          onClick={onAnalyze}
          className="cuak-liquid-btn-primary inline-flex min-h-11 shrink-0 items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          <RefreshSpinIcon
            className={`h-4 w-4 ${analyzing ? "animate-spin" : ""}`}
          />
          <span>
            {analyzing
              ? "Menganalisis Konteks..."
              : analysis
                ? "Perbarui Analisis Situasi AI"
                : "Analisis Situasi AI"}
          </span>
        </button>
      </div>

      {analyzing ? (
        <div
          aria-busy="true"
          aria-live="polite"
          className="cuak-glass-inset space-y-3 rounded-xl p-4"
        >
          <p className="text-xs font-semibold text-navy">
            Menyusun ringkasan situasi dari data wilayah teragregasi...
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="h-20 animate-pulse rounded-xl bg-white/60" />
            <div className="h-20 animate-pulse rounded-xl bg-white/60" />
          </div>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="cuak-liquid-glass-sub cuak-glass-tone-critical flex items-start gap-2.5 p-3.5 text-xs text-status-sos"
        >
          <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-bold">Analisis AI gagal dimuat</p>
            <p className="text-ink">{error}</p>
            <p className="font-medium text-navy">
              Alur preview target dan broadcast manual tetap dapat digunakan sepenuhnya tanpa AI.
            </p>
          </div>
        </div>
      ) : null}

      {!analyzing && !analysis && !error ? (
        <div className="cuak-glass-inset rounded-xl p-4 text-xs text-ink">
          <p className="font-semibold text-navy">
            Belum ada analisis untuk sesi wilayah ini.
          </p>
          <p className="mt-1 text-muted">
            Tekan tombol &quot;Analisis Situasi AI&quot; untuk meninjau ringkasan situasi wilayah, prioritas tindak lanjut, dan status verifikasi kandidat posko. Keputusan pengiriman SMS tetap berada di tangan operator.
          </p>
        </div>
      ) : null}

      {!analyzing && analysis ? (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="cuak-liquid-glass-sub p-4">
              <h3 className="text-xs font-bold text-navy">Ringkasan Situasi</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink">
                {analysis.situationSummary}
              </p>
            </div>

            <div className="cuak-liquid-glass-sub cuak-glass-tone-high p-4">
              <h3 className="text-xs font-bold text-primary-strong">
                Ringkasan Prioritas
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-navy">
                {analysis.prioritySummary}
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="cuak-liquid-glass-sub p-4">
              <h3 className="text-xs font-bold text-navy">
                Usulan Tindakan Operator
              </h3>
              <ul className="mt-2 space-y-2 text-xs text-ink">
                {analysis.proposedOperatorActions.map((action, index) => (
                  <li key={`${index}-${action}`} className="flex items-start gap-2">
                    <CheckMarkIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-strong" />
                    <span>{action}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="cuak-liquid-glass-sub flex flex-col justify-between gap-3 p-4">
              <div>
                <h3 className="text-xs font-bold text-navy">
                  Rekomendasi Kategori Broadcast
                </h3>
                <p className="mt-1.5 inline-flex items-center rounded-full border border-primary-strong/30 bg-primary-soft/85 px-3 py-1 text-xs font-bold text-primary-strong">
                  {BROADCAST_CATEGORY_LABELS[analysis.recommendedCategory]}
                </p>
                <p className="mt-2 text-xs text-ink">
                  {analysis.recommendedCategoryReason}
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() =>
                    onApplyRecommendedCategory(analysis.recommendedCategory)
                  }
                  className="cuak-liquid-btn min-h-11 px-4 py-2 text-xs font-semibold text-navy hover:text-primary-strong"
                >
                  Terapkan Kategori ke Editor
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold text-navy">
              Kandidat Posko &amp; Titik Evakuasi ({analysis.evacuationCandidates.length})
            </h3>
            {analysis.evacuationCandidates.length === 0 ? (
              <p className="cuak-glass-inset rounded-xl p-3 text-xs text-muted">
                Tidak ada data posko pada cakupan wilayah terpilih. Verifikasi lokasi posko bersama BPBD setempat sebelum menyusun instruksi evakuasi.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {analysis.evacuationCandidates.map((candidate) => {
                  const isVerified = candidate.verificationStatus === "verified";
                  return (
                    <article
                      key={`${candidate.poskoName}-${candidate.kecamatanName}`}
                      className={`cuak-liquid-glass-sub p-3.5 ${
                        isVerified ? "cuak-glass-tone-safe" : "cuak-glass-tone-warn"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-bold text-navy">
                            {candidate.poskoName}
                          </h4>
                          <p className="text-[11px] text-muted">
                            {candidate.kecamatanName}
                          </p>
                        </div>
                        {isVerified ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-status-safe/30 bg-status-safe-soft px-2.5 py-0.5 text-[11px] font-semibold text-status-safe">
                            <ShieldCheckIcon className="h-3 w-3 shrink-0" />
                            <span>Terverifikasi</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-status-warn/30 bg-status-warn-soft px-2.5 py-0.5 text-[11px] font-semibold text-status-warn">
                            <UnconfirmedQuestionIcon className="h-3 w-3 shrink-0" />
                            <span>Perlu Verifikasi</span>
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-xs text-ink">{candidate.rationale}</p>
                      {candidate.missingChecks.length > 0 ? (
                        <div className="cuak-glass-inset mt-2 rounded-lg p-2.5">
                          <p className="text-[11px] font-semibold text-status-warn">
                            Pemeriksaan yang masih diperlukan:
                          </p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-ink">
                            {candidate.missingChecks.map((check) => (
                              <li key={check}>{check}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="cuak-glass-inset grid gap-3 rounded-xl p-3.5 text-xs md:grid-cols-2">
            <div>
              <h3 className="font-bold text-navy">Sumber Informasi</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink">
                {analysis.informationSources.map((src) => (
                  <li key={src}>{src}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-bold text-status-warn">Keterbatasan Data</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink">
                {analysis.dataLimitations.map((lim) => (
                  <li key={lim}>{lim}</li>
                ))}
              </ul>
            </div>
          </div>

          <p className="font-mono text-[11px] text-muted">
            Model: {analysis.modelId} | Dihasilkan: {formatTimeWib(analysis.generatedAt)}
          </p>
        </div>
      ) : null}
    </section>
  );
}
