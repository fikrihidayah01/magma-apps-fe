import L from "leaflet";
import { getBasemapConfig, type BasemapId } from "@/features/monitoring/mapBasemaps";
import { isValidCoordinatePair } from "@/lib/geo/distanceCalc";
import type { MemberCluster } from "@/lib/geo/memberCluster";
import {
  CARTO_MIN_ZOOM,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  VSI_WMS_ENDPOINT,
  buildVsiWmsTileOptions,
  getVsiWmsLayerSpec,
  isValidWorkspaceQualifiedLayer,
} from "@/lib/geo/wmsConfig";
import type { WmsLayerLoadState } from "@/types/cuak";
import { collectScopeFitPoints, getRegionCenterPoint } from "./regionCenterHelpers";

export { collectScopeFitPoints, getRegionCenterPoint };

export function fitPointsToMap(
  map: L.Map,
  points: readonly [number, number][],
  options: { compact: boolean; hasKecamatanFilter: boolean }
): void {
  if (points.length >= 2) {
    map.fitBounds(L.latLngBounds(points as [number, number][]), {
      padding: options.compact ? [24, 24] : [40, 40],
      maxZoom: 13,
    });
  } else if (points.length === 1) {
    map.setView(points[0], options.hasKecamatanFilter ? 12 : 11);
  } else {
    map.setView([DEFAULT_MAP_CENTER[0], DEFAULT_MAP_CENTER[1]], DEFAULT_MAP_ZOOM);
  }
}

export function createBasemapTileLayer(
  map: L.Map,
  basemapId: BasemapId,
  handlers: { onLoad: () => void; onError: () => void }
): L.TileLayer {
  const config = getBasemapConfig(basemapId);
  const layer = L.tileLayer(config.url, {
    minZoom: CARTO_MIN_ZOOM,
    maxZoom: config.maxZoom,
    attribution: config.attribution,
    ...(config.subdomains ? { subdomains: config.subdomains } : {}),
  });
  layer.on("tileload", handlers.onLoad);
  layer.on("tileerror", handlers.onError);
  layer.addTo(map);
  if (map.getZoom() > config.maxZoom) {
    map.setZoom(config.maxZoom);
  }
  return layer;
}

export function zoomMapToCluster(map: L.Map, cluster: MemberCluster): void {
  const coords = cluster.members
    .filter((m) => isValidCoordinatePair(m.location.latitude, m.location.longitude))
    .map(
      (m) =>
        [m.location.latitude as number, m.location.longitude as number] as [
          number,
          number,
        ]
    );
  if (coords.length >= 2) {
    map.fitBounds(L.latLngBounds(coords), { padding: [48, 48], maxZoom: 12 });
    if (map.getZoom() <= 8) {
      map.setView([cluster.latitude, cluster.longitude], 10);
    }
    return;
  }
  map.setView([cluster.latitude, cluster.longitude], Math.max(map.getZoom() + 3, 10));
}

export interface WmsTrackerEntry {
  layer: L.TileLayer.WMS;
  status: WmsLayerLoadState;
  hasLoadedOnce: boolean;
  consecutiveErrorCount: number;
  retryToken: number;
}

export function clearWmsRegistry(
  map: L.Map,
  registry: Map<string, WmsTrackerEntry>
): void {
  for (const entry of registry.values()) {
    map.removeLayer(entry.layer);
    entry.layer.off("loading").off("tileload").off("tileerror");
  }
  registry.clear();
}

export function syncWmsRegistryLayers(
  map: L.Map,
  registry: Map<string, WmsTrackerEntry>,
  enabledWmsLayers: readonly string[],
  wmsRetryTokens: Readonly<Record<string, number>>,
  onStatusChange?: (layerId: string, state: WmsLayerLoadState) => void
): void {
  const desiredIds = Array.from(new Set(enabledWmsLayers)).filter(
    (id) => isValidWorkspaceQualifiedLayer(id) && getVsiWmsLayerSpec(id) !== null
  );

  for (const [existingId, entry] of registry.entries()) {
    const requestedToken = wmsRetryTokens[existingId] ?? 0;
    const shouldRemove =
      !desiredIds.includes(existingId) || entry.retryToken !== requestedToken;

    if (shouldRemove) {
      map.removeLayer(entry.layer);
      entry.layer.off("loading").off("tileload").off("tileerror");
      registry.delete(existingId);
      if (!desiredIds.includes(existingId)) {
        onStatusChange?.(existingId, "idle");
      }
    }
  }

  for (const layerId of desiredIds) {
    if (registry.has(layerId)) continue;

    const retryToken = wmsRetryTokens[layerId] ?? 0;
    const wmsLayer = L.tileLayer.wms(
      VSI_WMS_ENDPOINT,
      buildVsiWmsTileOptions(layerId)
    );
    const tracker: WmsTrackerEntry = {
      layer: wmsLayer,
      status: "loading",
      hasLoadedOnce: false,
      consecutiveErrorCount: 0,
      retryToken,
    };

    const updateStatus = (next: WmsLayerLoadState) => {
      if (tracker.status !== next) {
        tracker.status = next;
        onStatusChange?.(layerId, next);
      }
    };

    onStatusChange?.(layerId, "loading");

    wmsLayer.on("loading", () => {
      if (tracker.status === "idle") {
        updateStatus("loading");
      }
    });
    wmsLayer.on("tileload", () => {
      tracker.hasLoadedOnce = true;
      tracker.consecutiveErrorCount = 0;
      updateStatus("ready");
    });
    wmsLayer.on("tileerror", () => {
      tracker.consecutiveErrorCount += 1;
      if (tracker.consecutiveErrorCount >= 3) {
        updateStatus("unavailable");
      }
    });

    registry.set(layerId, tracker);
    wmsLayer.addTo(map);
  }
}
