"use client";

import Link from "next/link";
import {
  FreshnessBadge,
  MagmaLevelBadge,
  SafetyStatusBadge,
} from "@/components/ui/StatusBadges";
import { formatDistanceKm } from "@/lib/geo/distanceCalc";
import type {
  FamilyCircleRecord,
  FamilyMemberRecord,
  MemberHazardDistance,
} from "@/types/cuak";
import type {
  MagmaEarthquakeItem,
  MagmaVolcanoDetail,
  MagmaVolcanoItem,
} from "@/types/magma";

interface OverviewMapLayerSummaryProps {
  magmaUnavailable: boolean;
  selectedVolcano: MagmaVolcanoItem | null;
  selectedEarthquake: MagmaEarthquakeItem | null;
  volcanoDetail: MagmaVolcanoDetail | null;
  volcanoDetailLoading: boolean;
  selectedMember: FamilyMemberRecord | null;
  selectedDistance: MemberHazardDistance | null;
  parentFamily: FamilyCircleRecord | null;
}

export function OverviewMapLayerSummary({
  magmaUnavailable,
  selectedVolcano,
  selectedEarthquake,
  volcanoDetail,
  volcanoDetailLoading,
  selectedMember,
  selectedDistance,
  parentFamily,
}: OverviewMapLayerSummaryProps) {
  if (!selectedVolcano && !selectedEarthquake && !selectedMember) {
    return null;
  }

  return (
    <div className="mt-4 space-y-3">
      {selectedVolcano ? (
        <div className="cuak-liquid-glass-sub p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-navy">
              G. {selectedVolcano.name} ({selectedVolcano.code})
            </span>
            <MagmaLevelBadge level={selectedVolcano.alertLevel} />
          </div>
          <p className="mt-1 text-ink">
            {selectedVolcano.regency}, {selectedVolcano.province} (
            {selectedVolcano.elevationMasl} mdpl)
          </p>
          {volcanoDetailLoading ? (
            <p className="mt-1 text-[11px] text-muted">
              Memuat laporan VAR/VEN terbaru...
            </p>
          ) : volcanoDetail?.code === selectedVolcano.code &&
            volcanoDetail.latestVar?.recommendation ? (
            <p className="mt-1 line-clamp-3 text-[11px] text-ink">
              Rekomendasi VAR: {volcanoDetail.latestVar.recommendation}
            </p>
          ) : null}
        </div>
      ) : selectedEarthquake ? (
        <div className="cuak-liquid-glass-sub p-3 text-xs">
          <p className="font-bold text-navy">
            Gempa M{selectedEarthquake.magnitude.toFixed(1)} (
            {selectedEarthquake.depthKm} km)
          </p>
          <p className="mt-0.5 text-ink">
            {selectedEarthquake.locationLabel || selectedEarthquake.title}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-muted">
            {selectedEarthquake.localDatetime} {selectedEarthquake.timeZone} |{" "}
            {selectedEarthquake.tsunamiPotential
              ? "Berpotensi Tsunami"
              : "Tidak Berpotensi Tsunami"}
          </p>
        </div>
      ) : null}

      {selectedMember ? (
        <div className="cuak-liquid-glass-sub p-3 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-navy">
                  {selectedMember.displayName}
                </span>
                <SafetyStatusBadge status={selectedMember.safetyStatus} />
                <FreshnessBadge freshness={selectedMember.location.freshness} />
              </div>
              <p className="text-ink">
                {magmaUnavailable
                  ? "Jarak ke titik bahaya MAGMA tidak tersedia"
                  : selectedDistance?.distanceToTargetKm !== null &&
                      selectedDistance?.distanceToTargetKm !== undefined
                    ? `Jarak ke ${selectedDistance.targetHazardTitle?.split(" (")[0] ?? "MAGMA"}: ${formatDistanceKm(selectedDistance.distanceToTargetKm)}`
                    : "Tidak dapat dihitung (GPS tidak tersedia)"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {parentFamily ? (
                <Link
                  href={`/families/${parentFamily.id}`}
                  className="cuak-liquid-btn inline-flex min-h-11 items-center px-3.5 text-xs font-semibold text-navy hover:text-primary-strong"
                >
                  Detail Keluarga
                </Link>
              ) : null}
              <Link
                href="/monitoring"
                className="cuak-liquid-btn inline-flex min-h-11 items-center px-3.5 text-xs font-semibold text-navy hover:text-primary-strong"
              >
                Inspeksi Peta
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
