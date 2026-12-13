"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConsole } from "@/features/console/ConsoleContext";
import { HazardMapLegend } from "@/features/monitoring/HazardMapLegend";
import { MonitoringBottomDock } from "@/features/monitoring/MonitoringBottomDock";
import { filterNonDuplicateScopedHazards } from "@/features/monitoring/regionBoundaryHelpers";
import {
  MonitoringRightPanel,
  type MonitoringPanelTab,
} from "@/features/monitoring/MonitoringRightPanel";
import { useMagmaData } from "@/features/monitoring/hooks/useMagmaData";
import { useMyLocationCheck } from "@/features/monitoring/hooks/useMyLocationCheck";
import type { BasemapId } from "@/features/monitoring/mapBasemaps";
import {
  calculateMemberHazardDistances,
  formatDistanceKm,
  isValidCoordinatePair,
} from "@/lib/geo/distanceCalc";
import { VSI_WMS_CATALOG } from "@/lib/geo/wmsConfig";
import type { WmsLayerLoadState } from "@/types/cuak";

const DynamicHazardMapCanvas = dynamic(
  () =>
    import("@/features/monitoring/HazardMapCanvas").then(
      (mod) => mod.HazardMapCanvas
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[340px] w-full animate-pulse items-center justify-center bg-surface p-6 text-sm text-muted">
        Memuat kanvas peta interaktif &amp; layer geohazard VSI...
      </div>
    ),
  }
);

const DEFAULT_WMS_LAYERS = VSI_WMS_CATALOG.filter((l) => l.defaultEnabled).map(
  (l) => l.qualifiedName
);

export function MonitoringView() {
  const {
    filter,
    allowedRegions,
    updateRadiusFilter,
    resetRegionFilter,
    refreshTick,
    uniqueFilteredMembers,
    scopedFamilies,
    scopedHazards,
    dataSource,
    isLoading,
    isRefreshing,
    error,
    isStale,
    refreshData,
    setMapViewport,
  } = useConsole();

  const magma = useMagmaData(refreshTick);
  const locationCheck = useMyLocationCheck();
  const viewportTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (viewportTimerRef.current !== null) window.clearTimeout(viewportTimerRef.current);
      setMapViewport(null);
    };
  }, [setMapViewport]);

  const handleViewportChange = useCallback(
    (bbox: string, zoom: number) => {
      if (dataSource !== "live") return;
      if (viewportTimerRef.current !== null) window.clearTimeout(viewportTimerRef.current);
      viewportTimerRef.current = window.setTimeout(() => setMapViewport(bbox, zoom), 350);
    },
    [dataSource, setMapViewport]
  );

  const [basemapId, setBasemapId] = useState<BasemapId>("carto");
  const [panelOpen, setPanelOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<MonitoringPanelTab>("layer");
  const [showHazardLayer, setShowHazardLayer] = useState(true);
  const [showMemberLayer, setShowMemberLayer] = useState(true);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [selectedHazardId, setSelectedHazardId] = useState<string | null>(null);
  const [enabledWmsLayers, setEnabledWmsLayers] = useState<string[]>(DEFAULT_WMS_LAYERS);
  const [wmsStatusMap, setWmsStatusMap] = useState<Record<string, WmsLayerLoadState>>({});
  const [wmsRetryTokens, setWmsRetryTokens] = useState<Record<string, number>>({});
  const [wmsCheckedAt, setWmsCheckedAt] = useState<string | null>(null);
  const [basemapError, setBasemapError] = useState(false);

  const handleWmsStatusChange = useCallback((layerId: string, state: WmsLayerLoadState) => {
    setWmsStatusMap((prev) => ({ ...prev, [layerId]: state }));
    setWmsCheckedAt(new Date().toISOString());
  }, []);

  const handleToggleWmsLayer = useCallback((layerId: string) => {
    setEnabledWmsLayers((prev) =>
      prev.includes(layerId) ? prev.filter((id) => id !== layerId) : [...prev, layerId]
    );
  }, []);

  const handleRetryWmsLayer = useCallback((layerId: string) => {
    setWmsStatusMap((prev) => ({ ...prev, [layerId]: "loading" }));
    setWmsCheckedAt(new Date().toISOString());
    setEnabledWmsLayers((prev) => (prev.includes(layerId) ? prev : [...prev, layerId]));
    setWmsRetryTokens((prev) => ({ ...prev, [layerId]: (prev[layerId] ?? 0) + 1 }));
  }, []);

  const handleSetRadiusCenter = useCallback(
    (lat: number, lng: number) => updateRadiusFilter({ useRadiusFilter: true, radiusCenterLat: lat, radiusCenterLng: lng }),
    [updateRadiusFilter]
  );

  const visibleScopedHazards = useMemo(
    () => filterNonDuplicateScopedHazards(scopedHazards, magma.volcanoes, magma.earthquakes),
    [scopedHazards, magma.volcanoes, magma.earthquakes]
  );

  const selectedHazard =
    visibleScopedHazards.find((h) => h.id === selectedHazardId) ??
    visibleScopedHazards[0] ??
    null;

  const memberDistances = useMemo(
    () =>
      calculateMemberHazardDistances(uniqueFilteredMembers, scopedHazards, {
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
      uniqueFilteredMembers,
      scopedHazards,
      selectedHazard?.id,
      filter.useRadiusFilter,
      filter.radiusCenterLat,
      filter.radiusCenterLng,
    ]
  );

  const selectedMember = useMemo(
    () =>
      uniqueFilteredMembers.find((m) => m.id === selectedMemberId) ?? null,
    [uniqueFilteredMembers, selectedMemberId]
  );

  const distanceLine = useMemo(() => {
    if (!selectedMember) return null;
    const activeRow =
      memberDistances.find((row) => row.memberId === selectedMember.id) ?? null;
    if (
      !activeRow ||
      !activeRow.hasCoordinates ||
      activeRow.distanceToTargetKm === null
    ) {
      return null;
    }

    const hazardObj = scopedHazards.find(
      (h) => h.id === activeRow.targetHazardId
    );
    if (
      !hazardObj ||
      !isValidCoordinatePair(
        selectedMember.location.latitude,
        selectedMember.location.longitude
      ) ||
      !isValidCoordinatePair(hazardObj.latitude, hazardObj.longitude)
    ) {
      return null;
    }

    return {
      fromLat: selectedMember.location.latitude as number,
      fromLng: selectedMember.location.longitude as number,
      toLat: hazardObj.latitude,
      toLng: hazardObj.longitude,
      label: formatDistanceKm(activeRow.distanceToTargetKm),
    };
  }, [memberDistances, selectedMember, scopedHazards]);

  const selectedVolcano = useMemo(
    () =>
      magma.selectedVolcanoCode
        ? (magma.volcanoes.find((v) => v.code === magma.selectedVolcanoCode) ??
          null)
        : null,
    [magma.volcanoes, magma.selectedVolcanoCode]
  );

  const selectedEarthquake = useMemo(
    () =>
      magma.selectedEarthquakeId
        ? (magma.earthquakes.find(
            (eq) => eq.id === magma.selectedEarthquakeId
          ) ?? null)
        : null,
    [magma.earthquakes, magma.selectedEarthquakeId]
  );

  const hasUnavailableWms = enabledWmsLayers.some(
    (id) => wmsStatusMap[id] === "unavailable"
  );

  const parentFamily = selectedMember
    ? (scopedFamilies.find((entry) =>
        entry.circle.memberIds.includes(selectedMember.id)
      )?.circle ?? null)
    : null;

  const unlocatedCount = uniqueFilteredMembers.filter(
    (m) =>
      m.location.latitude === null ||
      m.location.longitude === null ||
      m.location.freshness === "unavailable"
  ).length;

  const magmaUnavailable = magma.combinedStatus.allUnavailable;
  const hasRegionBoundaries = allowedRegions.some(
    (r) => Boolean(r.boundary) || r.kecamatan.some((k) => Boolean(k.boundary))
  );
  const isLocalReferenceFallback = magma.volcanoes.length === 0;

  return (
    <div className="flex min-h-0 w-full flex-col bg-canvas md:relative md:h-full md:overflow-hidden">
      <div className="relative flex h-[54dvh] min-h-[340px] w-full min-w-0 flex-col overflow-hidden md:h-full md:flex-1">
        <DynamicHazardMapCanvas
          fullBleed
          hideBasemapSwitcher
          basemapId={basemapId}
          onBasemapChange={setBasemapId}
          members={uniqueFilteredMembers}
          hazards={scopedHazards}
          filter={filter}
          allowedRegions={allowedRegions}
          magmaUnavailable={magmaUnavailable}
          showHazardLayer={showHazardLayer}
          showMemberLayer={showMemberLayer}
          enabledWmsLayers={enabledWmsLayers}
          wmsRetryTokens={wmsRetryTokens}
          selectedMemberId={selectedMember?.id ?? null}
          selectedHazardId={selectedHazard?.id ?? null}
          volcanoes={magma.volcanoes}
          earthquakes={magma.earthquakes}
          selectedVolcanoCode={magma.selectedVolcanoCode}
          selectedEarthquakeId={magma.selectedEarthquakeId}
          checkedLocation={locationCheck.checkedLocation}
          distanceLine={distanceLine}
          onWmsStatusChange={handleWmsStatusChange}
          onBasemapError={setBasemapError}
          onSelectMember={(id) => {
            setSelectedMemberId(id);
          }}
          onSelectHazard={(id) => {
            setSelectedHazardId(id);
            const h = scopedHazards.find((item) => item.id === id);
            if (h && filter.useRadiusFilter) {
              updateRadiusFilter({
                radiusCenterLat: h.latitude,
                radiusCenterLng: h.longitude,
              });
            }
          }}
          onSelectVolcano={(code) => {
            void magma.loadVolcanoDetail(code);
          }}
          onSelectEarthquake={(id) => {
            magma.setSelectedEarthquakeId(id);
          }}
          onMapClick={(lat, lng) => {
            void locationCheck.checkCoordinates(lat, lng);
          }}
          onViewportChange={handleViewportChange}
        />

        {dataSource === "live" && (isLoading || error || isStale) ? (
          <div
            role={error ? "alert" : "status"}
            className={`cuak-glass-pill pointer-events-auto absolute top-20 left-3 z-[460] flex max-w-sm items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-ink ${
              error ? "border border-status-warn/40" : ""
            }`}
          >
            <span className={error ? "font-semibold text-status-sos" : "font-medium text-navy"}>
              {isLoading
                ? "Memuat data operator..."
                : isStale
                  ? `Data terakhir (${error ?? "gagal menyegarkan"})`
                  : error}
            </span>
            {error ? (
              <button
                type="button"
                disabled={isRefreshing}
                onClick={refreshData}
                className="cuak-liquid-btn shrink-0 px-2.5 py-1 text-[11px] font-semibold text-navy"
              >
                Muat Ulang
              </button>
            ) : null}
          </div>
        ) : null}

        {!panelOpen ? (
          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            className="cuak-liquid-btn absolute top-3 right-3 z-[460] min-h-11 px-4 text-xs font-semibold text-navy hover:text-primary-strong"
          >
            Buka Panel
          </button>
        ) : null}
      </div>

      <div
        className={`flex shrink-0 flex-col gap-2.5 p-2.5 md:pointer-events-none md:absolute md:bottom-3 md:left-3 md:z-[450] md:gap-2 md:p-0 ${
          panelOpen
            ? "md:right-[344px] xl:right-[374px] 2xl:right-[394px]"
            : "md:right-3"
        }`}
      >
        <HazardMapLegend
          floating
          showScopedHazardLegend={showHazardLayer && visibleScopedHazards.length > 0}
          hasRegionBoundaries={hasRegionBoundaries}
        />

        <MonitoringBottomDock
          magma={magma}
          locationCheck={locationCheck}
          uniqueFilteredCount={uniqueFilteredMembers.length}
          selectedMember={selectedMember}
          selectedHazard={selectedHazard}
          scopedHazards={visibleScopedHazards}
          parentFamily={parentFamily}
          selectedVolcano={selectedVolcano}
          selectedEarthquake={selectedEarthquake}
          showHazardLayer={showHazardLayer}
          showMemberLayer={showMemberLayer}
          enabledWmsLayers={enabledWmsLayers}
          wmsStatusMap={wmsStatusMap}
          wmsCheckedAt={wmsCheckedAt}
          onToggleWmsLayer={handleToggleWmsLayer}
          onRetryWmsLayer={handleRetryWmsLayer}
          onToggleHazardLayer={setShowHazardLayer}
          onToggleMemberLayer={setShowMemberLayer}
          onSelectHazard={(id) => setSelectedHazardId(id)}
          onSetRadiusCenter={handleSetRadiusCenter}
        />
      </div>

      {panelOpen ? (
        <MonitoringRightPanel
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          onClose={() => setPanelOpen(false)}
          basemapId={basemapId}
          onBasemapChange={setBasemapId}
          magma={magma}
          filter={filter}
          onUpdateRadiusFilter={updateRadiusFilter}
          onResetRegionFilter={resetRegionFilter}
          uniqueFilteredCount={uniqueFilteredMembers.length}
          unlocatedCount={unlocatedCount}
          memberDistances={memberDistances}
          selectedMember={selectedMember}
          selectedHazard={selectedHazard}
          scopedHazards={visibleScopedHazards}
          showHazardLayer={showHazardLayer}
          showMemberLayer={showMemberLayer}
          enabledWmsLayers={enabledWmsLayers}
          wmsStatusMap={wmsStatusMap}
          wmsCheckedAt={wmsCheckedAt}
          hasUnavailableWms={hasUnavailableWms}
          basemapError={basemapError}
          isLocalReferenceFallback={isLocalReferenceFallback}
          onToggleWmsLayer={handleToggleWmsLayer}
          onRetryWmsLayer={handleRetryWmsLayer}
          onToggleHazardLayer={setShowHazardLayer}
          onToggleMemberLayer={setShowMemberLayer}
          onSelectMember={(id) => setSelectedMemberId(id)}
          onSelectHazard={(id) => setSelectedHazardId(id)}
        />
      ) : null}
    </div>
  );
}
