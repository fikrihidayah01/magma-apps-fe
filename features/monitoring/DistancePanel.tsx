"use client";

import {
  FreshnessBadge,
  SafetyStatusBadge,
} from "@/components/ui/StatusBadges";
import { getScopedHazardAttribution } from "@/features/monitoring/regionBoundaryHelpers";
import { formatDistanceKm } from "@/lib/geo/distanceCalc";
import { formatTimeWib } from "@/lib/geo/hazardMath";
import type { MagmaHazardRecord, MemberHazardDistance } from "@/types/cuak";

interface DistancePanelProps {
  distances: MemberHazardDistance[];
  selectedMemberId: string | null;
  selectedHazard: MagmaHazardRecord | null;
  isLocalReferenceFallback: boolean;
  useRadiusFilter: boolean;
  onSelectMember: (memberId: string) => void;
}

export function DistancePanel({
  distances,
  selectedMemberId,
  selectedHazard,
  isLocalReferenceFallback,
  useRadiusFilter,
  onSelectMember,
}: DistancePanelProps) {
  return (
    <section
      aria-label="Jarak deterministik warga ke titik referensi bahaya"
      className="cuak-liquid-glass-sub p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-navy">
              Jarak Warga ke Titik Referensi Bahaya
            </h2>
            {isLocalReferenceFallback || selectedHazard ? (
              <span className="rounded-md border border-status-stale/30 bg-status-stale-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-status-stale">
                {selectedHazard
                  ? getScopedHazardAttribution(selectedHazard).badgeText
                  : "MAGMA Belum Tersedia"}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-muted">
            {selectedHazard
              ? `Referensi target: ${selectedHazard.title} (diperbarui ${formatTimeWib(selectedHazard.updatedAt)}).`
              : "Dihitung secara deterministik ke titik referensi terdekat pada cakupan wilayah aktif."}
          </p>
        </div>
        <span className="font-mono text-xs font-semibold text-navy">
          {distances.length} warga terurut
        </span>
      </div>

      {distances.length === 0 ? (
        <p className="cuak-liquid-glass-sub mt-3 p-3 text-xs text-muted">
          Tidak ada warga pada filter wilayah saat ini untuk dihitung jaraknya.
        </p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {distances.map((item) => {
            const isSelected = item.memberId === selectedMemberId;

            return (
              <li key={item.memberId}>
                <button
                  type="button"
                  onClick={() => onSelectMember(item.memberId)}
                  aria-pressed={isSelected}
                  className={`cuak-liquid-glass-sub w-full min-h-11 rounded-xl p-3 text-left transition hover:bg-white/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    isSelected
                      ? "ring-2 ring-primary-strong/40 bg-primary-soft/60"
                      : ""
                  }`}
                >
                  {!item.hasCoordinates || item.distanceToTargetKm === null ? (
                    <div>
                      <p className="text-sm font-bold text-navy">
                        {item.displayName}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-status-stale">
                        Tidak dapat dihitung (GPS tidak tersedia)
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 text-sm font-bold text-navy">
                        {item.displayName}
                      </span>

                      <div className="shrink-0 text-right">
                        <p className="font-mono text-base font-bold tabular-nums text-navy">
                          {formatDistanceKm(item.distanceToTargetKm)}
                        </p>
                        <p className="text-[11px] text-muted">
                          ke {item.targetHazardTitle?.split(" (")[0] ?? "Titik Referensi"}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <div className="flex max-w-full flex-nowrap items-center gap-1 [&>span]:min-w-0 [&>span]:gap-1 [&>span]:px-1.5 [&>span]:py-0.5 [&>span]:text-[10.5px] [&>span>span]:truncate">
                      <SafetyStatusBadge status={item.safetyStatus} />
                      <FreshnessBadge freshness={item.freshness} />
                    </div>
                    {item.withinRecommendedRadius === true ? (
                      <span className="rounded-md border border-status-sos/30 bg-status-sos-soft px-2 py-0.5 text-[11px] font-semibold text-status-sos">
                        Dalam Radius Referensi
                      </span>
                    ) : null}
                    {item.withinRecommendedRadius === false ? (
                      <span className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-ink">
                        Di Luar Radius Referensi
                      </span>
                    ) : null}
                  </div>

                  {item.freshness === "stale" && item.hasCoordinates ? (
                    <p className="mt-2 rounded border border-status-stale/25 bg-status-stale-soft px-2 py-1 text-[11px] text-status-stale">
                      Dihitung dari koordinat terakhir sebelum &gt;30 menit; warga mungkin sudah berpindah.
                    </p>
                  ) : null}

                  {useRadiusFilter && item.distanceToSelectionCenterKm !== null ? (
                    <p className="mt-2 font-mono text-[11px] text-navy">
                      Jarak ke pusat seleksi operator:{" "}
                      <span className="font-bold">
                        {formatDistanceKm(item.distanceToSelectionCenterKm)}
                      </span>{" "}
                      <span className="font-sans text-muted">
                        (area seleksi, bukan radius bahaya resmi)
                      </span>
                    </p>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
