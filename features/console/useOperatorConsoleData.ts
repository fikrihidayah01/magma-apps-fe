"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildSimulationConsoleSnapshot,
  detectSimulationSourceMode,
  mergeConsoleBroadcastBatches,
  resolveEffectiveFilter,
  resolveOperatorDataSource,
  shouldApplyLoadAllMembers,
} from "@/features/console/consoleDataHelpers";
import { enrichMemberRegions, fetchOperatorFamilies, fetchOperatorFamilyDetail, toScopedFamilyView } from "@/features/families/services/operatorFamiliesService";
import { extractOperatorApiError, fetchOperatorDashboard, fetchOperatorHazardLayers, fetchOperatorMap, fetchOperatorRegions, isOperatorRequestAborted } from "@/features/monitoring/services/operatorMonitoringService";
import { getUniqueMembers } from "@/lib/geo/hazardMath";
import type { FamilyMemberRecord, KabupatenOption, MagmaHazardRecord, OperatorDashboardSnapshot, OperatorDataSourceMode, OperatorSession, RegionFilterState, ScopedFamilyView } from "@/types/cuak";

export {
  buildSimulationConsoleSnapshot,
  detectSimulationSourceMode,
  fetchOperatorFamilyDetail,
  mergeConsoleBroadcastBatches,
  resolveEffectiveFilter,
  resolveOperatorDataSource,
  shouldApplyLoadAllMembers,
};

export interface OperatorConsoleDataState {
  dataSource: OperatorDataSourceMode;
  effectiveFilter: RegionFilterState;
  allowedRegions: KabupatenOption[];
  scopedMembers: FamilyMemberRecord[];
  filteredMembers: FamilyMemberRecord[];
  uniqueFilteredMembers: FamilyMemberRecord[];
  scopedFamilies: ScopedFamilyView[];
  filteredFamilies: ScopedFamilyView[];
  scopedHazards: MagmaHazardRecord[];
  dashboardSummary: OperatorDashboardSnapshot | null;
  familiesCursor: string | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  isStale: boolean;
  lastUpdatedAt: string | null;
  loadMoreFamilies: () => Promise<void>;
  setMapViewport: (bbox: string | null, zoom?: number) => void;
}

interface LiveConsoleState {
  operatorId: string | null; regions: KabupatenOption[]; members: FamilyMemberRecord[];
  families: ScopedFamilyView[]; hazards: MagmaHazardRecord[];
  dashboardSummary: OperatorDashboardSnapshot | null; familiesCursor: string | null;
}

const EMPTY_LIVE_STATE: LiveConsoleState = {
  operatorId: null, regions: [], members: [], families: [], hazards: [], dashboardSummary: null, familiesCursor: null,
};

export function useOperatorConsoleData(
  operator: OperatorSession,
  filter: RegionFilterState,
  refreshTick: number,
  options: { hasCustomCenter?: boolean } = {}
): OperatorConsoleDataState {
  const hasCustomCenter = options.hasCustomCenter ?? true;
  const [simulationOperatorId, setSimulationOperatorId] = useState<string | null>(null);
  const dataSource = resolveOperatorDataSource(operator.isSimulated, simulationOperatorId === operator.id);

  const [liveState, setLiveState] = useState<LiveConsoleState>(EMPTY_LIVE_STATE);
  const scopedLiveState = liveState.operatorId === operator.id ? liveState : EMPTY_LIVE_STATE;
  const [isLoading, setIsLoading] = useState<boolean>(dataSource === "live");
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isStale, setIsStale] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [mapViewport, setMapViewportState] = useState<{ bbox: string; zoom: number } | null>(null);

  const hasLoadedRef = useRef<boolean>(false);
  const regionsRef = useRef<KabupatenOption[]>([]);
  const hasHazardLayersRef = useRef<boolean>(false);
  const scopeGenerationRef = useRef<number>(0);
  const mapGenerationRef = useRef<number>(0);
  const appliedMapGenerationRef = useRef<number>(0);
  const loadMoreControllerRef = useRef<AbortController | null>(null);

  const setMapViewport = useCallback((bbox: string | null, zoom = 12) => {
    setMapViewportState((prev) => {
      if (!bbox) return prev === null ? prev : null;
      const clampedZoom = Math.max(0, Math.min(24, Math.round(zoom)));
      return prev && prev.bbox === bbox && prev.zoom === clampedZoom ? prev : { bbox, zoom: clampedZoom };
    });
  }, []);

  const simulationData = useMemo(
    () => (dataSource === "simulation" ? buildSimulationConsoleSnapshot(operator.allowedKabupatenIds, filter, hasCustomCenter) : null),
    [dataSource, operator.allowedKabupatenIds, filter, hasCustomCenter]
  );

  const liveEffectiveFilter = useMemo(
    () => resolveEffectiveFilter(filter, scopedLiveState.regions, hasCustomCenter),
    [filter, scopedLiveState.regions, hasCustomCenter]
  );
  const effectiveFilter = simulationData ? simulationData.effectiveFilter : liveEffectiveFilter;

  const { kabupatenId, kecamatanId, useRadiusFilter } = effectiveFilter;
  const radiusKm = useRadiusFilter ? effectiveFilter.radiusKm : 8;
  const radiusCenterLat = useRadiusFilter ? effectiveFilter.radiusCenterLat : -8.133;
  const radiusCenterLng = useRadiusFilter ? effectiveFilter.radiusCenterLng : 112.978;
  const activeRequestFilter = useMemo<RegionFilterState>(
    () => ({ kabupatenId, kecamatanId, useRadiusFilter, radiusKm, radiusCenterLat, radiusCenterLng }),
    [kabupatenId, kecamatanId, useRadiusFilter, radiusKm, radiusCenterLat, radiusCenterLng]
  );

  const activeRequestFilterRef = useRef<RegionFilterState>(activeRequestFilter);
  const mapViewportRef = useRef<{ bbox: string; zoom: number } | null>(mapViewport);

  useEffect(() => {
    activeRequestFilterRef.current = activeRequestFilter;
  }, [activeRequestFilter]);

  useEffect(() => {
    mapViewportRef.current = mapViewport;
  }, [mapViewport]);

  useEffect(() => {
    if (dataSource !== "live") return;
    hasLoadedRef.current = false;
    regionsRef.current = [];
    hasHazardLayersRef.current = false;
    mapGenerationRef.current += 1;
    appliedMapGenerationRef.current = 0;
  }, [dataSource, operator.id]);

  useEffect(() => {
    if (dataSource !== "live") return;
    scopeGenerationRef.current += 1;
    loadMoreControllerRef.current?.abort();
    loadMoreControllerRef.current = null;

    const controller = new AbortController();
    const { signal } = controller;

    const loadAll = async () => {
      await Promise.resolve();
      if (signal.aborted) return;
      const mapGen = (mapGenerationRef.current += 1);
      setIsLoading(!hasLoadedRef.current);
      setIsRefreshing(hasLoadedRef.current);
      try {
        const viewport = mapViewportRef.current;
        const regionsPromise = regionsRef.current.length === 0 ? fetchOperatorRegions(signal) : Promise.resolve(null);
        const [regionsRes, dashboardRes, mapRes, familiesRes, hazardsRes] = await Promise.all([
          regionsPromise,
          fetchOperatorDashboard(activeRequestFilter, signal, regionsRef.current),
          fetchOperatorMap(
            activeRequestFilter,
            {
              bbox: viewport?.bbox,
              zoom: Math.max(viewport?.zoom ?? 12, 12),
              allowedRegions: regionsRef.current,
            },
            signal
          ),
          fetchOperatorFamilies(
            activeRequestFilter,
            { limit: 100, allowedRegions: regionsRef.current },
            signal
          ),
          fetchOperatorHazardLayers(signal),
        ]);
        if (signal.aborted) return;
        if (detectSimulationSourceMode([regionsRes, dashboardRes, mapRes, familiesRes, hazardsRes])) {
          setSimulationOperatorId(operator.id);
          return;
        }

        const nextRegions = regionsRes && regionsRes.regions.length > 0 ? regionsRes.regions : regionsRef.current.length > 0 ? regionsRef.current : mapRes.regions;
        if (nextRegions.length > 0) regionsRef.current = nextRegions;
        hasHazardLayersRef.current = hazardsRes.hazards.length > 0;

        setLiveState((prev) => {
          const sameOperator = prev.operatorId === operator.id;
          const applyMap = shouldApplyLoadAllMembers({
            mapGen,
            currentMapGen: mapGenerationRef.current,
            appliedMapGen: appliedMapGenerationRef.current,
            sameOperator,
            existingMemberCount: prev.members.length,
          });
          if (applyMap) {
            appliedMapGenerationRef.current = mapGen;
          }
          return {
            operatorId: operator.id,
            regions: nextRegions.length > 0 ? nextRegions : sameOperator ? prev.regions : [],
            dashboardSummary: dashboardRes,
            members: enrichMemberRegions(
              applyMap ? mapRes.members : sameOperator ? prev.members : [],
              nextRegions
            ),
            families: familiesRes.families.map((summary) => toScopedFamilyView(summary, [], { asOf: familiesRes.asOf, breakdownCountsKnown: false })),
            familiesCursor: familiesRes.nextCursor,
            hazards: hazardsRes.hazards.length > 0 ? hazardsRes.hazards : mapRes.hazards,
          };
        });
        hasLoadedRef.current = true;
        setError(null);
        setIsStale(false);
        setLastUpdatedAt(dashboardRes.asOf || new Date().toISOString());
      } catch (err: unknown) {
        if (signal.aborted || isOperatorRequestAborted(err)) return;
        setError(extractOperatorApiError(err, "Gagal memuat data pemantauan operator.").message);
        setIsStale(hasLoadedRef.current);
      } finally {
        if (!signal.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    };

    void loadAll();
    return () => {
      controller.abort();
      loadMoreControllerRef.current?.abort();
    };
  }, [dataSource, operator.id, activeRequestFilter, refreshTick]);

  useEffect(() => {
    if (dataSource !== "live" || !mapViewport) return;
    const controller = new AbortController();
    const { signal } = controller;

    const refreshViewportMap = async () => {
      const mapGen = (mapGenerationRef.current += 1);
      try {
        const mapRes = await fetchOperatorMap(
          activeRequestFilterRef.current,
          {
            bbox: mapViewport.bbox,
            zoom: Math.max(mapViewport.zoom, 12),
            allowedRegions: regionsRef.current,
          },
          signal
        );
        if (signal.aborted || mapGen !== mapGenerationRef.current) return;
        if (detectSimulationSourceMode([mapRes])) {
          setSimulationOperatorId(operator.id);
          return;
        }
        const nextRegions = regionsRef.current.length > 0 ? regionsRef.current : mapRes.regions;
        if (regionsRef.current.length === 0 && nextRegions.length > 0) regionsRef.current = nextRegions;
        setLiveState((prev) => {
          if (mapGen !== mapGenerationRef.current) return prev;
          appliedMapGenerationRef.current = Math.max(appliedMapGenerationRef.current, mapGen);
          const base = prev.operatorId === operator.id ? prev : EMPTY_LIVE_STATE;
          return {
            ...base,
            operatorId: operator.id,
            regions: base.regions.length === 0 && nextRegions.length > 0 ? nextRegions : base.regions,
            members: enrichMemberRegions(mapRes.members, nextRegions),
            hazards: !hasHazardLayersRef.current && mapRes.hazards.length > 0 ? mapRes.hazards : base.hazards,
          };
        });
        if (mapGen === mapGenerationRef.current && hasLoadedRef.current) {
          setError(null);
          setIsStale(false);
          setLastUpdatedAt(mapRes.asOf || new Date().toISOString());
        }
      } catch (err: unknown) {
        if (signal.aborted || mapGen !== mapGenerationRef.current || isOperatorRequestAborted(err)) return;
        setError(extractOperatorApiError(err, "Gagal memuat pembaruan peta untuk viewport saat ini.").message);
        setIsStale(hasLoadedRef.current);
      }
    };

    void refreshViewportMap();
    return () => controller.abort();
  }, [dataSource, operator.id, mapViewport]);

  const loadMoreFamilies = useCallback(async () => {
    if (dataSource !== "live" || !scopedLiveState.familiesCursor) return;
    loadMoreControllerRef.current?.abort();
    const controller = new AbortController();
    loadMoreControllerRef.current = controller;
    const requestGeneration = scopeGenerationRef.current;

    setIsRefreshing(true);
    try {
      const page = await fetchOperatorFamilies(
        activeRequestFilterRef.current,
        {
          limit: 100,
          cursor: scopedLiveState.familiesCursor,
          allowedRegions: regionsRef.current,
        },
        controller.signal
      );
      if (controller.signal.aborted || requestGeneration !== scopeGenerationRef.current) return;
      if (detectSimulationSourceMode([page])) {
        setSimulationOperatorId(operator.id);
        return;
      }
      setLiveState((prev) => {
        const base = prev.operatorId === operator.id ? prev : EMPTY_LIVE_STATE;
        const seen = new Set(base.families.map((item) => item.circle.id));
        const additions = page.families
          .filter((item) => !seen.has(item.id))
          .map((item) => toScopedFamilyView(item, [], { asOf: page.asOf, breakdownCountsKnown: false }));
        return { ...base, operatorId: operator.id, families: [...base.families, ...additions], familiesCursor: page.nextCursor };
      });
      setError(null);
      setIsStale(false);
    } catch (err: unknown) {
      if (controller.signal.aborted || requestGeneration !== scopeGenerationRef.current || isOperatorRequestAborted(err)) return;
      setError(extractOperatorApiError(err, "Gagal memuat halaman Family Circle berikutnya.").message);
      setIsStale(hasLoadedRef.current);
    } finally {
      if (!controller.signal.aborted && requestGeneration === scopeGenerationRef.current) {
        if (loadMoreControllerRef.current === controller) loadMoreControllerRef.current = null;
        setIsRefreshing(false);
      }
    }
  }, [dataSource, scopedLiveState.familiesCursor, operator.id]);

  const uniqueLiveMembers = useMemo(() => getUniqueMembers(scopedLiveState.members), [scopedLiveState.members]);

  if (simulationData) {
    return {
      dataSource: "simulation", ...simulationData, dashboardSummary: null, familiesCursor: null,
      isLoading: false, isRefreshing: false, error: null, isStale: false, lastUpdatedAt: null,
      loadMoreFamilies, setMapViewport,
    };
  }

  return {
    dataSource: "live", effectiveFilter, allowedRegions: scopedLiveState.regions,
    scopedMembers: scopedLiveState.members, filteredMembers: scopedLiveState.members, uniqueFilteredMembers: uniqueLiveMembers,
    scopedFamilies: scopedLiveState.families, filteredFamilies: scopedLiveState.families, scopedHazards: scopedLiveState.hazards,
    dashboardSummary: scopedLiveState.dashboardSummary, familiesCursor: scopedLiveState.familiesCursor,
    isLoading, isRefreshing, error, isStale, lastUpdatedAt, loadMoreFamilies, setMapViewport,
  };
}
