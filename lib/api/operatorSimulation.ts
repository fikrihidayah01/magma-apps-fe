import {
  OPERATIONAL_FAMILY_CIRCLES,
  OPERATIONAL_MAGMA_HAZARDS,
  OPERATIONAL_MEMBERS,
  OPERATIONAL_REGIONS,
} from "@/lib/data/operatorDataset";
import {
  deriveFamilyStatus,
  getUniqueMembers,
  haversineDistanceKm,
} from "@/lib/geo/hazardMath";
import type {
  BboxTuple,
  MonitoringFilterQuery,
  OperatorFamiliesQuery,
} from "@/lib/validation/operatorSchemas";
import type {
  FamilyMemberRecord,
  KabupatenOption,
  MagmaHazardRecord,
  OperatorDashboardSnapshot,
  OperatorFamiliesPage,
  OperatorFamilyDetail,
  OperatorFamilySummary,
  OperatorHazardFeed,
  OperatorHazardLayersSnapshot,
  OperatorMapSnapshot,
  OperatorMonitoringCounts,
  OperatorSession,
  SafetyStatus,
} from "@/types/cuak";

const SAFETY_PRIORITY: Record<SafetyStatus, number> = {
  sos: 0,
  safe: 1,
  unconfirmed: 2,
};

export interface SimulationScopeInfo {
  regions: KabupatenOption[];
  allowedCityIds: Set<string>;
  allowedDistrictIds: Set<string>;
  districtParentMap: Map<string, string>;
}

export function resolveSimulationScope(allowedIds: string[]): SimulationScopeInfo {
  const allowedSet = new Set(allowedIds);
  const regions: KabupatenOption[] = [];
  const allowedCityIds = new Set<string>();
  const allowedDistrictIds = new Set<string>();
  const districtParentMap = new Map<string, string>();

  for (const kab of OPERATIONAL_REGIONS) {
    const cityAllowed = allowedSet.has(kab.id);
    const matching = cityAllowed
      ? kab.kecamatan
      : kab.kecamatan.filter((kec) => allowedSet.has(kec.id));
    if (matching.length === 0 && !cityAllowed) continue;

    allowedCityIds.add(kab.id);
    for (const kec of matching) {
      allowedDistrictIds.add(kec.id);
      districtParentMap.set(kec.id, kab.id);
    }
    regions.push({
      ...kab,
      kecamatan: matching.map((kec) => ({ ...kec, parentId: kab.id })),
      dataMode: "simulation",
    });
  }
  return { regions, allowedCityIds, allowedDistrictIds, districtParentMap };
}

export function validateSimulationFilterScope(
  filter: MonitoringFilterQuery,
  scope: SimulationScopeInfo
): { status: number; message: string } | null {
  if (filter.city_id && !scope.allowedCityIds.has(filter.city_id)) {
    return { status: 403, message: "Wilayah kota/kabupaten berada di luar cakupan operator." };
  }
  if (filter.district_id) {
    if (!scope.allowedDistrictIds.has(filter.district_id)) {
      return { status: 403, message: "Wilayah kecamatan berada di luar cakupan operator." };
    }
    if (filter.city_id && scope.districtParentMap.get(filter.district_id) !== filter.city_id) {
      return { status: 422, message: "Kecamatan tidak termasuk dalam wilayah kota/kabupaten tersebut." };
    }
  }
  return null;
}

function isMemberInScopeSim(member: FamilyMemberRecord, scope: SimulationScopeInfo): boolean {
  if (member.location.kecamatanId) {
    return scope.allowedDistrictIds.has(member.location.kecamatanId);
  }
  return Boolean(member.location.kabupatenId && scope.allowedCityIds.has(member.location.kabupatenId));
}

function matchesMonitoringFilter(
  member: FamilyMemberRecord,
  filter: MonitoringFilterQuery,
  scope: SimulationScopeInfo
): boolean {
  if (!isMemberInScopeSim(member, scope)) return false;
  if (filter.city_id && member.location.kabupatenId !== filter.city_id) return false;
  if (filter.district_id && member.location.kecamatanId !== filter.district_id) return false;
  if (filter.center_lat !== undefined && filter.center_lng !== undefined && filter.radius_m !== undefined) {
    if (member.location.latitude === null || member.location.longitude === null) return false;
    const distMeters =
      haversineDistanceKm(filter.center_lat, filter.center_lng, member.location.latitude, member.location.longitude) * 1000;
    if (distMeters > filter.radius_m) return false;
  }
  return true;
}

function countMembers(members: FamilyMemberRecord[], familyCount: number): OperatorMonitoringCounts {
  const unique = getUniqueMembers(members);
  return {
    users: unique.length,
    families: familyCount,
    safe: unique.filter((m) => m.safetyStatus === "safe").length,
    sos: unique.filter((m) => m.safetyStatus === "sos").length,
    unconfirmed: unique.filter((m) => m.safetyStatus === "unconfirmed").length,
    gpsStale: unique.filter((m) => m.location.freshness !== "current").length,
  };
}

function buildSimulationHazardFeeds(hazards: MagmaHazardRecord[]): OperatorHazardFeed[] {
  const nowIso = new Date().toISOString();
  const toFeed = (feed: string, source: string, pred: (h: MagmaHazardRecord) => boolean): OperatorHazardFeed => ({
    feed, source, dataMode: "simulation", status: "available", stale: false, fetchedAt: nowIso, coverage: "indonesia",
    items: hazards.filter(pred).map((h) => ({
      id: h.id, title: h.title, lat: h.latitude, lng: h.longitude,
      level: h.alertLevel === "awas" ? 4 : h.alertLevel === "siaga" ? 3 : 2,
      magnitude: h.type === "earthquake" ? 4.8 : null,
      tsunami: h.type === "tsunami",
      occurredAt: h.updatedAt,
    })),
  });
  return [
    toFeed("volcanoes", "MAGMA Indonesia (Simulasi)", (h) => h.type === "volcano"),
    toFeed("earthquakes", "MAGMA / BMKG (Simulasi)", (h) => h.type === "earthquake" || h.type === "tsunami"),
    toFeed("ground-movements", "MAGMA Indonesia (Simulasi)", (h) => h.type === "landslide"),
  ];
}

function computeFilteredFamilies(filter: MonitoringFilterQuery, scope: SimulationScopeInfo) {
  const results: Array<{ summary: OperatorFamilySummary; visibleMembers: FamilyMemberRecord[]; hasStale: boolean }> = [];
  for (const circle of OPERATIONAL_FAMILY_CIRCLES) {
    const visible = circle.memberIds
      .map((id) => OPERATIONAL_MEMBERS.find((m) => m.id === id))
      .filter((m): m is FamilyMemberRecord => Boolean(m))
      .filter((m) => matchesMonitoringFilter(m, filter, scope));
    if (visible.length === 0) continue;

    const coverageComplete = !circle.hasOutOfScopeMembers && visible.length === circle.memberIds.length;
    results.push({
      summary: {
        id: circle.id,
        name: circle.name,
        coverageComplete,
        safetyStatus: deriveFamilyStatus(visible, !coverageComplete),
        visibleMembersCount: visible.length,
        members: visible,
      },
      visibleMembers: visible,
      hasStale: visible.some((m) => m.location.freshness !== "current"),
    });
  }
  results.sort((a, b) => {
    const diff = SAFETY_PRIORITY[a.summary.safetyStatus] - SAFETY_PRIORITY[b.summary.safetyStatus];
    return diff !== 0 ? diff : a.summary.id.localeCompare(b.summary.id, "en");
  });
  return results;
}

export function buildSimulationDashboardSnapshot(
  filter: MonitoringFilterQuery,
  session: OperatorSession,
  scope = resolveSimulationScope(session.allowedKabupatenIds)
): OperatorDashboardSnapshot {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 30 * 60 * 1000);
  const filteredMembers = OPERATIONAL_MEMBERS.filter((m) => matchesMonitoringFilter(m, filter, scope));
  const filteredFamilies = computeFilteredFamilies(filter, scope);

  const districts: Record<string, OperatorMonitoringCounts> = {};
  for (const kab of scope.regions) {
    if (filter.city_id && kab.id !== filter.city_id) continue;
    for (const kec of kab.kecamatan) {
      if (filter.district_id && kec.id !== filter.district_id) continue;
      const kecMembers = filteredMembers.filter((m) => m.location.kecamatanId === kec.id);
      const kecFamilies = filteredFamilies.filter((f) => f.visibleMembers.some((m) => m.location.kecamatanId === kec.id));
      districts[kec.id] = countMembers(kecMembers, kecFamilies.length);
    }
  }

  return {
    sourceMode: "simulation",
    asOf: now.toISOString(),
    freshnessCutoff: cutoff.toISOString(),
    kpi: countMembers(filteredMembers, filteredFamilies.length),
    districts,
    locationUnknown: null,
    hazardSources: buildSimulationHazardFeeds(OPERATIONAL_MAGMA_HAZARDS).map(
      (feed) => ({
        feed: feed.feed,
        source: feed.source,
        dataMode: feed.dataMode,
        status: feed.status,
        stale: feed.stale,
        fetchedAt: feed.fetchedAt,
        coverage: feed.coverage,
      })
    ),
  };
}

function isInsideBbox(lat: number | null, lng: number | null, bbox: BboxTuple): boolean {
  if (lat === null || lng === null) return false;
  const [west, south, east, north] = bbox;
  return lng >= west && lng <= east && lat >= south && lat <= north;
}

export function buildSimulationMapSnapshot(
  filter: MonitoringFilterQuery,
  bbox: BboxTuple,
  zoom: number,
  session: OperatorSession,
  scope = resolveSimulationScope(session.allowedKabupatenIds)
): OperatorMapSnapshot {
  const filteredMembers = OPERATIONAL_MEMBERS.filter((m) => matchesMonitoringFilter(m, filter, scope));
  const filteredFamilies = computeFilteredFamilies(filter, scope);
  const bboxMembers = getUniqueMembers(filteredMembers).filter((m) => isInsideBbox(m.location.latitude, m.location.longitude, bbox));

  const visibleByDistrict: Record<string, number> = {};
  for (const m of bboxMembers) {
    if (m.location.kecamatanId) {
      visibleByDistrict[m.location.kecamatanId] = (visibleByDistrict[m.location.kecamatanId] ?? 0) + 1;
    }
  }

  const scopedHazards = OPERATIONAL_MAGMA_HAZARDS.filter(
    (h) => scope.allowedCityIds.has(h.kabupatenId) && (!filter.city_id || h.kabupatenId === filter.city_id) && isInsideBbox(h.latitude, h.longitude, bbox)
  );
  const regions = scope.regions
    .filter((kab) => !filter.city_id || kab.id === filter.city_id)
    .map((kab) => ({ ...kab, kecamatan: kab.kecamatan.filter((kec) => !filter.district_id || kec.id === filter.district_id) }))
    .filter((kab) => kab.kecamatan.length > 0);

  return {
    sourceMode: "simulation",
    asOf: new Date().toISOString(),
    kpi: countMembers(filteredMembers, filteredFamilies.length),
    regions,
    visibleByDistrict,
    hazardFeeds: buildSimulationHazardFeeds(scopedHazards),
    hazards: scopedHazards,
    members: zoom >= 12 ? bboxMembers : [],
    zoom,
    detailedMembersIncluded: zoom >= 12,
  };
}

export function buildSimulationFamiliesPage(
  query: OperatorFamiliesQuery,
  session: OperatorSession,
  scope = resolveSimulationScope(session.allowedKabupatenIds)
): { ok: true; page: OperatorFamiliesPage } | { ok: false; status: number; message: string } {
  const allFiltered = computeFilteredFamilies(query, scope).filter((item) => {
    if (query.status === "all") return true;
    return query.status === "stale" ? item.hasStale : item.summary.safetyStatus === query.status;
  });

  let startIndex = 0;
  if (query.cursor) {
    const idx = allFiltered.findIndex((item) => item.summary.id === query.cursor);
    if (idx === -1) {
      return { ok: false, status: 422, message: "Cursor paginasi tidak ditemukan pada hasil filter saat ini." };
    }
    startIndex = idx + 1;
  }

  const slice = allFiltered.slice(startIndex, startIndex + query.limit);
  const hasMore = startIndex + query.limit < allFiltered.length;
  const families: OperatorFamilySummary[] = slice.map(({ summary: s }) => ({
    id: s.id, name: s.name, coverageComplete: s.coverageComplete,
    safetyStatus: s.safetyStatus, visibleMembersCount: s.visibleMembersCount,
  }));

  return {
    ok: true,
    page: {
      sourceMode: "simulation",
      asOf: new Date().toISOString(),
      families,
      nextCursor: hasMore ? (families[families.length - 1]?.id ?? null) : null,
      statusFilterApplied: true,
    },
  };
}

export function buildSimulationFamilyDetail(
  familyId: string,
  filter: MonitoringFilterQuery,
  session: OperatorSession,
  scope = resolveSimulationScope(session.allowedKabupatenIds)
): OperatorFamilyDetail | null {
  const match = computeFilteredFamilies(filter, scope).find((item) => item.summary.id === familyId);
  return match ? { sourceMode: "simulation", family: match.summary, members: match.visibleMembers } : null;
}

export function buildSimulationHazardLayersSnapshot(): OperatorHazardLayersSnapshot {
  return {
    sourceMode: "simulation",
    feeds: buildSimulationHazardFeeds(OPERATIONAL_MAGMA_HAZARDS),
    hazards: OPERATIONAL_MAGMA_HAZARDS,
    wmsStatus: "unavailable",
  };
}
