import type L from "leaflet";
import { extractGeoJsonPolygonRings } from "@/lib/api/mappers/operatorGeoJsonHelpers";
import { computePointDistanceKm, isValidCoordinatePair } from "@/lib/geo/distanceCalc";
import type {
  KabupatenOption,
  MagmaHazardRecord,
  RegionFilterState,
} from "@/types/cuak";
import type { MagmaEarthquakeItem, MagmaVolcanoItem } from "@/types/magma";

const DUPLICATE_HAZARD_DISTANCE_KM = 5;

function normalizeVolcanoName(raw: string): string {
  return raw
    .trim()
    .replace(/^(g\.|gunung)\s+/i, "")
    .replace(/\s*\(.*?\)\s*/g, "")
    .trim()
    .toLowerCase();
}

export function filterNonDuplicateScopedHazards(
  hazards: readonly MagmaHazardRecord[],
  volcanoes: readonly MagmaVolcanoItem[],
  earthquakes: readonly MagmaEarthquakeItem[]
): MagmaHazardRecord[] {
  if (volcanoes.length === 0 && earthquakes.length === 0) {
    return [...hazards];
  }

  return hazards.filter((hazard) => {
    if (hazard.type === "landslide") {
      return true;
    }

    if (hazard.type === "volcano" && volcanoes.length > 0) {
      const normalizedTitle = normalizeVolcanoName(hazard.title);
      const isDuplicateVolcano = volcanoes.some((v) => {
        if (normalizeVolcanoName(v.name) === normalizedTitle) {
          return true;
        }
        if (
          isValidCoordinatePair(hazard.latitude, hazard.longitude) &&
          isValidCoordinatePair(v.latitude, v.longitude)
        ) {
          const dist = computePointDistanceKm(
            hazard.latitude,
            hazard.longitude,
            v.latitude,
            v.longitude
          );
          return dist !== null && dist <= DUPLICATE_HAZARD_DISTANCE_KM;
        }
        return false;
      });
      return !isDuplicateVolcano;
    }

    if (
      (hazard.type === "earthquake" || hazard.type === "tsunami") &&
      earthquakes.length > 0
    ) {
      const isDuplicateEq = earthquakes.some((eq) => {
        if (eq.id === hazard.id) return true;
        if (
          isValidCoordinatePair(hazard.latitude, hazard.longitude) &&
          isValidCoordinatePair(eq.latitude, eq.longitude)
        ) {
          const dist = computePointDistanceKm(
            hazard.latitude,
            hazard.longitude,
            eq.latitude,
            eq.longitude
          );
          return dist !== null && dist <= DUPLICATE_HAZARD_DISTANCE_KM;
        }
        return false;
      });
      return !isDuplicateEq;
    }

    return true;
  });
}

export interface ScopedHazardAttribution {
  badgeText: string;
  isNonOfficial: boolean;
}

export function getScopedHazardAttribution(
  hazard: MagmaHazardRecord
): ScopedHazardAttribution {
  const isNonOfficial = hazard.isSimulated === true;
  const trimmedSource = hazard.sourceLabel.trim();
  const badgeText = isNonOfficial
    ? trimmedSource || "Referensi Uji (Non-Resmi)"
    : trimmedSource || "Feed Bahaya Operator";
  return { badgeText, isNonOfficial };
}

export function syncRegionBoundaryGroup(
  leaflet: typeof L,
  group: L.LayerGroup,
  allowedRegions: readonly KabupatenOption[],
  filter: RegionFilterState
): void {
  group.clearLayers();
  const hasDistrictFilter = filter.kecamatanId !== "all";
  const hasCityFilter = filter.kabupatenId !== "all";

  for (const kab of allowedRegions) {
    const isSelectedKab = hasCityFilter && kab.id === filter.kabupatenId;
    const kabPolys = extractGeoJsonPolygonRings(kab.boundary);
    for (const rings of kabPolys) {
      const isFocusedKab = isSelectedKab && !hasDistrictFilter;
      leaflet
        .polygon(rings, {
          color: isFocusedKab ? "#111a4a" : "#475569",
          weight: isFocusedKab ? 2.4 : hasCityFilter ? 1.1 : 1.8,
          dashArray: isFocusedKab ? undefined : "4 4",
          fillColor: "#111a4a",
          fillOpacity: isFocusedKab ? 0.07 : hasCityFilter ? 0.015 : 0.04,
          interactive: false,
        })
        .addTo(group);
    }

    for (const kec of kab.kecamatan) {
      const isSelectedKec =
        hasDistrictFilter && kec.id === filter.kecamatanId;
      const kecPolys = extractGeoJsonPolygonRings(kec.boundary);
      for (const rings of kecPolys) {
        leaflet
          .polygon(rings, {
            color: isSelectedKec
              ? "#111a4a"
              : isSelectedKab
                ? "#475569"
                : "#5b5f6a",
            weight: isSelectedKec ? 2.5 : isSelectedKab ? 1.4 : 1,
            dashArray: isSelectedKec ? undefined : "3 3",
            fillColor: isSelectedKec ? "#ec652b" : "#111a4a",
            fillOpacity: isSelectedKec ? 0.08 : isSelectedKab ? 0.03 : 0.01,
            interactive: false,
          })
          .addTo(group);
      }
    }
  }
}
