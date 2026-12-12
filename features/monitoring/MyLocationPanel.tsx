"use client";

import { useMemo } from "react";
import { MyLocationDistancesCard } from "@/features/monitoring/MyLocationDistancesCard";
import type { MyLocationCheckMeta } from "@/features/monitoring/hooks/useMyLocationCheck";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import {
  findNearestEarthquake,
  findNearestVolcano,
} from "@/lib/geo/nearestHazard";
import type {
  CheckedMapLocation,
  MagmaEarthquakeItem,
  MagmaSourceStatus,
  MagmaVolcanoItem,
  MyLocationExposureResult,
} from "@/types/magma";

interface MyLocationPanelProps {
  checkedLocation: CheckedMapLocation | null;
  exposure: MyLocationExposureResult | null;
  statusMeta: MyLocationCheckMeta | null;
  isChecking: boolean;
  outOfBoundsError: string | null;
  volcanoes: readonly MagmaVolcanoItem[];
  earthquakes: readonly MagmaEarthquakeItem[];
  magmaLoading: boolean;
  volcanoFeedStatus: MagmaSourceStatus;
  earthquakeFeedStatus: MagmaSourceStatus;
  onClear: () => void;
  onSelectVolcano?: (code: string) => void;
  onSetRadiusCenter?: (lat: number, lng: number) => void;
}

function getSourceTagLabel(status: MagmaSourceStatus): string {
  if (status === "live") return "LIVE";
  if (status === "cached") return "CACHE";
  return status.toUpperCase();
}

export function MyLocationPanel({
  checkedLocation,
  exposure,
  statusMeta,
  isChecking,
  outOfBoundsError,
  volcanoes,
  earthquakes,
  magmaLoading,
  volcanoFeedStatus,
  earthquakeFeedStatus,
  onClear,
  onSelectVolcano,
  onSetRadiusCenter,
}: MyLocationPanelProps) {
  const nearestVolcano = useMemo(
    () =>
      checkedLocation
        ? findNearestVolcano(checkedLocation.lat, checkedLocation.lng, volcanoes)
        : null,
    [checkedLocation, volcanoes]
  );

  const nearestEarthquake = useMemo(
    () =>
      checkedLocation
        ? findNearestEarthquake(
            checkedLocation.lat,
            checkedLocation.lng,
            earthquakes
          )
        : null,
    [checkedLocation, earthquakes]
  );

  const retrySeconds = statusMeta?.retryAfterSeconds;

  return (
    <section
      aria-label="Inspeksi paparan titik peta"
      className="cuak-glass-card p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-navy">
            Inspeksi Paparan Titik Peta
          </h2>
          <p className="mt-1 text-xs text-muted">
            Klik titik pada peta Indonesia untuk memeriksa zona KRB resmi, jarak ke gunung api/gempa terdekat, atau jadikan titik sebagai pusat radius seleksi.
          </p>
        </div>
      </div>

      {checkedLocation ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {onSetRadiusCenter ? (
            <button
              type="button"
              onClick={() =>
                onSetRadiusCenter(checkedLocation.lat, checkedLocation.lng)
              }
              className="cuak-btn-primary inline-flex min-h-11 flex-1 items-center justify-center px-3 py-2 text-xs font-semibold"
            >
              Jadikan Pusat Radius
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClear}
            className="cuak-btn-secondary min-h-11 px-3 text-xs font-semibold"
          >
            Bersihkan
          </button>
        </div>
      ) : null}

      {outOfBoundsError ? (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-status-warn/40 bg-status-warn-soft p-3 text-xs text-status-warn"
        >
          <p className="font-bold">Koordinat di Luar Batas Indonesia</p>
          <p className="mt-0.5 text-ink">{outOfBoundsError}</p>
        </div>
      ) : null}

      {statusMeta?.sourceStatus === "stale_rate_limited" ? (
        <div
          role="status"
          className="mt-3 rounded-lg border border-status-warn/40 bg-status-warn-soft p-3 text-xs text-status-warn"
        >
          Batas permintaan API MAGMA tercapai (429). Menampilkan data cache terakhir
          {retrySeconds ? ` (coba lagi dalam ${retrySeconds} detik)` : ""}.
        </div>
      ) : statusMeta?.sourceStatus === "stale_error" ? (
        <div
          role="status"
          className="mt-3 rounded-lg border border-status-warn/40 bg-status-warn-soft p-3 text-xs text-status-warn"
        >
          Layanan MAGMA sedang gangguan. Menampilkan data cache terakhir.
        </div>
      ) : statusMeta?.sourceStatus === "unavailable" ? (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-status-sos/30 bg-status-sos-soft p-3 text-xs text-status-sos"
        >
          <p className="font-bold">Data paparan lokasi sementara tidak tersedia</p>
          <p className="mt-0.5 text-ink">
            {statusMeta.notice ??
              `Ketiadaan respons layanan tidak berarti lokasi aman dari bahaya geologi.${
                retrySeconds ? ` Coba lagi dalam ${retrySeconds} detik.` : ""
              }`}
          </p>
        </div>
      ) : null}

      {isChecking && !exposure ? (
        <div
          aria-busy="true"
          className="mt-3 space-y-2 rounded-lg border border-border bg-canvas p-3"
        >
          <div className="h-4 w-2/3 animate-pulse rounded bg-border" />
          <div className="h-12 animate-pulse rounded bg-border" />
          <div className="h-12 animate-pulse rounded bg-border" />
        </div>
      ) : null}

      {checkedLocation ? (
        <div className="mt-3 space-y-3 text-xs">
          <div className="rounded-lg border border-border bg-canvas p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-bold text-navy">
                {exposure?.regency || exposure?.province
                  ? `${exposure.regency ?? "-"}, ${exposure.province ?? "-"}`
                  : checkedLocation.label || "Titik Koordinat Dipilih"}
              </span>
              {statusMeta?.sourceStatus ? (
                <span className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted">
                  {getSourceTagLabel(statusMeta.sourceStatus)}
                </span>
              ) : null}
            </div>
            <p className="mt-1 font-mono text-[11px] text-ink">
              Koordinat: {checkedLocation.lat.toFixed(5)},{" "}
              {checkedLocation.lng.toFixed(5)}
            </p>
            {statusMeta?.fetchedAt ? (
              <p className="mt-0.5 font-mono text-[11px] text-muted">
                Snapshot: {formatTimeWib(statusMeta.fetchedAt)}
              </p>
            ) : null}
          </div>

          {exposure ? (
            <>
              <div className="rounded-lg border border-border bg-canvas p-3">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-navy">
                    Zona KRB Gunung Api Resmi
                  </span>
                  {exposure.volcano ? (
                    <span className="rounded-full border border-primary-strong/30 bg-primary-soft px-2 py-0.5 font-mono text-[11px] font-bold text-primary-strong">
                      KRB Level {exposure.volcano.krbLevel}
                    </span>
                  ) : null}
                </div>
                {exposure.volcano ? (
                  <div className="mt-1.5 space-y-1 text-ink">
                    <p className="font-semibold text-navy">
                      {exposure.volcano.volcanoName}
                    </p>
                    {exposure.volcano.remark ? (
                      <p className="text-[11.5px] leading-relaxed">
                        {exposure.volcano.remark}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-1 text-muted">
                    Di luar zona KRB gunung api terpetakan
                  </p>
                )}
              </div>

              {exposure.volcanoAdvisory ? (
                <div
                  role="note"
                  className="rounded-lg border border-status-warn/45 bg-status-warn-soft p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-status-warn">
                      Pemodelan / Prakiraan Vulkanik (Bukan Zona KRB Resmi)
                    </span>
                    <span className="rounded border border-status-warn/40 bg-surface px-1.5 py-0.5 font-mono text-[10px] font-bold text-status-warn">
                      Non-KRB
                    </span>
                  </div>
                  <p className="mt-1 font-semibold text-navy">
                    {exposure.volcanoAdvisory.label}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-ink">
                    {exposure.volcanoAdvisory.remark}
                  </p>
                </div>
              ) : null}

              <div className="grid gap-2">
                <div className="rounded-lg border border-border bg-canvas p-2.5">
                  <span className="font-bold text-navy">
                    Gerakan Tanah (Longsor):{" "}
                  </span>
                  {exposure.landslide ? (
                    <span className="text-ink">
                      <span className="font-semibold">
                        {exposure.landslide.level}
                      </span>
                      {exposure.landslide.zone
                        ? ` (Zona ${exposure.landslide.zone})`
                        : ""}
                      {exposure.landslide.region
                        ? `, ${exposure.landslide.region}`
                        : ""}
                      {exposure.landslide.description
                        ? `. ${exposure.landslide.description}`
                        : ""}
                    </span>
                  ) : (
                    <span className="text-muted">
                      Di luar zona kerentanan gerakan tanah terpetakan
                    </span>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-canvas p-2.5">
                  <span className="font-bold text-navy">KRB Gempabumi: </span>
                  {exposure.earthquake ? (
                    <span className="text-ink">
                      <span className="font-semibold">
                        {exposure.earthquake.className}
                      </span>
                      {exposure.earthquake.description
                        ? `. ${exposure.earthquake.description}`
                        : ""}
                    </span>
                  ) : (
                    <span className="text-muted">
                      Di luar zona KRB gempa bumi terpetakan
                    </span>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-canvas p-2.5">
                  <span className="font-bold text-navy">KRB Tsunami: </span>
                  {exposure.tsunami ? (
                    <span className="text-ink">
                      <span className="font-semibold">
                        {exposure.tsunami.level}
                      </span>
                      {exposure.tsunami.region
                        ? `, ${exposure.tsunami.region}`
                        : ""}
                      {exposure.tsunami.year
                        ? ` (${exposure.tsunami.year})`
                        : ""}
                    </span>
                  ) : (
                    <span className="text-muted">
                      Di luar zona KRB tsunami terpetakan
                    </span>
                  )}
                </div>
              </div>
            </>
          ) : null}

          <MyLocationDistancesCard
            nearestVolcano={nearestVolcano}
            nearestEarthquake={nearestEarthquake}
            volcanoCount={volcanoes.length}
            earthquakeCount={earthquakes.length}
            magmaLoading={magmaLoading}
            volcanoFeedStatus={volcanoFeedStatus}
            earthquakeFeedStatus={earthquakeFeedStatus}
            onSelectVolcano={onSelectVolcano}
          />
        </div>
      ) : !outOfBoundsError && !isChecking ? (
        <p className="mt-3 rounded-lg border border-dashed border-border bg-canvas p-3 text-xs text-muted">
          Belum ada titik dipilih. Klik langsung pada peta Indonesia untuk memeriksa paparan geohazard dan menentukan pusat radius.
        </p>
      ) : null}
    </section>
  );
}
