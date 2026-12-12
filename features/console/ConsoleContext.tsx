"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  dedupeBroadcastBatches,
  filterBroadcastBatchesForOperator,
} from "@/features/broadcast/broadcastEditorUtils";
import {
  INITIAL_OPERATIONAL_BROADCAST_BATCHES,
  OPERATIONAL_FAMILY_CIRCLES,
  OPERATIONAL_MAGMA_HAZARDS,
  OPERATIONAL_MEMBERS,
  OPERATIONAL_REGIONS,
} from "@/lib/data/operatorDataset";
import {
  deriveFamilyStatus,
  getUniqueMembers,
  isMemberInScope,
  matchesRegionFilter,
} from "@/lib/geo/hazardMath";
import type {
  BroadcastBatchRecord,
  FamilyCircleRecord,
  FamilyMemberRecord,
  KabupatenOption,
  MagmaHazardRecord,
  OperatorSession,
  RegionFilterState,
  SafetyStatus,
} from "@/types/cuak";

export interface ScopedFamilyView {
  circle: FamilyCircleRecord;
  visibleMembers: FamilyMemberRecord[];
  derivedStatus: SafetyStatus;
  staleCount: number;
  safeCount: number;
  sosCount: number;
  unconfirmedCount: number;
}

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
  replaceBroadcastBatches: (batches: BroadcastBatchRecord[]) => void;
  activeRegionLabel: string;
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
  const allowedRegions = useMemo(
    () =>
      OPERATIONAL_REGIONS.filter((region) =>
        operator.allowedKabupatenIds.includes(region.id)
      ),
    [operator.allowedKabupatenIds]
  );

  const [filter, setFilter] = useState<RegionFilterState>(() =>
    createInitialFilter(allowedRegions)
  );
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [broadcastBatches, setBroadcastBatches] = useState<BroadcastBatchRecord[]>(
    () =>
      filterBroadcastBatchesForOperator(
        INITIAL_OPERATIONAL_BROADCAST_BATCHES,
        operator
      )
  );

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      setLastRefreshedAt(new Date().toISOString());
    }, 0);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setLastRefreshedAt(new Date().toISOString());
        setRefreshTick((prev) => prev + 1);
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
    };
  }, []);

  const setKabupatenId = useCallback(
    (kabupatenId: string) => {
      const targetRegion =
        allowedRegions.find((r) => r.id === kabupatenId) ?? allowedRegions[0];

      setFilter((prev) => ({
        ...prev,
        kabupatenId,
        kecamatanId: "all",
        radiusCenterLat: targetRegion?.centerLat ?? prev.radiusCenterLat,
        radiusCenterLng: targetRegion?.centerLng ?? prev.radiusCenterLng,
      }));
    },
    [allowedRegions]
  );

  const setKecamatanId = useCallback(
    (kecamatanId: string) => {
      setFilter((prev) => {
        const currentKab = allowedRegions.find((r) => r.id === prev.kabupatenId);
        const targetKec = currentKab?.kecamatan.find((k) => k.id === kecamatanId);
        return {
          ...prev,
          kecamatanId,
          radiusCenterLat: targetKec?.centerLat ?? prev.radiusCenterLat,
          radiusCenterLng: targetKec?.centerLng ?? prev.radiusCenterLng,
        };
      });
    },
    [allowedRegions]
  );

  const updateRadiusFilter = useCallback((partial: Partial<RegionFilterState>) => {
    setFilter((prev) => ({ ...prev, ...partial }));
  }, []);

  const resetRegionFilter = useCallback(() => {
    setFilter(createInitialFilter(allowedRegions));
  }, [allowedRegions]);

  const refreshNow = useCallback(() => {
    setLastRefreshedAt(new Date().toISOString());
    setRefreshTick((prev) => prev + 1);
  }, []);

  const addBroadcastBatch = useCallback((batch: BroadcastBatchRecord) => {
    setBroadcastBatches((prev) => [
      batch,
      ...prev.filter((item) => item.id !== batch.id),
    ]);
  }, []);

  const updateBroadcastBatch = useCallback((updated: BroadcastBatchRecord) => {
    setBroadcastBatches((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  }, []);

  const replaceBroadcastBatches = useCallback(
    (batches: BroadcastBatchRecord[]) => {
      setBroadcastBatches(
        filterBroadcastBatchesForOperator(
          dedupeBroadcastBatches(batches),
          operator
        )
      );
    },
    [operator]
  );

  const scopedMembers = useMemo(
    () =>
      OPERATIONAL_MEMBERS.filter((m) =>
        isMemberInScope(m, operator.allowedKabupatenIds)
      ),
    [operator.allowedKabupatenIds]
  );

  const filteredMembers = useMemo(
    () =>
      scopedMembers.filter((m) =>
        matchesRegionFilter(m, filter, operator.allowedKabupatenIds)
      ),
    [scopedMembers, filter, operator.allowedKabupatenIds]
  );

  const uniqueFilteredMembers = useMemo(
    () => getUniqueMembers(filteredMembers),
    [filteredMembers]
  );

  const scopedFamilies = useMemo(() => {
    return OPERATIONAL_FAMILY_CIRCLES.map((circle) => {
      const members = circle.memberIds
        .map((id) => OPERATIONAL_MEMBERS.find((m) => m.id === id))
        .filter((m): m is FamilyMemberRecord => Boolean(m))
        .filter((m) => isMemberInScope(m, operator.allowedKabupatenIds));

      if (members.length === 0) return null;

      const hiddenCount = circle.memberIds.length - members.length;
      const hasOutOfScope = circle.hasOutOfScopeMembers || hiddenCount > 0;
      const derivedStatus = deriveFamilyStatus(members, hasOutOfScope);

      return {
        circle: {
          ...circle,
          hasOutOfScopeMembers: hasOutOfScope,
          outOfScopeCount: Math.max(circle.outOfScopeCount, hiddenCount),
        },
        visibleMembers: members,
        derivedStatus,
        staleCount: members.filter((m) => m.location.freshness !== "current").length,
        safeCount: members.filter((m) => m.safetyStatus === "safe").length,
        sosCount: members.filter((m) => m.safetyStatus === "sos").length,
        unconfirmedCount: members.filter((m) => m.safetyStatus === "unconfirmed")
          .length,
      } satisfies ScopedFamilyView;
    }).filter((entry): entry is ScopedFamilyView => Boolean(entry));
  }, [operator.allowedKabupatenIds]);

  const filteredFamilies = useMemo(() => {
    return scopedFamilies
      .map((entry) => {
        const matchingMembers = entry.visibleMembers.filter((m) =>
          matchesRegionFilter(m, filter, operator.allowedKabupatenIds)
        );
        if (matchingMembers.length === 0) return null;

        const hasPartialOutsideFilter =
          matchingMembers.length < entry.visibleMembers.length ||
          entry.circle.hasOutOfScopeMembers;

        return {
          ...entry,
          visibleMembers: matchingMembers,
          derivedStatus: deriveFamilyStatus(
            matchingMembers,
            hasPartialOutsideFilter
          ),
          staleCount: matchingMembers.filter(
            (m) => m.location.freshness !== "current"
          ).length,
          safeCount: matchingMembers.filter((m) => m.safetyStatus === "safe")
            .length,
          sosCount: matchingMembers.filter((m) => m.safetyStatus === "sos").length,
          unconfirmedCount: matchingMembers.filter(
            (m) => m.safetyStatus === "unconfirmed"
          ).length,
        };
      })
      .filter((entry): entry is ScopedFamilyView => Boolean(entry));
  }, [scopedFamilies, filter, operator.allowedKabupatenIds]);

  const scopedHazards = useMemo(() => {
    return OPERATIONAL_MAGMA_HAZARDS.filter((hazard) => {
      if (!operator.allowedKabupatenIds.includes(hazard.kabupatenId)) {
        return false;
      }
      if (
        filter.kabupatenId !== "all" &&
        hazard.kabupatenId !== filter.kabupatenId
      ) {
        return false;
      }
      return true;
    });
  }, [operator.allowedKabupatenIds, filter.kabupatenId]);

  const activeRegionLabel = useMemo(() => {
    if (filter.kabupatenId === "all") {
      return `Semua Wilayah Izin (${allowedRegions.map((r) => r.name).join(", ")})`;
    }
    const kab = allowedRegions.find((r) => r.id === filter.kabupatenId);
    if (!kab) return "Wilayah Izin";
    if (filter.kecamatanId === "all") {
      return `${kab.name} (Semua Kecamatan)`;
    }
    const kec = kab.kecamatan.find((k) => k.id === filter.kecamatanId);
    return `${kab.name}, ${kec?.name ?? "Kecamatan"}`;
  }, [allowedRegions, filter.kabupatenId, filter.kecamatanId]);

  const value = useMemo<ConsoleContextValue>(
    () => ({
      operator,
      allowedRegions,
      filter,
      setKabupatenId,
      setKecamatanId,
      updateRadiusFilter,
      resetRegionFilter,
      lastRefreshedAt,
      refreshTick,
      refreshNow,
      scopedMembers,
      filteredMembers,
      uniqueFilteredMembers,
      scopedFamilies,
      filteredFamilies,
      scopedHazards,
      broadcastBatches,
      addBroadcastBatch,
      updateBroadcastBatch,
      replaceBroadcastBatches,
      activeRegionLabel,
    }),
    [
      operator,
      allowedRegions,
      filter,
      setKabupatenId,
      setKecamatanId,
      updateRadiusFilter,
      resetRegionFilter,
      lastRefreshedAt,
      refreshTick,
      refreshNow,
      scopedMembers,
      filteredMembers,
      uniqueFilteredMembers,
      scopedFamilies,
      filteredFamilies,
      scopedHazards,
      broadcastBatches,
      addBroadcastBatch,
      updateBroadcastBatch,
      replaceBroadcastBatches,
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
