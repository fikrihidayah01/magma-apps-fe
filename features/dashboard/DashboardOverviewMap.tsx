"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { ExpandDiagonalIcon } from "@/components/ui/Icons";
import { useConsole } from "@/features/console/ConsoleContext";
import { CardTitleWithInfo } from "@/features/dashboard/CardTitleWithInfo";
import { OverviewMapLayerSummary } from "@/features/dashboard/OverviewMapLayerSummary";
import type { useMagmaData } from "@/features/monitoring/hooks/useMagmaData";
import {
  calculateMemberHazardDistances,
  formatDistanceKm,
  isValidCoordinatePair,
} from "@/lib/geo/distanceCalc";
import { VSI_WMS_CATALOG } from "@/lib/geo/wmsConfig";
import type {
  FamilyMemberRecord,
  MagmaHazardRecord,
  RegionFilterState,
  WmsLayerLoadState,
} from "@/types/cuak";

const DynamicOverviewHazardMap = dynamic(
  () =>
    import("@/features/monitoring/HazardMapCanvas").then(
      (mod) => mod.HazardMapCanvas
    ),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-80 w-full flex-1 animate-pulse rounded-lg border border-border bg-canvas p-4 text-sm text-muted">
        Memuat pratinjau peta CARTO Positron &amp; layer WMS VSI...
      </div>
    ),
  }
);

const OVERVIEW_WMS_LAYERS = VSI_WMS_CATALOG.filter((l) => l.defaultEnabled).map(
  (l) => l.qualifiedName
);

interface DashboardOverviewMapProps {
  members: FamilyMemberRecord[];
  hazards: MagmaHazardRecord[];
  filter: RegionFilterState;
  magmaUnavailable: boolean;
  onResetFilter: () => void;
  magma: ReturnType<typeof useMagmaData>;
}

export function DashboardOverviewMap({
  members,
  hazards,
  filter,
  magmaUnavailable,
  onResetFilter,
  magma,
}: DashboardOverviewMapProps) {
  const { scopedFamilies, allowedRegions } = useConsole();

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [selectedHazardId, setSelectedHazardId] = useState<string | null>(null);
  const [wmsStatus, setWmsStatus] = useState<WmsLayerLoadState>("idle");
  const [basemapError, setBasemapError] = useState(false);

  const handleWmsStatusChange = useCallback(
    (_layerId: string, state: WmsLayerLoadState) => {
      setWmsStatus(state);
    },
    []
  );

  const selectedHazard =
    hazards.find((h) => h.id === selectedHazardId) ?? hazards[0] ?? null;

  const distances = useMemo(
    () =>
      calculateMemberHazardDistances(members, hazards, {
        selectedHazardId: selectedHazard?.id ?? null,
        magmaUnavailable: false,
        selectionCenter:
          filter.useRadiusFilter &&
          isValidCoordinatePair(filter.radiusCenterLat, filter.radiusCenterLng)
            ? {
                lat: filter.radiusCenterLat as number,
                lng: filter.radiusCenterLng as number,
              }
            : null,
      }),
    [
      members,
      hazards,
      selectedHazard?.id,
      filter.useRadiusFilter,
      filter.radiusCenterLat,
      filter.radiusCenterLng,
    ]
  );

  const selectedMember = useMemo(() => {
    if (!selectedMemberId) return null;
    return members.find((m) => m.id === selectedMemberId) ?? null;
  }, [members, selectedMemberId]);

  const selectedDistance = selectedMember
    ? (distances.find((d) => d.memberId === selectedMember.id) ?? null)
    : null;

  const parentFamily = selectedMember
    ? (scopedFamilies.find((entry) =>
        entry.circle.memberIds.includes(selectedMember.id)
      )?.circle ?? null)
    : null;

  const distanceLine = useMemo(() => {
    if (!selectedMember || !selectedDistance) {
      return null;
    }
    if (!selectedDistance.hasCoordinates || selectedDistance.distanceToTargetKm === null) {
      return null;
    }
    const targetHazard = hazards.find(
      (h) => h.id === selectedDistance.targetHazardId
    );
    if (
      !targetHazard ||
      !isValidCoordinatePair(
        selectedMember.location.latitude,
        selectedMember.location.longitude
      ) ||
      !isValidCoordinatePair(targetHazard.latitude, targetHazard.longitude)
    ) {
      return null;
    }
    return {
      fromLat: selectedMember.location.latitude as number,
      fromLng: selectedMember.location.longitude as number,
      toLat: targetHazard.latitude,
      toLng: targetHazard.longitude,
      label: formatDistanceKm(selectedDistance.distanceToTargetKm),
    };
  }, [selectedMember, selectedDistance, hazards]);

  const selectedVolcano = useMemo(
    () =>
      magma.selectedVolcanoCode
        ? (magma.volcanoes.find((v) => v.code === magma.selectedVolcanoCode) ?? null)
        : null,
    [magma.volcanoes, magma.selectedVolcanoCode]
  );

  const selectedEarthquake = useMemo(
    () =>
      magma.selectedEarthquakeId
        ? (magma.earthquakes.find((eq) => eq.id === magma.selectedEarthquakeId) ?? null)
        : null,
    [magma.earthquakes, magma.selectedEarthquakeId]
  );

  return (
    <section
      aria-label="Ringkasan peta MAGMA Indonesia dan lokasi warga"
      className="cuak-liquid-glass flex h-full flex-col p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <CardTitleWithInfo
          title="Ringkasan Peta MAGMA Indonesia & VSI WMS"
          description="Basemap CARTO Positron dengan data gunung api & gempabumi MAGMA Open API v2, layer VSI WMS, dan marker GPS warga sesuai filter wilayah."
          className="flex-1"
        />

        <Link
          href="/monitoring"
          aria-label="Buka Monitoring Peta Penuh"
          title="Buka Monitoring Peta Penuh"
          className="cuak-liquid-btn inline-flex h-11 w-11 shrink-0 items-center justify-center text-navy hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-navy"
        >
          <ExpandDiagonalIcon className="h-[18px] w-[18px]" />
        </Link>
      </div>

      {wmsStatus === "unavailable" ? (
        <div
          role="status"
          className="mt-3 rounded-lg border border-status-warn/35 bg-status-warn-soft px-3.5 py-2.5 text-xs text-status-warn"
        >
          <span className="font-bold">Layer WMS VSI tidak tersedia saat ini:</span>{" "}
          ketiadaan layer bukan bukti wilayah aman. Data titik MAGMA dan monitoring warga tetap berjalan.
        </div>
      ) : null}

      {basemapError ? (
        <div
          role="status"
          className="mt-3 rounded-lg border border-status-stale/30 bg-status-stale-soft px-3.5 py-2 text-xs text-status-stale"
        >
          Tile basemap CARTO sedang offline. Data titik MAGMA dan marker warga tetap aktif.
        </div>
      ) : null}

      {members.length === 0 ? (
        <div
          role="status"
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-canvas px-3.5 py-2.5 text-xs"
        >
          <span className="font-medium text-navy">
            Tidak ada marker GPS warga pada filter ini. Layer VSI WMS dan titik gunung api tetap ditampilkan.
          </span>
          <button
            type="button"
            onClick={onResetFilter}
            className="cuak-liquid-btn inline-flex min-h-11 shrink-0 items-center px-4 text-xs font-semibold text-navy hover:text-primary-strong"
          >
            Reset Filter
          </button>
        </div>
      ) : null}

      <div className="mt-4 flex min-h-80 flex-1 flex-col">
        <DynamicOverviewHazardMap
          members={members}
          hazards={hazards}
          filter={filter}
          allowedRegions={allowedRegions}
          magmaUnavailable={magmaUnavailable}
          showHazardLayer={true}
          showMemberLayer={true}
          enabledWmsLayers={OVERVIEW_WMS_LAYERS}
          selectedMemberId={selectedMember?.id ?? null}
          selectedHazardId={selectedHazard?.id ?? null}
          volcanoes={magma.volcanoes}
          earthquakes={magma.earthquakes}
          selectedVolcanoCode={magma.selectedVolcanoCode}
          selectedEarthquakeId={magma.selectedEarthquakeId}
          distanceLine={distanceLine}
          heightClassName="min-h-80 xl:min-h-[420px]"
          compact={true}
          onWmsStatusChange={handleWmsStatusChange}
          onBasemapError={setBasemapError}
          onSelectMember={setSelectedMemberId}
          onSelectHazard={setSelectedHazardId}
          onSelectVolcano={(code) => {
            magma.setSelectedEarthquakeId(null);
            void magma.loadVolcanoDetail(code);
          }}
          onSelectEarthquake={(id) => {
            magma.setSelectedVolcanoCode(null);
            magma.setSelectedEarthquakeId(id);
          }}
        />
      </div>

      <OverviewMapLayerSummary
        magmaUnavailable={magmaUnavailable}
        selectedVolcano={selectedVolcano}
        selectedEarthquake={selectedEarthquake}
        volcanoDetail={magma.volcanoDetail}
        volcanoDetailLoading={magma.volcanoDetailLoading}
        selectedMember={selectedMember}
        selectedDistance={selectedDistance}
        parentFamily={parentFamily}
      />
    </section>
  );
}
