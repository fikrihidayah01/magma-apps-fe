"use client";

import {
  SosBeaconIcon,
  UnconfirmedQuestionIcon,
  VolcanoHazardIcon,
} from "@/components/ui/Icons";
import { ErrorPanel, LoadingPanel } from "@/components/ui/StateViews";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type { OperatorDashboardSnapshot } from "@/types/cuak";

interface AnalysisContextSummaryProps {
  regionLabel: string;
  dashboardSummary: OperatorDashboardSnapshot | null;
  hazardsCount: number;
  isLoading: boolean;
  isStale: boolean;
  error: string | null;
  lastUpdatedAt: string | null;
  onRetry: () => void;
}

export function AnalysisContextSummary({
  regionLabel,
  dashboardSummary,
  hazardsCount,
  isLoading,
  isStale,
  error,
  lastUpdatedAt,
  onRetry,
}: AnalysisContextSummaryProps) {
  if (isLoading && !dashboardSummary) {
    return <LoadingPanel label="Memuat telemetri wilayah untuk analisis AI..." />;
  }

  if (error && !dashboardSummary) {
    return (
      <ErrorPanel
        title="Gagal memuat ringkasan wilayah"
        message={error}
        onRetry={onRetry}
      />
    );
  }

  const kpi = dashboardSummary?.kpi;
  const availableSources =
    dashboardSummary?.hazardSources.filter((s) => s.status !== "unavailable")
      .length ?? 0;

  return (
    <section
      aria-labelledby="analysis-context-heading"
      className="cuak-liquid-glass space-y-4 p-5"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="analysis-context-heading"
            className="text-base font-bold text-navy"
          >
            Ringkasan Konteks Wilayah Aktif
          </h2>
          <p className="text-xs text-muted">
            Cakupan: <span className="font-semibold text-ink">{regionLabel}</span>
            {lastUpdatedAt ? (
              <span className="ml-2 font-mono text-[11px]">
                | Pembaruan: {formatTimeWib(lastUpdatedAt)}
              </span>
            ) : null}
          </p>
        </div>
        <span className="inline-flex items-center self-start rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-navy">
          Ringkasan Non-PII Siap Kirim ke AI
        </span>
      </div>

      {isStale && error ? (
        <div
          role="alert"
          className="cuak-liquid-glass-sub cuak-glass-tone-warn flex flex-col gap-2 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="font-medium text-ink">
            Pembaruan data terbaru gagal ({error}). Menampilkan data terakhir yang tersimpan.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="cuak-liquid-btn min-h-11 shrink-0 px-3.5 py-2 text-xs font-semibold text-navy hover:text-primary-strong"
          >
            Coba Muat Ulang
          </button>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="cuak-liquid-glass-sub p-3.5">
          <p className="text-xs font-semibold text-muted">Pengguna Unik</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-navy">
            {kpi ? kpi.users : "-"}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {kpi ? `${kpi.families} Family Circle terpantau` : "Menunggu data"}
          </p>
        </div>

        <div
          className={`cuak-liquid-glass-sub p-3.5 ${
            kpi && kpi.sos > 0 ? "cuak-glass-tone-critical" : ""
          }`}
        >
          <p className="flex items-center gap-1.5 text-xs font-semibold text-status-sos">
            <SosBeaconIcon className="h-3.5 w-3.5 shrink-0" />
            <span>SOS Aktif</span>
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-status-sos">
            {kpi ? kpi.sos : "-"}
          </p>
          <p className="mt-1 text-[11px] text-ink">
            {kpi
              ? `${kpi.safe} pengguna tercatat aman`
              : "Status keselamatan belum tersedia"}
          </p>
        </div>

        <div className="cuak-liquid-glass-sub p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-status-warn">
            <UnconfirmedQuestionIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Belum Konfirmasi</span>
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-status-warn">
            {kpi ? kpi.unconfirmed : "-"}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {kpi ? `${kpi.gpsStale} pengguna GPS basi (>30 mnt)` : "Menunggu data"}
          </p>
        </div>

        <div className="cuak-liquid-glass-sub p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-navy">
            <VolcanoHazardIcon className="h-3.5 w-3.5 shrink-0 text-primary-strong" />
            <span>Layer Bahaya Aktif</span>
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-navy">
            {hazardsCount}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {availableSources > 0
              ? `${availableSources} feed bahaya terhubung`
              : "Feed bahaya belum melaporkan item aktif"}
          </p>
        </div>
      </div>

      <div className="cuak-glass-inset rounded-xl p-3 text-xs text-ink">
        <p>
          <span className="font-semibold text-navy">Catatan Keterbatasan Data Backend: </span>
          Backend Go saat ini belum menyediakan daftar posko/jalur evakuasi terverifikasi maupun stempel waktu check-in terbaru. Kategori{" "}
          <span className="font-semibold text-navy">Instruksi Evakuasi</span> dan{" "}
          <span className="font-semibold text-navy">Perubahan Posko</span> pada generator AI ditahan agar sistem tidak mengarang lokasi posko.
        </p>
        {kpi && kpi.users === 0 ? (
          <p className="mt-1.5 font-semibold text-status-warn">
            Tidak ada pengguna aktif pada cakupan wilayah ini. Pembuatan draft AI dijeda hingga terdapat data telemetri warga.
          </p>
        ) : null}
      </div>
    </section>
  );
}
