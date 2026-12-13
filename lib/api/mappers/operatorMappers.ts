import type { BackendOperatorRegion } from "@/lib/auth/backendSchemas";
import {
  extractGeoJsonCenter,
  findRegionForCoordinate,
} from "@/lib/api/mappers/operatorGeoJsonHelpers";
import type {
  BackendHazardFeed, BackendHazardItem, BackendHazardLayersPayload,
  BackendMonitoringCounts, BackendMonitoringDashboardPayload,
  BackendMonitoringFamily, BackendMonitoringFamilyDetailPayload,
  BackendMonitoringFamilyPagePayload, BackendMonitoringMapFeature,
  BackendMonitoringMapPayload, BackendMonitoringMember,
} from "@/lib/validation/operatorSchemas";
import type {
  FamilyCircleRecord, FamilyMemberRecord, GeoRiskStatus, KabupatenOption,
  KecamatanOption, LocationFreshness, MagmaAlertLevel, MagmaHazardRecord,
  MagmaHazardType, OperatorDashboardSnapshot, OperatorDataSourceMode,
  OperatorFamiliesPage, OperatorFamilyDetail, OperatorFamilySummary,
  OperatorHazardFeed, OperatorHazardLayersSnapshot, OperatorHazardSourceStatus,
  OperatorMapSnapshot, OperatorMonitoringCounts, SafetyStatus,
} from "@/types/cuak";

export { extractGeoJsonCenter };

export function mapLocationFreshness(value: string): LocationFreshness {
  if (value === "fresh" || value === "current") return "current";
  if (value === "stale") return "stale";
  return "unavailable";
}

export function mapHazardExposure(value: string): GeoRiskStatus {
  if (value === "exposed") return "exposed";
  if (value === "outside_mapped_zone" || value === "outside") return "outside_mapped_zone";
  return "unknown";
}

export function mapSafetyStatus(value: string): SafetyStatus {
  if (value === "sos") return "sos";
  if (value === "safe") return "safe";
  return "unconfirmed";
}

function formatFallbackParentName(groupKey: string, districtNames: string[]): string {
  if (groupKey.startsWith("kab-") || groupKey.startsWith("city-")) {
    const tail = groupKey.replace(/^(kab|city)-/, "").replace(/[-_]+/g, " ");
    if (tail.length > 0) return `Wilayah ${tail.charAt(0).toUpperCase()}${tail.slice(1)}`;
  }
  return districtNames.length > 0 ? `Wilayah Tugas (${districtNames.slice(0, 2).join(", ")})` : `Wilayah ${groupKey}`;
}

function averageCenters(
  items: Array<{ centerLat: number | null; centerLng: number | null }>
): { lat: number; lng: number } | null {
  const valid = items.filter(
    (i): i is { centerLat: number; centerLng: number } =>
      i.centerLat !== null &&
      i.centerLng !== null &&
      Number.isFinite(i.centerLat) &&
      Number.isFinite(i.centerLng)
  );
  if (valid.length === 0) return null;
  return {
    lat: Number((valid.reduce((acc, i) => acc + i.centerLat, 0) / valid.length).toFixed(6)),
    lng: Number((valid.reduce((acc, i) => acc + i.centerLng, 0) / valid.length).toFixed(6)),
  };
}

export function mapBackendRegionsToKabupatenOptions(regions: BackendOperatorRegion[]): KabupatenOption[] {
  const cities = regions.filter((r) => r.level === "city");
  const districts = regions.filter((r) => r.level === "district");
  const cityIds = new Set(cities.map((c) => c.id));
  const byParent = new Map<string, KecamatanOption[]>();
  const orphans = new Map<string, { districts: KecamatanOption[]; dataMode: "live" | "simulation" }>();

  for (const d of districts) {
    const center = extractGeoJsonCenter(d.boundary);
    const opt: KecamatanOption = {
      id: d.id,
      name: d.name,
      centerLat: center?.lat ?? null,
      centerLng: center?.lng ?? null,
      parentId: d.parent_id,
      ...(d.boundary != null ? { boundary: d.boundary } : {}),
    };
    if (d.parent_id && cityIds.has(d.parent_id)) {
      const list = byParent.get(d.parent_id) ?? [];
      list.push(opt);
      byParent.set(d.parent_id, list);
    } else {
      const key = d.parent_id ?? d.id;
      const g = orphans.get(key) ?? { districts: [], dataMode: d.data_mode };
      g.districts.push(opt);
      orphans.set(key, g);
    }
  }

  const result: KabupatenOption[] = cities.map((c) => {
    const kecList = byParent.get(c.id) ?? [];
    const center = extractGeoJsonCenter(c.boundary) ?? averageCenters(kecList);
    return {
      id: c.id,
      name: c.name,
      province: c.source,
      centerLat: center?.lat ?? null,
      centerLng: center?.lng ?? null,
      kecamatan: kecList,
      dataMode: c.data_mode,
      ...(c.boundary != null ? { boundary: c.boundary } : {}),
    };
  });

  for (const [key, g] of orphans.entries()) {
    const avg = averageCenters(g.districts);
    result.push({
      id: key,
      name: formatFallbackParentName(key, g.districts.map((d) => d.name)),
      province: "",
      centerLat: avg?.lat ?? null,
      centerLng: avg?.lng ?? null,
      kecamatan: g.districts,
      dataMode: g.dataMode,
    });
  }
  return result;
}

export function mapBackendCounts(c: BackendMonitoringCounts): OperatorMonitoringCounts {
  return { users: c.users, families: c.families, safe: c.safe, sos: c.sos, unconfirmed: c.unconfirmed, gpsStale: c.gps_stale };
}

export function mapBackendHazardSourceStatus(feed: BackendHazardFeed): OperatorHazardSourceStatus {
  return {
    feed: feed.feed, source: feed.source, dataMode: feed.data_mode,
    status: feed.status, stale: feed.stale, fetchedAt: feed.fetched_at, coverage: feed.coverage,
  };
}

export function mapBackendHazardFeed(feed: BackendHazardFeed): OperatorHazardFeed {
  return {
    ...mapBackendHazardSourceStatus(feed),
    items: (feed.items ?? []).map((item) => ({
      id: item.id, title: item.title, lat: item.lat, lng: item.lng,
      level: item.level ?? null, magnitude: item.magnitude ?? null,
      tsunami: item.tsunami ?? null, occurredAt: item.occurred_at ?? null,
    })),
  };
}

function mapHazardType(feedName: string, item: BackendHazardItem): MagmaHazardType {
  if (feedName === "volcanoes") return "volcano";
  if (feedName === "earthquakes") return item.tsunami ? "tsunami" : "earthquake";
  return "landslide";
}

function mapHazardAlertLevel(item: BackendHazardItem): MagmaAlertLevel {
  if (item.tsunami) return "awas";
  if (typeof item.level === "number") {
    if (item.level >= 4) return "awas";
    if (item.level === 3) return "siaga";
    return item.level === 2 ? "waspada" : "normal";
  }
  if (typeof item.magnitude === "number") {
    if (item.magnitude >= 6.5) return "awas";
    if (item.magnitude >= 5.5) return "siaga";
    return item.magnitude >= 4.0 ? "waspada" : "normal";
  }
  return "waspada";
}

export function mapBackendHazardFeedsToRecords(feeds: BackendHazardFeed[]): MagmaHazardRecord[] {
  const records: MagmaHazardRecord[] = [];
  for (const feed of feeds) {
    for (const item of feed.items ?? []) {
      if (item.lat === null || item.lng === null || !Number.isFinite(item.lat) || !Number.isFinite(item.lng)) continue;
      records.push({
        id: item.id, type: mapHazardType(feed.feed, item), title: item.title,
        alertLevel: mapHazardAlertLevel(item), kabupatenId: "",
        latitude: item.lat, longitude: item.lng, recommendedRadiusKm: null,
        summary: item.title, sourceLabel: feed.source,
        updatedAt: item.occurred_at ?? feed.fetched_at ?? new Date(0).toISOString(),
        isSimulated: feed.data_mode === "simulation",
      });
    }
  }
  return records;
}

export type RegionLookupMap = ReadonlyMap<string, { name: string; parentId: string | null }>;

export function buildRegionLookupMap(regions: BackendOperatorRegion[]): RegionLookupMap {
  const map = new Map<string, { name: string; parentId: string | null }>();
  for (const region of regions) map.set(region.id, { name: region.name, parentId: region.parent_id });
  return map;
}

export function mapBackendMemberToFamilyMemberRecord(
  member: BackendMonitoringMember,
  regionIndex?: RegionLookupMap
): FamilyMemberRecord {
  const distMeta = regionIndex?.get(member.district_id);
  const maskedPhone = member.phone_e164?.trim() || member.masked_phone?.trim() || null;
  const emergencyContact = member.emergency_contact?.trim() || null;
  return {
    id: member.user_id, userId: member.user_id, displayName: member.display_name,
    maskedPhone, emergencyContact, hasSmsConsent: false,
    safetyStatus: mapSafetyStatus(member.safety_status),
    checkInNote: null, checkInAt: null,
    geoRisk: mapHazardExposure(member.hazard_exposure), exposedHazardTitle: null,
    location: {
      latitude: member.lat, longitude: member.lng, accuracyMeters: null,
      recordedAt: member.recorded_at, freshness: mapLocationFreshness(member.location_freshness),
      kabupatenId: distMeta?.parentId ?? null, kecamatanId: member.district_id,
      locationLabel: distMeta?.name ?? member.district_id,
    },
    isSimulated: false,
  };
}

export function mapBackendMapFeatureToFamilyMemberRecord(
  feature: BackendMonitoringMapFeature,
  regions?: BackendOperatorRegion[]
): FamilyMemberRecord {
  const [lng, lat] = feature.geometry.coordinates;
  const matched = regions ? findRegionForCoordinate(lat, lng, regions) : null;
  const props = feature.properties;
  return {
    id: props.user_id, userId: props.user_id, displayName: `Warga ${props.user_id.slice(0, 8)}`,
    maskedPhone: null, hasSmsConsent: false,
    safetyStatus: mapSafetyStatus(props.safety_status),
    checkInNote: null, checkInAt: null,
    geoRisk: mapHazardExposure(props.hazard_exposure), exposedHazardTitle: null,
    location: {
      latitude: lat, longitude: lng, accuracyMeters: null, recordedAt: null,
      freshness: mapLocationFreshness(props.location_freshness),
      kabupatenId: matched?.parent_id ?? null, kecamatanId: matched?.id ?? null,
      locationLabel: matched?.name ?? "Lokasi terpantau",
    },
    isSimulated: false,
  };
}

export function mapBackendFamilySummary(
  family: BackendMonitoringFamily,
  regionIndex?: RegionLookupMap
): OperatorFamilySummary {
  return {
    id: family.id, name: family.name, coverageComplete: family.coverage_complete,
    safetyStatus: mapSafetyStatus(family.safety_status), visibleMembersCount: family.visible_members,
    members: family.members ? family.members.map((m) => mapBackendMemberToFamilyMemberRecord(m, regionIndex)) : undefined,
  };
}

export function mapBackendFamilySummaryToCircle(
  family: OperatorFamilySummary,
  members: FamilyMemberRecord[] = [],
  asOf?: string
): FamilyCircleRecord {
  const latestMemberTime = members.reduce<string>((latest, m) => {
    const candidate = m.location.recordedAt ?? "";
    return candidate > latest ? candidate : latest;
  }, "");
  return {
    id: family.id, code: family.id.slice(0, 8).toUpperCase(), name: family.name,
    homeKecamatanName: members[0]?.location.locationLabel ?? "Wilayah Terpantau",
    memberIds: members.map((m) => m.id),
    hasOutOfScopeMembers: !family.coverageComplete, outOfScopeCount: family.coverageComplete ? 0 : 1,
    lastUpdatedAt: latestMemberTime || asOf || new Date().toISOString(), isSimulated: false,
    coverageComplete: family.coverageComplete, visibleMembersCount: family.visibleMembersCount,
    safetyStatus: family.safetyStatus,
  };
}

export function mapBackendDashboardToSnapshot(
  payload: BackendMonitoringDashboardPayload,
  sourceMode: OperatorDataSourceMode = "live"
): OperatorDashboardSnapshot {
  const districts: Record<string, OperatorMonitoringCounts> = {};
  for (const [id, counts] of Object.entries(payload.districts)) districts[id] = mapBackendCounts(counts);
  return {
    sourceMode, asOf: payload.as_of, freshnessCutoff: payload.freshness_cutoff,
    kpi: mapBackendCounts(payload.kpi), districts, locationUnknown: payload.location_unknown,
    hazardSources: payload.hazard_sources.map(mapBackendHazardSourceStatus),
  };
}

export function mapBackendMapToSnapshot(
  payload: BackendMonitoringMapPayload,
  zoom: number,
  sourceMode: OperatorDataSourceMode = "live"
): OperatorMapSnapshot {
  return {
    sourceMode, asOf: payload.as_of, kpi: mapBackendCounts(payload.kpi),
    regions: mapBackendRegionsToKabupatenOptions(payload.regions),
    visibleByDistrict: payload.visible_by_district,
    hazardFeeds: payload.hazard_feeds.map(mapBackendHazardFeed),
    hazards: mapBackendHazardFeedsToRecords(payload.hazard_feeds),
    members: payload.members.features.map((f) => mapBackendMapFeatureToFamilyMemberRecord(f, payload.regions)),
    zoom, detailedMembersIncluded: zoom >= 12,
  };
}

export function mapBackendFamilyPageToOperatorPage(
  payload: BackendMonitoringFamilyPagePayload,
  options: { sourceMode?: OperatorDataSourceMode; statusFilterApplied?: boolean } = {}
): OperatorFamiliesPage {
  return {
    sourceMode: options.sourceMode ?? "live", asOf: payload.as_of,
    families: payload.families.map((f) => mapBackendFamilySummary(f)),
    nextCursor: payload.next_cursor, statusFilterApplied: options.statusFilterApplied ?? true,
  };
}

export function mapBackendFamilyDetailToOperatorDetail(
  payload: BackendMonitoringFamilyDetailPayload,
  regions: BackendOperatorRegion[] = [],
  sourceMode: OperatorDataSourceMode = "live"
): OperatorFamilyDetail {
  const regionIndex = buildRegionLookupMap(regions);
  const members = payload.members.map((m) => mapBackendMemberToFamilyMemberRecord(m, regionIndex));
  const summary = mapBackendFamilySummary(payload, regionIndex);
  summary.members = members;
  return { sourceMode, family: summary, members };
}

export function mapBackendHazardLayersToSnapshot(
  payload: BackendHazardLayersPayload,
  sourceMode: OperatorDataSourceMode = "live"
): OperatorHazardLayersSnapshot {
  return {
    sourceMode,
    feeds: payload.feeds.map(mapBackendHazardFeed),
    hazards: mapBackendHazardFeedsToRecords(payload.feeds),
    wmsStatus: payload.wms.status,
  };
}
