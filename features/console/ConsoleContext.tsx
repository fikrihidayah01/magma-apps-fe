"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  mergeConsoleBroadcastBatches,
  useOperatorConsoleData,
} from "@/features/console/useOperatorConsoleData";
import type {
  BroadcastBatchRecord,
  FamilyMemberRecord,
  KabupatenOption,
  MagmaHazardRecord,
  OperatorDashboardSnapshot,
  OperatorDataSourceMode,
  OperatorSession,
  RegionFilterState,
  ScopedFamilyView,
} from "@/types/cuak";

export type { ScopedFamilyView };

interface ConsoleContextValue {
  operator: OperatorSession;
  allowedRegions: KabupatenOption[];
  filter: RegionFilterState;
  setKabupatenId: (kabupatenId: string) => void;
  setKecamatanId: (kecamatanId: string) => void;
  updateRadiusFilter: (partial: Partial<RegionFilterState>) => void;
  resetRegionFilter: () => void;
  lastRefreshedAt: string | null;
  refreshTick: number;
  refreshNow: () => void;
  scopedMembers: FamilyMemberRecord[];
  filteredMembers: FamilyMemberRecord[];
  uniqueFilteredMembers: FamilyMemberRecord[];
  scopedFamilies: ScopedFamilyView[];
  filteredFamilies: ScopedFamilyView[];
  scopedHazards: MagmaHazardRecord[];
  broadcastBatches: BroadcastBatchRecord[];
  addBroadcastBatch: (batch: BroadcastBatchRecord) => void;
  updateBroadcastBatch: (batch: BroadcastBatchRecord) => void;
  activeRegionLabel: string;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  isStale: boolean;
  dataSource: OperatorDataSourceMode;
  lastUpdatedAt: string | null;
  refreshData: () => void;
  dashboardSummary: OperatorDashboardSnapshot | null;
  familiesCursor: string | null;
  loadMoreFamilies: () => Promise<void>;
  setMapViewport: (bbox: string | null, zoom?: number) => void;
}

const ConsoleContext = createContext<ConsoleContextValue | null>(null);

const AUTO_REFRESH_INTERVAL_MS = 30_000;

function createInitialFilter(allowedRegions: KabupatenOption[]): RegionFilterState {
  const firstRegion = allowedRegions[0];
  return {
    kabupatenId: "all",
    kecamatanId: "all",
    useRadiusFilter: false,
    radiusKm: 8,
    radiusCenterLat: firstRegion?.centerLat ?? -8.133,
    radiusCenterLng: firstRegion?.centerLng ?? 112.978,
  };
}

export function ConsoleProvider({
  operator,
  children,
}: {
  operator: OperatorSession;
  children: ReactNode;
}) {
  const [rawFilter, setRawFilter] = useState<RegionFilterState>(() =>
    createInitialFilter([])
  );
  const [hasCustomCenter, setHasCustomCenter] = useState<boolean>(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [addedBatches, setAddedBatches] = useState<BroadcastBatchRecord[]>([]);
  const [updatedBatchesById, setUpdatedBatchesById] = useState<
    Record<string, BroadcastBatchRecord>
  >({});

  const lastTickTimeRef = useRef<number>(0);
  const data = useOperatorConsoleData(operator, rawFilter, refreshTick, {
    hasCustomCenter,
  });
  const filter = data.effectiveFilter;

  const broadcastBatches = useMemo(
    () =>
      mergeConsoleBroadcastBatches(
        data.dataSource,
        addedBatches,
        updatedBatchesById
      ),
    [data.dataSource, addedBatches, updatedBatchesById]
  );

  useEffect(() => {
    lastTickTimeRef.current = Date.now();
    const initTimer = window.setTimeout(() => {
      setLastRefreshedAt(new Date().toISOString());
    }, 0);

    const triggerPoll = () => {
      lastTickTimeRef.current = Date.now();
      setLastRefreshedAt(new Date().toISOString());
      setRefreshTick((prev) => prev + 1);
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        triggerPoll();
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastTickTimeRef.current >= AUTO_REFRESH_INTERVAL_MS
      ) {
        triggerPoll();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const setKabupatenId = useCallback(
    (kabupatenId: string) => {
      const targetRegion =
        data.allowedRegions.find((r) => r.id === kabupatenId) ??
        data.allowedRegions[0];

      setHasCustomCenter(kabupatenId !== "all");
      setRawFilter((prev) => ({
        ...prev,
        kabupatenId,
        kecamatanId: "all",
        radiusCenterLat: targetRegion?.centerLat ?? prev.radiusCenterLat,
        radiusCenterLng: targetRegion?.centerLng ?? prev.radiusCenterLng,
      }));
    },
    [data.allowedRegions]
  );

  const setKecamatanId = useCallback(
    (kecamatanId: string) => {
      setHasCustomCenter(true);
      setRawFilter((prev) => {
        const currentKab = data.allowedRegions.find(
          (r) => r.id === prev.kabupatenId
        );
        const targetKec =
          currentKab?.kecamatan.find((k) => k.id === kecamatanId) ??
          data.allowedRegions
            .flatMap((r) => r.kecamatan)
            .find((k) => k.id === kecamatanId);
        return {
          ...prev,
          kecamatanId,
          radiusCenterLat: targetKec?.centerLat ?? prev.radiusCenterLat,
          radiusCenterLng: targetKec?.centerLng ?? prev.radiusCenterLng,
        };
      });
    },
    [data.allowedRegions]
  );

  const updateRadiusFilter = useCallback(
    (partial: Partial<RegionFilterState>) => {
      if (
        partial.radiusCenterLat !== undefined ||
        partial.radiusCenterLng !== undefined
      ) {
        setHasCustomCenter(true);
      }
      setRawFilter((prev) => ({ ...prev, ...partial }));
    },
    []
  );

  const resetRegionFilter = useCallback(() => {
    setHasCustomCenter(false);
    setRawFilter(createInitialFilter(data.allowedRegions));
  }, [data.allowedRegions]);

  const refreshNow = useCallback(() => {
    lastTickTimeRef.current = Date.now();
    setLastRefreshedAt(new Date().toISOString());
    setRefreshTick((prev) => prev + 1);
  }, []);

  const addBroadcastBatch = useCallback((batch: BroadcastBatchRecord) => {
    setAddedBatches((prev) => [
      batch,
      ...prev.filter((item) => item.id !== batch.id),
    ]);
    setUpdatedBatchesById((prev) => {
      if (!(batch.id in prev)) return prev;
      const next = { ...prev };
      delete next[batch.id];
      return next;
    });
  }, []);

  const updateBroadcastBatch = useCallback((updated: BroadcastBatchRecord) => {
    setAddedBatches((prev) =>
      prev.some((item) => item.id === updated.id)
        ? prev.map((item) => (item.id === updated.id ? updated : item))
        : prev
    );
    setUpdatedBatchesById((prev) => ({ ...prev, [updated.id]: updated }));
  }, []);

  const activeRegionLabel = useMemo(() => {
    if (filter.kabupatenId === "all") {
      if (data.allowedRegions.length === 0) {
        return data.isLoading ? "Memuat wilayah izin..." : "Wilayah Izin";
      }
      return `Semua Wilayah Izin (${data.allowedRegions.map((r) => r.name).join(", ")})`;
    }
    const kab = data.allowedRegions.find((r) => r.id === filter.kabupatenId);
    if (!kab) return "Wilayah Izin";
    if (filter.kecamatanId === "all") {
      return `${kab.name} (Semua Kecamatan)`;
    }
    const kec = kab.kecamatan.find((k) => k.id === filter.kecamatanId);
    return `${kab.name}, ${kec?.name ?? "Kecamatan"}`;
  }, [data.allowedRegions, data.isLoading, filter.kabupatenId, filter.kecamatanId]);

  const effectiveLastUpdatedAt = data.lastUpdatedAt ?? lastRefreshedAt;

  const value = useMemo<ConsoleContextValue>(
    () => ({
      operator,
      allowedRegions: data.allowedRegions,
      filter,
      setKabupatenId,
      setKecamatanId,
      updateRadiusFilter,
      resetRegionFilter,
      lastRefreshedAt: effectiveLastUpdatedAt,
      refreshTick,
      refreshNow,
      scopedMembers: data.scopedMembers,
      filteredMembers: data.filteredMembers,
      uniqueFilteredMembers: data.uniqueFilteredMembers,
      scopedFamilies: data.scopedFamilies,
      filteredFamilies: data.filteredFamilies,
      scopedHazards: data.scopedHazards,
      broadcastBatches,
      addBroadcastBatch,
      updateBroadcastBatch,
      activeRegionLabel,
      isLoading: data.isLoading,
      isRefreshing: data.isRefreshing,
      error: data.error,
      isStale: data.isStale,
      dataSource: data.dataSource,
      lastUpdatedAt: effectiveLastUpdatedAt,
      refreshData: refreshNow,
      dashboardSummary: data.dashboardSummary,
      familiesCursor: data.familiesCursor,
      loadMoreFamilies: data.loadMoreFamilies,
      setMapViewport: data.setMapViewport,
    }),
    [
      operator,
      data,
      filter,
      setKabupatenId,
      setKecamatanId,
      updateRadiusFilter,
      resetRegionFilter,
      effectiveLastUpdatedAt,
      refreshTick,
      refreshNow,
      broadcastBatches,
      addBroadcastBatch,
      updateBroadcastBatch,
      activeRegionLabel,
    ]
  );

  return (
    <ConsoleContext.Provider value={value}>{children}</ConsoleContext.Provider>
  );
}

export function useConsole() {
  const ctx = useContext(ConsoleContext);
  if (!ctx) {
    throw new Error("useConsole must be used inside ConsoleProvider.");
  }
  return ctx;
}
