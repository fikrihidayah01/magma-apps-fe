"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapBasemapSwitcher } from "@/features/monitoring/MapBasemapSwitcher";
import type { BasemapId } from "@/features/monitoring/mapBasemaps";
import { findNearestEarthquake, findNearestVolcano } from "@/lib/geo/nearestHazard";
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM } from "@/lib/geo/wmsConfig";
import type { HazardMapCanvasProps } from "@/types/cuak";
import { HazardMapHeader } from "./HazardMapHeader";
import { HazardMapLegend } from "./HazardMapLegend";
import { syncDistanceGroup, syncHazardGroup, syncMemberGroup, syncSelectionGroup } from "./leafletDomHelpers";
import { syncCheckedLocationGroup, syncEarthquakeGroup, syncRealVolcanoGroup } from "./magmaDomHelpers";
import { filterNonDuplicateScopedHazards, syncRegionBoundaryGroup } from "./regionBoundaryHelpers";
import { clearWmsRegistry, collectScopeFitPoints, createBasemapTileLayer, fitPointsToMap, syncWmsRegistryLayers, zoomMapToCluster, type WmsTrackerEntry } from "./wmsLayerHelpers";

interface VectorGroups {
  regionBoundary: L.LayerGroup;
  realVolcano: L.LayerGroup;
  realEarthquake: L.LayerGroup;
  checkedLocation: L.LayerGroup;
  hazard: L.LayerGroup;
  member: L.LayerGroup;
  selection: L.LayerGroup;
  distance: L.LayerGroup;
}

export function HazardMapCanvas({
  members,
  hazards,
  filter,
  allowedRegions = [],
  showHazardLayer,
  showMemberLayer,
  enabledWmsLayers,
  selectedMemberId,
  selectedHazardId,
  distanceLine = null,
  heightClassName = "h-112",
  compact = false,
  fullBleed = false,
  basemapId: controlledBasemapId,
  onBasemapChange,
  hideBasemapSwitcher = false,
  volcanoes = [],
  earthquakes = [],
  selectedVolcanoCode = null,
  selectedEarthquakeId = null,
  checkedLocation = null,
  wmsRetryTokens = {},
  onWmsStatusChange,
  onBasemapError,
  onSelectMember,
  onSelectHazard,
  onSelectVolcano,
  onSelectEarthquake,
  onMapClick,
  onViewportChange,
}: HazardMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const basemapLayerRef = useRef<L.TileLayer | null>(null);
  const groupsRef = useRef<VectorGroups | null>(null);
  const wmsRegistryRef = useRef<Map<string, WmsTrackerEntry>>(new Map());
  const lastFittedScopeRef = useRef<string | null>(null);
  const basemapLoadedRef = useRef(false);
  const basemapErrorsRef = useRef(0);

  const callbacksRef = useRef({
    onSelectMember,
    onSelectHazard,
    onSelectVolcano,
    onSelectEarthquake,
    onMapClick,
    onWmsStatusChange,
    onBasemapError,
    onViewportChange,
  });

  const [internalBasemapId, setInternalBasemapId] = useState<BasemapId>("carto");
  const [zoomLevel, setZoomLevel] = useState<number>(DEFAULT_MAP_ZOOM);
  const [basemapOffline, setBasemapOffline] = useState(false);

  const activeBasemapId = controlledBasemapId ?? internalBasemapId;

  useEffect(() => {
    callbacksRef.current = {
      onSelectMember,
      onSelectHazard,
      onSelectVolcano,
      onSelectEarthquake,
      onMapClick,
      onWmsStatusChange,
      onBasemapError,
      onViewportChange,
    };
  });

  const nearestVolcano = useMemo(
    () => (checkedLocation ? findNearestVolcano(checkedLocation.lat, checkedLocation.lng, volcanoes) : null),
    [checkedLocation, volcanoes]
  );

  const nearestEarthquake = useMemo(
    () => (checkedLocation ? findNearestEarthquake(checkedLocation.lat, checkedLocation.lng, earthquakes) : null),
    [checkedLocation, earthquakes]
  );

  const visibleScopedHazards = useMemo(
    () => filterNonDuplicateScopedHazards(hazards, volcanoes, earthquakes),
    [hazards, volcanoes, earthquakes]
  );
  const hasVisibleScopedHazards = showHazardLayer && visibleScopedHazards.length > 0;
  const hasRegionBoundaries = useMemo(
    () =>
      allowedRegions.some(
        (r) => Boolean(r.boundary) || r.kecamatan.some((k) => Boolean(k.boundary))
      ),
    [allowedRegions]
  );

  const handleBasemapChange = useCallback(
    (nextId: BasemapId) => {
      basemapLoadedRef.current = false;
      basemapErrorsRef.current = 0;
      setBasemapOffline(false);
      callbacksRef.current.onBasemapError?.(false);
      if (onBasemapChange) {
        onBasemapChange(nextId);
      } else {
        setInternalBasemapId(nextId);
      }
    },
    [onBasemapChange]
  );

  const fitMapToCurrentScope = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const points = collectScopeFitPoints({
      members,
      hazards: visibleScopedHazards,
      filter,
      showScopedHazards: showHazardLayer,
      allowedRegions,
    });
    fitPointsToMap(map, points, {
      compact,
      hasKecamatanFilter: filter.kecamatanId !== "all",
    });
  }, [members, visibleScopedHazards, allowedRegions, showHazardLayer, filter, compact]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: true,
      doubleClickZoom: true,
      touchZoom: true,
      boxZoom: true,
      dragging: true,
      center: [DEFAULT_MAP_CENTER[0], DEFAULT_MAP_CENTER[1]],
      zoom: DEFAULT_MAP_ZOOM,
      zoomAnimation: !prefersReducedMotion,
      fadeAnimation: !prefersReducedMotion,
      markerZoomAnimation: !prefersReducedMotion,
    });
    mapRef.current = map;

    groupsRef.current = {
      regionBoundary: L.layerGroup().addTo(map),
      realVolcano: L.layerGroup().addTo(map),
      realEarthquake: L.layerGroup().addTo(map),
      checkedLocation: L.layerGroup().addTo(map),
      hazard: L.layerGroup().addTo(map),
      member: L.layerGroup().addTo(map),
      selection: L.layerGroup().addTo(map),
      distance: L.layerGroup().addTo(map),
    };

    map.on("zoomend", () => setZoomLevel(map.getZoom()));
    map.on("moveend", () => {
      const b = map.getBounds();
      const bbox = `${b.getWest().toFixed(5)},${b.getSouth().toFixed(5)},${b.getEast().toFixed(5)},${b.getNorth().toFixed(5)}`;
      callbacksRef.current.onViewportChange?.(bbox, map.getZoom());
    });
    map.on("click", (event: L.LeafletMouseEvent) => {
      callbacksRef.current.onMapClick?.(event.latlng.lat, event.latlng.lng);
    });

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => map.invalidateSize({ animate: false }))
        : null;
    resizeObserver?.observe(containerRef.current);

    const wmsRegistry = wmsRegistryRef.current;
    return () => {
      resizeObserver?.disconnect();
      if (basemapLayerRef.current) {
        map.removeLayer(basemapLayerRef.current);
        basemapLayerRef.current.off("tileload").off("tileerror");
        basemapLayerRef.current = null;
      }
      clearWmsRegistry(map, wmsRegistry);
      map.remove();
      mapRef.current = null;
      groupsRef.current = null;
      lastFittedScopeRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    basemapLoadedRef.current = false;
    basemapErrorsRef.current = 0;

    if (basemapLayerRef.current) {
      map.removeLayer(basemapLayerRef.current);
      basemapLayerRef.current.off("tileload").off("tileerror");
      basemapLayerRef.current = null;
    }

    const basemap = createBasemapTileLayer(map, activeBasemapId, {
      onLoad: () => {
        basemapLoadedRef.current = true;
        basemapErrorsRef.current = 0;
        setBasemapOffline(false);
        callbacksRef.current.onBasemapError?.(false);
      },
      onError: () => {
        basemapErrorsRef.current += 1;
        if (!basemapLoadedRef.current || basemapErrorsRef.current >= 3) {
          setBasemapOffline(true);
          callbacksRef.current.onBasemapError?.(true);
        }
      },
    });
    basemapLayerRef.current = basemap;

    return () => {
      if (mapRef.current && basemapLayerRef.current === basemap) {
        map.removeLayer(basemap);
        basemapLayerRef.current = null;
      }
      basemap.off("tileload").off("tileerror");
    };
  }, [activeBasemapId]);

  const regionScopeKey = allowedRegions
    .map(
      (region) =>
        `${region.id}:${region.boundary ? 1 : 0}:${region.kecamatan.filter((k) => Boolean(k.boundary)).length}`
    )
    .join(",");
  const scopeKey = `${filter.kabupatenId}|${filter.kecamatanId}|${filter.useRadiusFilter}|${regionScopeKey}`;
  useEffect(() => {
    if (lastFittedScopeRef.current !== scopeKey) {
      lastFittedScopeRef.current = scopeKey;
      fitMapToCurrentScope();
    }
  }, [scopeKey, fitMapToCurrentScope]);

  useEffect(() => {
    const group = groupsRef.current?.regionBoundary;
    if (group) {
      syncRegionBoundaryGroup(L, group, allowedRegions, filter);
    }
  }, [allowedRegions, filter]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncWmsRegistryLayers(map, wmsRegistryRef.current, enabledWmsLayers, wmsRetryTokens, (layerId, state) =>
      callbacksRef.current.onWmsStatusChange?.(layerId, state)
    );
  }, [enabledWmsLayers, wmsRetryTokens]);

  useEffect(() => {
    const group = groupsRef.current?.realVolcano;
    if (group) {
      syncRealVolcanoGroup(group, volcanoes, selectedVolcanoCode, showHazardLayer, (code) =>
        callbacksRef.current.onSelectVolcano?.(code)
      );
    }
  }, [volcanoes, selectedVolcanoCode, showHazardLayer]);

  useEffect(() => {
    const group = groupsRef.current?.realEarthquake;
    if (group) {
      syncEarthquakeGroup(group, earthquakes, selectedEarthquakeId, showHazardLayer, (id) =>
        callbacksRef.current.onSelectEarthquake?.(id)
      );
    }
  }, [earthquakes, selectedEarthquakeId, showHazardLayer]);

  useEffect(() => {
    const group = groupsRef.current?.checkedLocation;
    if (group) syncCheckedLocationGroup(group, checkedLocation, nearestVolcano, nearestEarthquake);
  }, [checkedLocation, nearestVolcano, nearestEarthquake]);

  useEffect(() => {
    const group = groupsRef.current?.hazard;
    if (group) {
      syncHazardGroup(group, visibleScopedHazards, selectedHazardId, showHazardLayer, (id) =>
        callbacksRef.current.onSelectHazard(id)
      );
    }
  }, [visibleScopedHazards, showHazardLayer, selectedHazardId]);

  useEffect(() => {
    const group = groupsRef.current?.member;
    if (!group) return;
    syncMemberGroup(group, members, selectedMemberId, showMemberLayer, zoomLevel,
      (id) => callbacksRef.current.onSelectMember(id),
      (cluster) => {
        if (mapRef.current) zoomMapToCluster(mapRef.current, cluster);
      }
    );
  }, [members, showMemberLayer, selectedMemberId, zoomLevel]);

  useEffect(() => {
    const group = groupsRef.current?.selection;
    if (group) syncSelectionGroup(group, filter);
  }, [filter]);

  useEffect(() => {
    const group = groupsRef.current?.distance;
    if (group) syncDistanceGroup(group, distanceLine);
  }, [distanceLine]);

  return (
    <div className={fullBleed ? "cuak-leaflet-shell relative flex h-full min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden bg-canvas" : "cuak-leaflet-shell flex h-full flex-col overflow-hidden rounded-lg border border-border bg-surface"}>
      {!compact ? (
        <HazardMapHeader
          compact={compact}
          zoomLevel={zoomLevel}
          floating={fullBleed}
          onZoomOut={() => mapRef.current?.zoomOut()}
          onZoomIn={() => mapRef.current?.zoomIn()}
          onReset={fitMapToCurrentScope}
        />
      ) : null}

      <div className={fullBleed ? "relative min-h-[220px] w-full flex-1 bg-canvas" : `relative min-h-[220px] w-full flex-1 bg-canvas ${heightClassName}`}>
        <div className="absolute inset-0">
          <div ref={containerRef} role="region" aria-label="Peta interaktif MAGMA Indonesia, layer geohazard VSI WMS, dan inspeksi lokasi" className="h-full w-full" />
        </div>

        {!compact && !hideBasemapSwitcher ? (
          <div className="pointer-events-none absolute right-3 bottom-8 z-[450]">
            <MapBasemapSwitcher value={activeBasemapId} onChange={handleBasemapChange} menuPlacement="up" className="w-52" />
          </div>
        ) : null}

        {basemapOffline ? (
          <div
            role="status"
            className={`pointer-events-auto absolute left-3 z-[500] max-w-sm rounded-xl px-3 py-2 text-xs text-ink ${fullBleed ? "cuak-glass-pill top-20" : "top-3 border border-status-warn/40 bg-surface shadow-sm"}`}
          >
            <p className="font-bold text-status-warn">Tile basemap sedang tidak tersedia</p>
            <p className="mt-0.5 text-[11px] text-muted">Data titik MAGMA dan inspeksi koordinat tetap dapat digunakan.</p>
          </div>
        ) : null}
      </div>

      {!fullBleed ? (
        <HazardMapLegend
          compact={compact}
          showScopedHazardLegend={hasVisibleScopedHazards}
          hasRegionBoundaries={hasRegionBoundaries}
        />
      ) : null}
    </div>
  );
}
