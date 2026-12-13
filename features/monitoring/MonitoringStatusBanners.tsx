"use client";

import type { MagmaCombinedStatus } from "@/features/monitoring/hooks/useMagmaData";
import type { RegionFilterState, WmsLayerLoadState } from "@/types/cuak";

interface MonitoringStatusBannersProps {
  magmaStatus: MagmaCombinedStatus;
  isRefreshing: boolean;
  onRefreshMagma: () => void;
  hasUnavailableWms: boolean;
  enabledWmsLayers: string[];
  wmsStatusMap: Record<string, WmsLayerLoadState>;
  onRetryWmsLayer: (layerId: string) => void;
  basemapError: boolean;
  filter: RegionFilterState;
  uniqueFilteredCount: number;
  onUpdateRadiusFilter: (partial: Partial<RegionFilterState>) => void;
  onResetRegionFilter: () => void;
}

export function MonitoringStatusBanners({
  magmaStatus,
  isRefreshing,
  onRefreshMagma,
  hasUnavailableWms,
  enabledWmsLayers,
  wmsStatusMap,
  onRetryWmsLayer,
  basemapError,
  filter,
  uniqueFilteredCount,
  onUpdateRadiusFilter,
  onResetRegionFilter,
}: MonitoringStatusBannersProps) {
  const hasRadiusCenter =
    filter.radiusCenterLat !== null &&
    filter.radiusCenterLng !== null &&
    Number.isFinite(filter.radiusCenterLat) &&
    Number.isFinite(filter.radiusCenterLng);

  return (
    <>
      {magmaStatus.isDegraded ? (
        <div
          role={magmaStatus.allUnavailable ? "alert" : "status"}
          className={`cuak-liquid-glass-sub flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs ${
            magmaStatus.allUnavailable
              ? "cuak-glass-tone-critical text-status-sos"
              : "cuak-glass-tone-warn text-status-warn"
          }`}
        >
          <div>
            <p className="font-bold">
              {magmaStatus.sourceStatus === "stale_rate_limited"
                ? "Batas Permintaan API MAGMA Tercapai (429)"
                : magmaStatus.allUnavailable
                  ? "Feed MAGMA Open API v2 Sementara Tidak Tersedia"
                  : "Menampilkan Data Cache MAGMA Terakhir"}
            </p>
            <p className="mt-0.5 text-ink">
              {magmaStatus.notice ??
                "Ketiadaan atau keterlambatan data tidak berarti wilayah bebas dari bahaya geologi."}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshMagma}
            disabled={isRefreshing}
            className="cuak-liquid-btn min-h-11 px-3.5 text-xs font-semibold text-navy hover:text-primary-strong disabled:opacity-60"
          >
            Coba Muat Ulang
          </button>
        </div>
      ) : null}

      {hasUnavailableWms ? (
        <div
          role="status"
          className="cuak-liquid-glass-sub cuak-glass-tone-warn flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-status-warn"
        >
          <div>
            <p className="font-bold">Layer WMS VSI tidak tersedia saat ini</p>
            <p className="mt-1 text-xs text-ink">
              Sebagian layer WMS VSI gagal dimuat. Ketiadaan layer bukan bukti wilayah aman; data pemantauan warga dan cek koordinat tetap aktif.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              enabledWmsLayers.forEach((id) => {
                if (wmsStatusMap[id] === "unavailable") onRetryWmsLayer(id);
              })
            }
            className="cuak-liquid-btn min-h-11 px-3.5 text-xs font-semibold text-status-warn hover:text-navy"
          >
            Muat Ulang WMS
          </button>
        </div>
      ) : null}

      {basemapError ? (
        <div
          role="status"
          className="cuak-liquid-glass-sub px-4 py-2.5 text-xs text-status-stale"
        >
          Tile basemap CARTO sedang tidak dapat dijangkau. Data marker dan inspeksi koordinat tetap aktif.
        </div>
      ) : null}

      <section
        aria-label="Kontrol radius seleksi operator"
        className="cuak-liquid-glass-sub p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs font-semibold text-navy">
              <input
                type="checkbox"
                checked={filter.useRadiusFilter}
                disabled={!hasRadiusCenter && !filter.useRadiusFilter}
                onChange={(e) => {
                  if (e.target.checked && !hasRadiusCenter) return;
                  onUpdateRadiusFilter({ useRadiusFilter: e.target.checked });
                }}
                className="h-4 w-4 accent-primary-strong disabled:cursor-not-allowed disabled:opacity-50"
              />
              <span>Aktifkan Radius Seleksi Operator</span>
            </label>

            <label htmlFor="operator-radius-km" className="sr-only">
              Radius seleksi operator dalam kilometer
            </label>
            <input
              id="operator-radius-km"
              type="range"
              min={2}
              max={25}
              step={1}
              disabled={!filter.useRadiusFilter}
              value={filter.radiusKm}
              onChange={(e) =>
                onUpdateRadiusFilter({ radiusKm: Number(e.target.value) })
              }
              className="accent-primary-strong disabled:opacity-50"
            />
            <span className="font-mono text-xs font-bold text-navy">
              {filter.radiusKm} km
            </span>
          </div>

          <p className="text-xs font-medium text-muted">
            Area seleksi operator untuk penyaringan wilayah, bukan radius bahaya resmi MAGMA.
          </p>
        </div>
      </section>

      {uniqueFilteredCount === 0 ? (
        <div
          role="status"
          className="cuak-liquid-glass-sub flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
        >
          <div>
            <p className="font-semibold text-navy">
              Tidak ada marker GPS warga pada filter wilayah saat ini
            </p>
            <p className="text-xs text-muted">
              Sesuaikan filter kabupaten/kecamatan atau perbesar radius seleksi untuk melihat warga di wilayah lain.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetRegionFilter}
            className="cuak-liquid-btn min-h-11 px-4 text-xs font-semibold text-navy hover:text-primary-strong"
          >
            Reset Filter
          </button>
        </div>
      ) : null}
    </>
  );
}
