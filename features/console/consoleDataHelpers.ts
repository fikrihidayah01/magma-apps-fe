import type {
  BroadcastBatchRecord,
  KabupatenOption,
  RegionFilterState,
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

export function resolveEffectiveFilter(
  filter: RegionFilterState,
  allowedRegions: KabupatenOption[],
  hasCustomCenter: boolean
): RegionFilterState {
  const firstRegion = allowedRegions[0];
  if (
    !hasCustomCenter &&
    firstRegion &&
    firstRegion.centerLat !== null &&
    firstRegion.centerLng !== null
  ) {
    return {
      ...filter,
      radiusCenterLat: firstRegion.centerLat,
      radiusCenterLng: firstRegion.centerLng,
    };
  }
  return filter;
}

export function applyKabupatenFilterChange(
  prev: RegionFilterState,
  kabupatenId: string,
  allowedRegions: readonly KabupatenOption[]
): RegionFilterState {
  const targetRegion =
    kabupatenId === "all"
      ? allowedRegions[0]
      : allowedRegions.find((r) => r.id === kabupatenId);
  const nextLat = targetRegion?.centerLat ?? null;
  const nextLng = targetRegion?.centerLng ?? null;
  const hasValidCenter =
    nextLat !== null &&
    nextLng !== null &&
    Number.isFinite(nextLat) &&
    Number.isFinite(nextLng);

  return {
    ...prev,
    kabupatenId,
    kecamatanId: "all",
    radiusCenterLat: hasValidCenter ? nextLat : null,
    radiusCenterLng: hasValidCenter ? nextLng : null,
    useRadiusFilter: hasValidCenter ? prev.useRadiusFilter : false,
  };
}

export function applyKecamatanFilterChange(
  prev: RegionFilterState,
  kecamatanId: string,
  allowedRegions: readonly KabupatenOption[]
): RegionFilterState {
  const currentKab =
    prev.kabupatenId === "all"
      ? allowedRegions[0]
      : allowedRegions.find((r) => r.id === prev.kabupatenId);
  const targetKec =
    kecamatanId === "all"
      ? undefined
      : currentKab?.kecamatan.find((k) => k.id === kecamatanId);

  const kecHasCenter =
    targetKec != null &&
    targetKec.centerLat !== null &&
    targetKec.centerLng !== null &&
    Number.isFinite(targetKec.centerLat) &&
    Number.isFinite(targetKec.centerLng);
  const kabHasCenter =
    currentKab != null &&
    currentKab.centerLat !== null &&
    currentKab.centerLng !== null &&
    Number.isFinite(currentKab.centerLat) &&
    Number.isFinite(currentKab.centerLng);

  const nextLat = kecHasCenter
    ? targetKec.centerLat
    : kabHasCenter
      ? currentKab.centerLat
      : null;
  const nextLng = kecHasCenter
    ? targetKec.centerLng
    : kabHasCenter
      ? currentKab.centerLng
      : null;

  return {
    ...prev,
    kecamatanId,
    radiusCenterLat: nextLat,
    radiusCenterLng: nextLng,
    useRadiusFilter:
      nextLat !== null && nextLng !== null ? prev.useRadiusFilter : false,
  };
}

export function applyRadiusFilterPatch(
  prev: RegionFilterState,
  partial: Partial<RegionFilterState>,
  fallbackCenter?: {
    radiusCenterLat: number | null;
    radiusCenterLng: number | null;
  }
): RegionFilterState {
  const nextLat =
    partial.radiusCenterLat !== undefined
      ? partial.radiusCenterLat
      : (prev.radiusCenterLat ?? fallbackCenter?.radiusCenterLat ?? null);
  const nextLng =
    partial.radiusCenterLng !== undefined
      ? partial.radiusCenterLng
      : (prev.radiusCenterLng ?? fallbackCenter?.radiusCenterLng ?? null);
  const hasValidCenter =
    nextLat !== null &&
    nextLng !== null &&
    Number.isFinite(nextLat) &&
    Number.isFinite(nextLng);

  const shouldApplyResolvedCenter =
    partial.useRadiusFilter === true ||
    partial.radiusCenterLat !== undefined ||
    partial.radiusCenterLng !== undefined;

  return {
    ...prev,
    ...partial,
    radiusCenterLat: shouldApplyResolvedCenter ? nextLat : prev.radiusCenterLat,
    radiusCenterLng: shouldApplyResolvedCenter ? nextLng : prev.radiusCenterLng,
    useRadiusFilter: hasValidCenter
      ? (partial.useRadiusFilter ?? prev.useRadiusFilter)
      : false,
  };
}

export function mergeConsoleBroadcastBatches(
  addedBatches: BroadcastBatchRecord[],
  updatedById: Record<string, BroadcastBatchRecord>
): BroadcastBatchRecord[] {
  const merged: BroadcastBatchRecord[] = [];
  const seen = new Set<string>();
  for (const batch of addedBatches) {
    if (seen.has(batch.id)) continue;
    seen.add(batch.id);
    merged.push(updatedById[batch.id] ?? batch);
  }
  return merged;
}
