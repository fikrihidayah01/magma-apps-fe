import {
  INITIAL_OPERATIONAL_BROADCAST_BATCHES,
  OPERATIONAL_FAMILY_CIRCLES,
  OPERATIONAL_MAGMA_HAZARDS,
  OPERATIONAL_MEMBERS,
} from "@/lib/data/operatorDataset";
import { OPERATIONAL_REGIONS } from "@/lib/data/operatorRegions";
import { deriveFamilyStatus, getUniqueMembers, haversineDistanceKm } from "@/lib/geo/hazardMath";
import type {
  BroadcastBatchRecord,
  FamilyMemberRecord,
  KabupatenOption,
  OperatorDataSourceMode,
  RegionFilterState,
  ScopedFamilyView,
} from "@/types/cuak";

export function shouldApplyLoadAllMembers(params: {
  mapGen: number;
  currentMapGen: number;
  appliedMapGen: number;
  sameOperator: boolean;
  existingMemberCount: number;
}): boolean {
  if (params.mapGen <= params.appliedMapGen) return false;
  return (
    params.mapGen === params.currentMapGen ||
    !params.sameOperator ||
    params.existingMemberCount === 0
  );
}

export function resolveOperatorDataSource(
  operatorIsSimulated: boolean,
  detectedSimulation: boolean
): OperatorDataSourceMode {
  return operatorIsSimulated || detectedSimulation ? "simulation" : "live";
}

export function detectSimulationSourceMode(
  responses: Array<{ sourceMode?: OperatorDataSourceMode } | null | undefined>
): boolean {
  return responses.some((res) => res?.sourceMode === "simulation");
}

export function resolveEffectiveFilter(
  filter: RegionFilterState,
  allowedRegions: KabupatenOption[],
  hasCustomCenter: boolean
): RegionFilterState {
  const firstRegion = allowedRegions[0];
  return !hasCustomCenter && firstRegion
    ? { ...filter, radiusCenterLat: firstRegion.centerLat, radiusCenterLng: firstRegion.centerLng }
    : filter;
}

export function mergeConsoleBroadcastBatches(
  dataSource: OperatorDataSourceMode,
  addedBatches: BroadcastBatchRecord[],
  updatedById: Record<string, BroadcastBatchRecord>
): BroadcastBatchRecord[] {
  const base = dataSource === "simulation" ? INITIAL_OPERATIONAL_BROADCAST_BATCHES : [];
  const merged: BroadcastBatchRecord[] = [];
  const seen = new Set<string>();
  for (const batch of [...addedBatches, ...base]) {
    if (seen.has(batch.id)) continue;
    seen.add(batch.id);
    merged.push(updatedById[batch.id] ?? batch);
  }
  return merged;
}

function buildSimulationAllowedRegions(allowedIds: string[]): KabupatenOption[] {
  const allowedSet = new Set(allowedIds);
  const result: KabupatenOption[] = [];
  for (const kab of OPERATIONAL_REGIONS) {
    const cityAllowed = allowedSet.has(kab.id);
    const kecList = cityAllowed ? kab.kecamatan : kab.kecamatan.filter((k) => allowedSet.has(k.id));
    if (kecList.length === 0 && !cityAllowed) continue;
    result.push({ ...kab, kecamatan: kecList, dataMode: "simulation" });
  }
  return result;
}

function isMemberInAllowed(m: FamilyMemberRecord, cityIds: string[], distIds: Set<string>): boolean {
  if (m.location.kecamatanId) return distIds.has(m.location.kecamatanId);
  return Boolean(m.location.kabupatenId && cityIds.includes(m.location.kabupatenId));
}

function matchesFilter(m: FamilyMemberRecord, f: RegionFilterState, cityIds: string[], distIds: Set<string>): boolean {
  if (!isMemberInAllowed(m, cityIds, distIds)) return false;
  if (f.kabupatenId !== "all" && m.location.kabupatenId !== f.kabupatenId) return false;
  if (f.kecamatanId !== "all" && m.location.kecamatanId !== f.kecamatanId) return false;
  if (f.useRadiusFilter) {
    if (m.location.latitude === null || m.location.longitude === null) return false;
    if (haversineDistanceKm(f.radiusCenterLat, f.radiusCenterLng, m.location.latitude, m.location.longitude) > f.radiusKm) {
      return false;
    }
  }
  return true;
}

function summarizeMembers(members: FamilyMemberRecord[]) {
  return {
    staleCount: members.filter((m) => m.location.freshness !== "current").length,
    safeCount: members.filter((m) => m.safetyStatus === "safe").length,
    sosCount: members.filter((m) => m.safetyStatus === "sos").length,
    unconfirmedCount: members.filter((m) => m.safetyStatus === "unconfirmed").length,
  };
}

export function buildSimulationConsoleSnapshot(
  allowedKabupatenIds: string[],
  filter: RegionFilterState,
  hasCustomCenter = true
) {
  const allowedRegions = buildSimulationAllowedRegions(allowedKabupatenIds);
  const effectiveFilter = resolveEffectiveFilter(filter, allowedRegions, hasCustomCenter);
  const cityIds = allowedRegions.map((r) => r.id);
  const distIds = new Set(allowedRegions.flatMap((r) => r.kecamatan.map((k) => k.id)));

  const scopedMembers = OPERATIONAL_MEMBERS.filter((m) => isMemberInAllowed(m, cityIds, distIds));
  const filteredMembers = scopedMembers.filter((m) => matchesFilter(m, effectiveFilter, cityIds, distIds));
  const uniqueFilteredMembers = getUniqueMembers(filteredMembers);

  const scopedFamilies = OPERATIONAL_FAMILY_CIRCLES.map((circle): ScopedFamilyView | null => {
    const members = circle.memberIds
      .map((id) => OPERATIONAL_MEMBERS.find((m) => m.id === id))
      .filter((m): m is FamilyMemberRecord => Boolean(m))
      .filter((m) => isMemberInAllowed(m, cityIds, distIds));
    if (members.length === 0) return null;
    const hiddenCount = circle.memberIds.length - members.length;
    const hasOutOfScope = circle.hasOutOfScopeMembers || hiddenCount > 0;
    return {
      circle: { ...circle, hasOutOfScopeMembers: hasOutOfScope, outOfScopeCount: Math.max(circle.outOfScopeCount, hiddenCount) },
      visibleMembers: members,
      derivedStatus: deriveFamilyStatus(members, hasOutOfScope),
      ...summarizeMembers(members),
      visibleMemberCount: members.length,
      breakdownCountsKnown: true,
    };
  }).filter((entry): entry is ScopedFamilyView => entry !== null);

  const filteredFamilies = scopedFamilies
    .map((entry): ScopedFamilyView | null => {
      const matching = entry.visibleMembers.filter((m) => matchesFilter(m, effectiveFilter, cityIds, distIds));
      if (matching.length === 0) return null;
      const partial = matching.length < entry.visibleMembers.length || entry.circle.hasOutOfScopeMembers;
      return {
        ...entry,
        visibleMembers: matching,
        derivedStatus: deriveFamilyStatus(matching, partial),
        ...summarizeMembers(matching),
        visibleMemberCount: matching.length,
        breakdownCountsKnown: true,
      };
    })
    .filter((entry): entry is ScopedFamilyView => entry !== null);

  const scopedHazards = OPERATIONAL_MAGMA_HAZARDS.filter(
    (h) => cityIds.includes(h.kabupatenId) && (effectiveFilter.kabupatenId === "all" || h.kabupatenId === effectiveFilter.kabupatenId)
  );
  return { effectiveFilter, allowedRegions, scopedMembers, filteredMembers, uniqueFilteredMembers, scopedFamilies, filteredFamilies, scopedHazards };
}
