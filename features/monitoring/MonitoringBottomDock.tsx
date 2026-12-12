"use client";

import { useEffect, useState } from "react";
import { CloseXIcon } from "@/components/ui/Icons";
import { HazardInspectorPanel } from "@/features/monitoring/HazardInspectorPanel";
import {
  DOCK_GLASS_TONE_CLASS,
  MONITORING_DOCK_CARD_TITLES,
  MonitoringDockSummaryGrid,
  resolveDockCardTones,
  type MonitoringDockCardId,
} from "@/features/monitoring/MonitoringDockSummaryGrid";
import { MyLocationPanel } from "@/features/monitoring/MyLocationPanel";
import { VolcanoDetailCard } from "@/features/monitoring/VolcanoDetailCard";
import type { useMagmaData } from "@/features/monitoring/hooks/useMagmaData";
import type { useMyLocationCheck } from "@/features/monitoring/hooks/useMyLocationCheck";
import type {
  FamilyCircleRecord,
  FamilyMemberRecord,
  MagmaHazardRecord,
  WmsLayerLoadState,
} from "@/types/cuak";
import type { MagmaEarthquakeItem, MagmaVolcanoItem } from "@/types/magma";

interface MonitoringBottomDockProps {
  magma: ReturnType<typeof useMagmaData>;
  locationCheck: ReturnType<typeof useMyLocationCheck>;
  uniqueFilteredCount: number;
  selectedMember: FamilyMemberRecord | null;
  selectedHazard: MagmaHazardRecord | null;
  scopedHazards: MagmaHazardRecord[];
  parentFamily: FamilyCircleRecord | null;
  selectedVolcano: MagmaVolcanoItem | null;
  selectedEarthquake: MagmaEarthquakeItem | null;
  showHazardLayer: boolean;
  showMemberLayer: boolean;
  enabledWmsLayers: string[];
  wmsStatusMap: Record<string, WmsLayerLoadState>;
  wmsCheckedAt: string | null;
  onToggleWmsLayer: (layerId: string) => void;
  onRetryWmsLayer: (layerId: string) => void;
  onToggleHazardLayer: (checked: boolean) => void;
  onToggleMemberLayer: (checked: boolean) => void;
  onSelectHazard: (id: string) => void;
  onSetRadiusCenter: (lat: number, lng: number) => void;
}

export function MonitoringBottomDock({
  magma,
  locationCheck,
  uniqueFilteredCount,
  selectedMember,
  selectedHazard,
  scopedHazards,
  parentFamily,
  selectedVolcano,
  selectedEarthquake,
  showHazardLayer,
  showMemberLayer,
  enabledWmsLayers,
  wmsStatusMap,
  wmsCheckedAt,
  onToggleWmsLayer,
  onRetryWmsLayer,
  onToggleHazardLayer,
  onToggleMemberLayer,
  onSelectHazard,
  onSetRadiusCenter,
}: MonitoringBottomDockProps) {
  const [expandedCard, setExpandedCard] = useState<MonitoringDockCardId | null>(
    null
  );

  useEffect(() => {
    if (!expandedCard) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExpandedCard(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [expandedCard]);

  const cardTones = resolveDockCardTones({
    locationCheck,
    selectedMember,
    selectedVolcano,
    selectedEarthquake,
  });

  const handleToggleCard = (id: MonitoringDockCardId) => {
    setExpandedCard((prev) => (prev === id ? null : id));
  };

  return (
    <div className="flex flex-col gap-2.5 md:pointer-events-none">
      {expandedCard !== null ? (
        <section
          id="monitoring-dock-detail-panel"
          aria-label={MONITORING_DOCK_CARD_TITLES[expandedCard]}
          className={`cuak-liquid-glass ${DOCK_GLASS_TONE_CLASS[cardTones[expandedCard]]} flex max-h-[50dvh] flex-col overflow-hidden rounded-2xl border-0 md:pointer-events-auto md:max-h-[46dvh]`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/60 bg-white/35 px-4 py-2.5">
            <h2 className="text-sm font-bold text-navy">
              {MONITORING_DOCK_CARD_TITLES[expandedCard]}
            </h2>
            <button
              type="button"
              onClick={() => setExpandedCard(null)}
              className="cuak-liquid-btn inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold text-navy hover:text-primary-strong"
            >
              <CloseXIcon className="h-3.5 w-3.5" />
              <span>Tutup</span>
            </button>
          </div>

          <div className="cuak-dock-card cuak-scroll overflow-y-auto">
            {expandedCard === "location" ? (
              <MyLocationPanel
                checkedLocation={locationCheck.checkedLocation}
                exposure={locationCheck.exposure}
                statusMeta={locationCheck.statusMeta}
                isChecking={locationCheck.isChecking}
                outOfBoundsError={locationCheck.outOfBoundsError}
                volcanoes={magma.volcanoes}
                earthquakes={magma.earthquakes}
                magmaLoading={magma.isLoading}
                volcanoFeedStatus={magma.metaMap.volcanoes.sourceStatus}
                earthquakeFeedStatus={magma.metaMap.earthquakes.sourceStatus}
                onClear={locationCheck.clearLocationCheck}
                onSelectVolcano={(code) => {
                  void magma.loadVolcanoDetail(code);
                }}
                onSetRadiusCenter={onSetRadiusCenter}
              />
            ) : null}

            {expandedCard === "volcano" ? (
              <VolcanoDetailCard
                selectedVolcano={selectedVolcano}
                detail={magma.volcanoDetail}
                loading={magma.volcanoDetailLoading}
                meta={magma.volcanoDetailMeta}
                onRetry={(code) => {
                  void magma.loadVolcanoDetail(code, { force: true });
                }}
              />
            ) : null}

            {expandedCard === "member" ? (
              <HazardInspectorPanel
                sectionMode="member"
                selectedMember={selectedMember}
                selectedEarthquake={selectedEarthquake}
                selectedHazard={selectedHazard}
                scopedHazards={scopedHazards}
                parentFamily={parentFamily}
                showHazardLayer={showHazardLayer}
                showMemberLayer={showMemberLayer}
                volcanoCount={magma.volcanoes.length}
                earthquakeCount={magma.earthquakes.length}
                magmaStatus={magma.combinedStatus}
                enabledWmsLayers={enabledWmsLayers}
                wmsStatusMap={wmsStatusMap}
                wmsCheckedAt={wmsCheckedAt}
                onToggleWmsLayer={onToggleWmsLayer}
                onRetryWmsLayer={onRetryWmsLayer}
                onToggleHazardLayer={onToggleHazardLayer}
                onToggleMemberLayer={onToggleMemberLayer}
                onSelectHazard={onSelectHazard}
                onClearEarthquake={() => magma.setSelectedEarthquakeId(null)}
              />
            ) : null}
          </div>
        </section>
      ) : null}

      <MonitoringDockSummaryGrid
        expandedCard={expandedCard}
        tones={cardTones}
        onToggleCard={handleToggleCard}
        magma={magma}
        locationCheck={locationCheck}
        uniqueFilteredCount={uniqueFilteredCount}
        selectedMember={selectedMember}
        selectedVolcano={selectedVolcano}
        selectedEarthquake={selectedEarthquake}
      />
    </div>
  );
}
