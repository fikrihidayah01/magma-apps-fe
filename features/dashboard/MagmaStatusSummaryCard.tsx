"use client";

import Link from "next/link";
import { ExpandDiagonalIcon, RefreshSpinIcon } from "@/components/ui/Icons";
import { CardTitleWithInfo } from "@/features/dashboard/CardTitleWithInfo";
import { VolcanoAlertGauge } from "@/features/monitoring/VolcanoAlertGauge";
import type { MagmaCombinedStatus } from "@/features/monitoring/hooks/useMagmaData";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type { MagmaAlertLevel } from "@/types/cuak";
import type {
  MagmaEarthquakeItem,
  MagmaGunungApiDashboard,
  MagmaStatusDateSummary,
  MagmaVolcanoStatusCode,
} from "@/types/magma";

interface MagmaStatusSummaryCardProps {
  gunungApiDashboard: MagmaGunungApiDashboard | null;
  statusDate: MagmaStatusDateSummary | null;
  latestEarthquake: MagmaEarthquakeItem | null;
  combinedStatus: MagmaCombinedStatus;
  isLoading: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
}

const LEVEL_TO_ALERT: Record<MagmaVolcanoStatusCode, MagmaAlertLevel> = {
  1: "normal",
  2: "waspada",
  3: "siaga",
  4: "awas",
};

const LEVEL_STYLES: Record<MagmaVolcanoStatusCode, string> = {
  4: "border-white/85 bg-gradient-to-b from-status-sos-soft/75 via-white/55 to-white/40 text-status-sos shadow-[0_3px_10px_-3px_rgba(185,28,28,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md",
  3: "border-white/85 bg-gradient-to-b from-primary-soft/80 via-white/55 to-white/40 text-primary-strong shadow-[0_3px_10px_-3px_rgba(236,101,43,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md",
  2: "border-white/85 bg-gradient-to-b from-status-warn-soft/75 via-white/55 to-white/40 text-status-warn shadow-[0_3px_10px_-3px_rgba(217,119,6,0.11),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md",
  1: "border-white/85 bg-gradient-to-b from-status-safe-soft/75 via-white/55 to-white/40 text-status-safe shadow-[0_3px_10px_-3px_rgba(22,163,74,0.11),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md",
};

function getSourceLabel(status: MagmaCombinedStatus["sourceStatus"]): string {
  if (status === "live") return "LIVE";
  if (status === "cached") return "CACHE";
  if (status === "stale_rate_limited") return "CACHE (429)";
  if (status === "stale_error") return "CACHE (STALE)";
  return "OFFLINE";
}

export function MagmaStatusSummaryCard({
  gunungApiDashboard,
  statusDate,
  latestEarthquake,
  combinedStatus,
  isLoading,
  isRefreshing,
  onRefresh,
}: MagmaStatusSummaryCardProps) {
  const levels = [4, 3, 2, 1].map((lvl) => {
    const code = lvl as MagmaVolcanoStatusCode;
    const dashEntry = gunungApiDashboard?.levels.find((l) => l.level === code);
    const dateEntry = statusDate?.levels.find((l) => l.level === code);
    const count = dashEntry?.count ?? dateEntry?.count ?? 0;
    const statusLabel =
      dashEntry?.statusLabel ??
      dateEntry?.statusLabel ??
      `Level ${code}`;

    return {
      level: code,
      statusLabel,
      count,
    };
  });

  const hasLevelData = Boolean(gunungApiDashboard || statusDate);
  const earthquakeToneClass = latestEarthquake
    ? latestEarthquake.tsunamiPotential || latestEarthquake.magnitude >= 6
      ? "cuak-glass-tone-critical"
      : latestEarthquake.magnitude >= 5
        ? "cuak-glass-tone-high"
        : "cuak-glass-tone-warn"
    : "";

  return (
    <section
      aria-label="Status aktivitas gunung api dan gempa MAGMA"
      className="cuak-liquid-glass flex flex-col justify-between p-4 sm:p-5"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <CardTitleWithInfo
            title="Status Aktivitas MAGMA Indonesia"
            description="MAGMA Open API v2 (ESDM): Gunung Api & Gempabumi Terkini."
            className="flex-1"
          />
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label={
                isRefreshing ? "Menyegarkan data MAGMA" : "Segarkan data MAGMA"
              }
              title={isRefreshing ? "Menyegarkan..." : "Segarkan"}
              className="cuak-liquid-btn inline-flex h-11 w-11 shrink-0 items-center justify-center text-navy hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-navy disabled:opacity-50"
            >
              <RefreshSpinIcon
                className={`h-[18px] w-[18px] ${isRefreshing ? "animate-spin" : ""}`}
              />
            </button>
            <Link
              href="/monitoring"
              aria-label="Inspeksi Peta Lengkap"
              title="Inspeksi Peta Lengkap"
              className="cuak-liquid-btn inline-flex h-11 w-11 shrink-0 items-center justify-center text-navy hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-navy"
            >
              <ExpandDiagonalIcon className="h-[18px] w-[18px]" />
            </Link>
          </div>
        </div>

        {combinedStatus.isDegraded ? (
          <div
            role={combinedStatus.allUnavailable ? "alert" : "status"}
            className="mt-3 rounded-lg border border-status-warn/35 bg-status-warn-soft p-2.5 text-xs text-status-warn"
          >
            <p className="font-semibold">
              {combinedStatus.notice ?? "Menampilkan snapshot data MAGMA terakhir."}
            </p>
          </div>
        ) : null}

        {isLoading && !hasLevelData && !latestEarthquake ? (
          <div aria-busy="true" className="mt-3 space-y-2.5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="aspect-square animate-pulse rounded-xl bg-canvas" />
              <div className="aspect-square animate-pulse rounded-xl bg-canvas" />
              <div className="aspect-square animate-pulse rounded-xl bg-canvas" />
              <div className="aspect-square animate-pulse rounded-xl bg-canvas" />
            </div>
            <div className="h-16 animate-pulse rounded-lg bg-canvas" />
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            {hasLevelData ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {levels.map((entry) => (
                  <div
                    key={entry.level}
                    className={`flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border p-2 text-center shadow-xs ${LEVEL_STYLES[entry.level]}`}
                  >
                    <VolcanoAlertGauge
                      alertLevel={LEVEL_TO_ALERT[entry.level]}
                      size="compact"
                    />
                    <p className="font-mono text-xs font-bold tabular-nums text-navy sm:text-sm">
                      {entry.count}{" "}
                      <span className="font-sans text-[10px] font-medium text-ink sm:text-[11px]">
                        gunung
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="cuak-liquid-glass-sub p-3 text-xs text-muted">
                Ringkasan level aktivitas gunung api sementara tidak tersedia.
              </p>
            )}

            {latestEarthquake ? (
              <div
                className={`${earthquakeToneClass} rounded-xl border border-white/80 p-3.5 text-xs shadow-[0_3px_10px_-3px_rgba(17,26,74,0.10),inset_0_1px_1px_rgba(255,255,255,0.85)]`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-navy">Gempa Terkini MAGMA</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      latestEarthquake.tsunamiPotential
                        ? "border-status-sos/30 bg-status-sos-soft/90 text-status-sos"
                        : "border-white/80 bg-white/75 text-muted"
                    }`}
                  >
                    {latestEarthquake.tsunamiPotential
                      ? "Berpotensi Tsunami"
                      : "Tidak Berpotensi Tsunami"}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-sm font-bold text-navy">
                  M{latestEarthquake.magnitude.toFixed(1)} | Kedalaman{" "}
                  {latestEarthquake.depthKm} km
                </p>
                <p className="mt-0.5 text-ink">
                  {latestEarthquake.locationLabel || latestEarthquake.title}
                </p>
                <p className="mt-1 font-mono text-[11px] text-muted">
                  {latestEarthquake.localDatetime} {latestEarthquake.timeZone}
                </p>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/70 pt-2.5 text-[11px] text-muted">
        <span className="font-mono">
          {combinedStatus.fetchedAt
            ? `Pembaruan: ${formatTimeWib(combinedStatus.fetchedAt)}`
            : "Menunggu data"}
        </span>
        <span className="rounded-md border border-white/85 bg-white/65 px-2 py-0.5 font-mono text-[10px] font-semibold text-navy backdrop-blur-xs">
          {getSourceLabel(combinedStatus.sourceStatus)}
        </span>
      </div>
    </section>
  );
}
