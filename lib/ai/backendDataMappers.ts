import type { RegionContextInput } from "@/lib/ai/knowledgeContracts";
import { haversineDistanceKm } from "@/lib/geo/hazardMath";
import type { BackendHazardFeed, BackendHazardItem } from "@/lib/validation/operatorSchemas";
import type { PiiSafeDynamicKnowledge } from "@/lib/validation/schemas";

const MAX_LIVE_HAZARD_ITEMS = 25;

const ALERT_RANK: Record<PiiSafeDynamicKnowledge["magmaHazards"][number]["alertLevel"], number> = {
  awas: 4,
  siaga: 3,
  waspada: 2,
  normal: 1,
};

export function sanitizeNonPiiText(raw: string): string {
  return raw
    .replace(/\bFC-[A-Z0-9-]+\b/gi, "[Wilayah]")
    .replace(/\+\*{2,}[\d\s\-*().]*\d/g, "[disensor]")
    .replace(/(?:\+62|62|08)[\d\s\-*().]{6,}\d/g, "[disensor]")
    .replace(/\+\d[\d\s\-*().]{6,}\d/g, "[disensor]")
    .replace(/\*{3,}/g, "")
    .replace(/-?\d{1,3}\.\d{3,}/g, "[koordinat]")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveLiveKabupatenName(
  kabupatenId: string,
  regionNamesById?: Record<string, string>
): string {
  if (kabupatenId === "all") return "Seluruh Wilayah Izin";
  const mapped = regionNamesById?.[kabupatenId]?.trim();
  if (mapped) return sanitizeNonPiiText(mapped) || "Wilayah";
  return sanitizeNonPiiText(kabupatenId) || "Wilayah";
}

export function resolveLiveDistrictName(
  districtId: string,
  districtNamesById?: Record<string, string>
): string {
  const override = districtNamesById?.[districtId]?.trim();
  if (override) return sanitizeNonPiiText(override) || "Kecamatan";
  return sanitizeNonPiiText(districtId) || "Kecamatan";
}

export function resolveLiveRegionLabel(
  input: RegionContextInput,
  regionNamesById?: Record<string, string>
): string {
  if (input.regionLabel?.trim()) {
    return sanitizeNonPiiText(input.regionLabel.trim()) || "Wilayah Scope Operator";
  }
  const mergedDistrictNames = {
    ...regionNamesById,
    ...input.districtNamesById,
  };
  if (input.kabupatenId === "all") {
    const names = input.allowedKabupatenIds
      .map((id) => resolveLiveKabupatenName(id, mergedDistrictNames))
      .join(", ");
    return names ? `Semua Wilayah Izin (${names})` : "Wilayah Scope Operator";
  }
  const kabName = resolveLiveKabupatenName(input.kabupatenId, mergedDistrictNames);
  if (input.kecamatanId === "all") {
    return `${kabName} (Semua Kecamatan)`;
  }
  return `${kabName}, ${resolveLiveDistrictName(input.kecamatanId, mergedDistrictNames)}`;
}

export function isDistrictKabupatenInput(input: RegionContextInput): boolean {
  if (input.kabupatenId === "all") return false;
  if (input.kabupatenLevel === "district") return true;
  if (input.kabupatenLevel === "city") return false;
  if (input.districtIds?.includes(input.kabupatenId)) return true;
  if (input.districtNamesById && input.kabupatenId in input.districtNamesById) return true;
  return input.kabupatenId.startsWith("kec-");
}

export function buildMonitoringFilterParams(
  input: RegionContextInput
): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  if (isDistrictKabupatenInput(input)) {
    if (input.kecamatanId === "all") params.district_id = input.kabupatenId;
  } else {
    const canSendCityId =
      input.kabupatenId !== "all" &&
      (input.allowedKabupatenIds.length === 0 ||
        input.allowedKabupatenIds.includes(input.kabupatenId) ||
        input.kabupatenLevel === "city" ||
        Boolean(input.allowedCityIds?.includes(input.kabupatenId)) ||
        input.kecamatanId === "all");
    if (canSendCityId) params.city_id = input.kabupatenId;
  }
  if (input.kecamatanId !== "all") params.district_id = input.kecamatanId;
  if (
    input.useRadiusFilter &&
    input.radiusCenterLat !== null &&
    input.radiusCenterLng !== null &&
    Number.isFinite(input.radiusCenterLat) &&
    Number.isFinite(input.radiusCenterLng) &&
    Number.isFinite(input.radiusKm)
  ) {
    params.center_lat = input.radiusCenterLat;
    params.center_lng = input.radiusCenterLng;
    params.radius_m = Math.min(100000, Math.max(1, Math.round(input.radiusKm * 1000)));
  }
  return params;
}

function mapHazardType(
  feedName: string,
  item: BackendHazardItem
): PiiSafeDynamicKnowledge["magmaHazards"][number]["type"] {
  if (feedName === "volcanoes") return "volcano";
  if (feedName === "earthquakes") return item.tsunami === true ? "tsunami" : "earthquake";
  return "landslide";
}

function mapHazardAlertLevel(
  feedName: string,
  item: BackendHazardItem
): PiiSafeDynamicKnowledge["magmaHazards"][number]["alertLevel"] {
  if (item.tsunami === true) return "awas";
  if (typeof item.level === "number") {
    if (item.level >= 4) return "awas";
    if (item.level === 3) return "siaga";
    return item.level === 2 ? "waspada" : "normal";
  }
  if (typeof item.magnitude === "number") {
    if (item.magnitude >= 6.0) return "siaga";
    return item.magnitude >= 4.5 ? "waspada" : "normal";
  }
  return feedName === "ground-movements" ? "waspada" : "normal";
}

function buildHazardSummary(
  feed: BackendHazardFeed,
  item: BackendHazardItem,
  alertLevel: PiiSafeDynamicKnowledge["magmaHazards"][number]["alertLevel"]
): string {
  const coverage = sanitizeNonPiiText(feed.coverage || "Indonesia");
  if (feed.feed === "volcanoes") {
    return `Aktivitas gunung api status ${alertLevel.toUpperCase()} pada cakupan ${coverage}. Status feed: ${feed.status}.`;
  }
  if (feed.feed === "earthquakes") {
    const magText =
      typeof item.magnitude === "number" && Number.isFinite(item.magnitude)
        ? `Magnitudo ${item.magnitude.toFixed(1)}. `
        : "";
    const tsunamiText = item.tsunami === true ? "Berpotensi tsunami. " : "";
    return `${tsunamiText}${magText}Cakupan ${coverage}. Status feed: ${feed.status}.`;
  }
  return `Potensi gerakan tanah pada cakupan ${coverage}. Status feed: ${feed.status}.`;
}

export function mapLiveHazards(
  feeds: BackendHazardFeed[],
  input: RegionContextInput,
  fallbackTimestamp: string,
  regionNamesById?: Record<string, string>
): PiiSafeDynamicKnowledge["magmaHazards"] {
  const scopeKabupatenName =
    input.kabupatenId !== "all"
      ? resolveLiveKabupatenName(input.kabupatenId, regionNamesById)
      : null;
  const candidates: Array<{
    hazard: PiiSafeDynamicKnowledge["magmaHazards"][number];
    rank: number;
    distanceKm: number;
  }> = [];

  for (const feed of feeds) {
    if (feed.status === "unavailable") continue;
    const baseSource = sanitizeNonPiiText(feed.source || "MAGMA Indonesia");
    const sourceLabel = feed.stale ? `${baseSource} (data tertunda)` : baseSource;
    const coverageLabel = sanitizeNonPiiText(feed.coverage || "Indonesia");

    for (const item of feed.items) {
      const alertLevel = mapHazardAlertLevel(feed.feed, item);
      const safeTitle = sanitizeNonPiiText(item.title) || "Informasi Bahaya Geologi";
      const hasValidCenter =
        input.radiusCenterLat !== null &&
        input.radiusCenterLng !== null &&
        Number.isFinite(input.radiusCenterLat) &&
        Number.isFinite(input.radiusCenterLng);
      const distanceKm =
        hasValidCenter &&
        typeof item.lat === "number" &&
        typeof item.lng === "number" &&
        Number.isFinite(item.lat) &&
        Number.isFinite(item.lng)
          ? haversineDistanceKm(
              input.radiusCenterLat as number,
              input.radiusCenterLng as number,
              item.lat,
              item.lng
            )
          : Number.POSITIVE_INFINITY;

      candidates.push({
        rank: ALERT_RANK[alertLevel],
        distanceKm,
        hazard: {
          title: safeTitle,
          type: mapHazardType(feed.feed, item),
          alertLevel,
          kabupatenName: scopeKabupatenName ?? (coverageLabel || "Indonesia"),
          recommendedRadiusKm: null,
          summary: buildHazardSummary(feed, item, alertLevel),
          sourceLabel,
          updatedAt: item.occurred_at ?? feed.fetched_at ?? fallbackTimestamp,
        },
      });
    }
  }

  candidates.sort((a, b) => (b.rank !== a.rank ? b.rank - a.rank : a.distanceKm - b.distanceKm));
  return candidates.slice(0, MAX_LIVE_HAZARD_ITEMS).map((entry) => entry.hazard);
}
