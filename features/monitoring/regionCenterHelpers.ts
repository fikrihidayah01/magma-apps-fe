import { extractGeoJsonCenter } from "@/lib/api/mappers/operatorMappers";
import { OPERATIONAL_REGIONS } from "@/lib/data/operatorRegions";
import { isValidCoordinatePair } from "@/lib/geo/distanceCalc";
import type {
  FamilyMemberRecord,
  KabupatenOption,
  MagmaHazardRecord,
  RegionFilterState,
} from "@/types/cuak";

export function resolveRegionBoundaryOrCenter(region: {
  centerLat?: number;
  centerLng?: number;
  boundary?: unknown;
}): [number, number] | null {
  if (region.boundary != null) {
    const geoCenter = extractGeoJsonCenter(region.boundary);
    if (geoCenter && isValidCoordinatePair(geoCenter.lat, geoCenter.lng)) {
      return [geoCenter.lat, geoCenter.lng];
    }
  }
  if (isValidCoordinatePair(region.centerLat, region.centerLng)) {
    return [region.centerLat as number, region.centerLng as number];
  }
  return null;
}

function averageValidCenters(
  centers: Array<[number, number] | null>
): [number, number] | null {
  const valid = centers.filter(
    (point): point is [number, number] => point !== null
  );
  if (valid.length === 0) return null;
  if (valid.length === 1) return valid[0];
  const lat = Number(
    (valid.reduce((acc, [pointLat]) => acc + pointLat, 0) / valid.length).toFixed(6)
  );
  const lng = Number(
    (valid.reduce((acc, [, pointLng]) => acc + pointLng, 0) / valid.length).toFixed(6)
  );
  return [lat, lng];
}

function findDistrictCenterInRegions(
  kecamatanId: string,
  regions: readonly KabupatenOption[]
): [number, number] | null {
  for (const region of regions) {
    const kec = region.kecamatan.find((item) => item.id === kecamatanId);
    if (kec) {
      const center = resolveRegionBoundaryOrCenter(kec);
      if (center) return center;
    }
  }
  return null;
}

function resolveFromRegions(
  kabupatenId: string,
  kecamatanId: string,
  regions: readonly KabupatenOption[],
  allowAllCentroid: boolean
): [number, number] | null {
  if (regions.length === 0) return null;

  if (kabupatenId !== "all") {
    const kab = regions.find((region) => region.id === kabupatenId);
    if (kab) {
      if (kecamatanId !== "all") {
        const kec = kab.kecamatan.find((item) => item.id === kecamatanId);
        const kecCenter = kec ? resolveRegionBoundaryOrCenter(kec) : null;
        if (kecCenter) return kecCenter;
      }
      const kabCenter = resolveRegionBoundaryOrCenter(kab);
      if (kabCenter) return kabCenter;
      const avgKec = averageValidCenters(
        kab.kecamatan.map((item) => resolveRegionBoundaryOrCenter(item))
      );
      if (avgKec) return avgKec;
    }

    if (kecamatanId !== "all") {
      const foundDistrict = findDistrictCenterInRegions(kecamatanId, regions);
      if (foundDistrict) return foundDistrict;
    }

    const districtAsKab = findDistrictCenterInRegions(kabupatenId, regions);
    if (districtAsKab) return districtAsKab;
    return null;
  }

  if (kecamatanId !== "all") {
    return findDistrictCenterInRegions(kecamatanId, regions);
  }

  if (!allowAllCentroid) return null;
  return averageValidCenters(
    regions.map(
      (region) =>
        resolveRegionBoundaryOrCenter(region) ??
        averageValidCenters(
          region.kecamatan.map((item) => resolveRegionBoundaryOrCenter(item))
        )
    )
  );
}

export function getRegionCenterPoint(
  kabupatenId: string,
  kecamatanId: string,
  allowedRegions?: readonly KabupatenOption[]
): [number, number] | null {
  if (allowedRegions && allowedRegions.length > 0) {
    return resolveFromRegions(
      kabupatenId,
      kecamatanId,
      allowedRegions,
      true
    );
  }

  return resolveFromRegions(kabupatenId, kecamatanId, OPERATIONAL_REGIONS, false);
}

export function collectScopeFitPoints(params: {
  members: readonly FamilyMemberRecord[];
  hazards: readonly MagmaHazardRecord[];
  filter: RegionFilterState;
  showLocalFallbackHazards: boolean;
  allowedRegions?: readonly KabupatenOption[];
}): [number, number][] {
  const points: [number, number][] = [];

  for (const member of params.members) {
    if (
      member.location.freshness !== "unavailable" &&
      isValidCoordinatePair(member.location.latitude, member.location.longitude)
    ) {
      points.push([
        member.location.latitude as number,
        member.location.longitude as number,
      ]);
    }
  }

  if (
    params.filter.useRadiusFilter &&
    isValidCoordinatePair(
      params.filter.radiusCenterLat,
      params.filter.radiusCenterLng
    )
  ) {
    points.push([params.filter.radiusCenterLat, params.filter.radiusCenterLng]);
  }

  const regionCenter = getRegionCenterPoint(
    params.filter.kabupatenId,
    params.filter.kecamatanId,
    params.allowedRegions
  );
  if (points.length === 0 && regionCenter) {
    points.push(regionCenter);
  }

  if (points.length === 0 && params.showLocalFallbackHazards) {
    for (const hazard of params.hazards) {
      if (isValidCoordinatePair(hazard.latitude, hazard.longitude)) {
        points.push([hazard.latitude, hazard.longitude]);
      }
    }
  }

  return points;
}
