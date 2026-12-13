import type { BackendOperatorRegion } from "@/lib/auth/backendSchemas";

interface GeoBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  count: number;
}

function getGeoJsonDepth(type: unknown): number {
  switch (type) {
    case "Point":
      return 1;
    case "MultiPoint":
    case "LineString":
      return 2;
    case "MultiLineString":
    case "Polygon":
      return 3;
    case "MultiPolygon":
      return 4;
    default:
      return 0;
  }
}

function collectGeoJsonAtDepth(coords: unknown, depth: number, b: GeoBounds): void {
  if (!Array.isArray(coords) || coords.length === 0) return;
  if (depth === 1) {
    if (typeof coords[0] === "number" && typeof coords[1] === "number") {
      const [lng, lat] = coords as [number, number];
      if (
        Number.isFinite(lng) &&
        Number.isFinite(lat) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
      ) {
        b.minLat = Math.min(b.minLat, lat);
        b.maxLat = Math.max(b.maxLat, lat);
        b.minLng = Math.min(b.minLng, lng);
        b.maxLng = Math.max(b.maxLng, lng);
        b.count += 1;
      }
    }
    return;
  }
  for (const child of coords) {
    collectGeoJsonAtDepth(child, depth - 1, b);
  }
}

function collectGeoJsonGeometry(geo: unknown, b: GeoBounds): void {
  if (!geo || typeof geo !== "object") return;
  const typed = geo as {
    type?: unknown;
    coordinates?: unknown;
    geometry?: unknown;
    features?: unknown;
  };
  if (typed.type === "Feature") {
    collectGeoJsonGeometry(typed.geometry, b);
    return;
  }
  if (typed.type === "FeatureCollection") {
    if (Array.isArray(typed.features)) {
      for (const feature of typed.features) {
        collectGeoJsonGeometry(feature, b);
      }
    }
    return;
  }
  if (typed.type === "Polygon" || typed.type === "MultiPolygon") {
    for (const poly of extractGeoJsonPolygonRings(typed)) {
      for (const ring of poly) {
        for (const [lat, lng] of ring) {
          b.minLat = Math.min(b.minLat, lat);
          b.maxLat = Math.max(b.maxLat, lat);
          b.minLng = Math.min(b.minLng, lng);
          b.maxLng = Math.max(b.maxLng, lng);
          b.count += 1;
        }
      }
    }
    return;
  }
  const depth = getGeoJsonDepth(typed.type);
  if (depth > 0) {
    collectGeoJsonAtDepth(typed.coordinates, depth, b);
  }
}

export interface GeoBoundsBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export function extractGeoJsonBounds(boundary: unknown): GeoBoundsBox | null {
  const b: GeoBounds = {
    minLat: Infinity,
    maxLat: -Infinity,
    minLng: Infinity,
    maxLng: -Infinity,
    count: 0,
  };
  collectGeoJsonGeometry(boundary, b);
  if (b.count === 0) return null;
  return {
    minLat: b.minLat,
    maxLat: b.maxLat,
    minLng: b.minLng,
    maxLng: b.maxLng,
  };
}

function parseRingLatLng(ring: unknown): [number, number][] | null {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const parsed: [number, number][] = [];
  for (const pt of ring) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const lng = pt[0];
    const lat = pt[1];
    if (
      typeof lng === "number" &&
      typeof lat === "number" &&
      Number.isFinite(lng) &&
      Number.isFinite(lat) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      parsed.push([lat, lng]);
    }
  }
  return parsed.length >= 3 ? parsed : null;
}

function parsePolygonRings(coords: unknown): [number, number][][] | null {
  if (!Array.isArray(coords) || coords.length === 0) return null;
  const outer = parseRingLatLng(coords[0]);
  if (!outer) return null;
  const rings: [number, number][][] = [outer];
  for (let i = 1; i < coords.length; i += 1) {
    const hole = parseRingLatLng(coords[i]);
    if (hole) rings.push(hole);
  }
  return rings;
}

export function extractGeoJsonPolygonRings(
  boundary: unknown
): [number, number][][][] {
  if (!boundary || typeof boundary !== "object") return [];
  const typed = boundary as {
    type?: unknown;
    coordinates?: unknown;
    geometry?: unknown;
    features?: unknown;
  };
  if (typed.type === "Feature") {
    return extractGeoJsonPolygonRings(typed.geometry);
  }
  if (typed.type === "FeatureCollection") {
    if (!Array.isArray(typed.features)) return [];
    const out: [number, number][][][] = [];
    for (const feature of typed.features) {
      out.push(...extractGeoJsonPolygonRings(feature));
    }
    return out;
  }
  if (typed.type === "Polygon") {
    const poly = parsePolygonRings(typed.coordinates);
    return poly ? [poly] : [];
  }
  if (typed.type === "MultiPolygon") {
    if (!Array.isArray(typed.coordinates)) return [];
    const out: [number, number][][][] = [];
    for (const polyCoords of typed.coordinates) {
      const poly = parsePolygonRings(polyCoords);
      if (poly) out.push(poly);
    }
    return out;
  }
  return [];
}

export function extractGeoJsonCenter(
  boundary: unknown
): { lat: number; lng: number } | null {
  const b = extractGeoJsonBounds(boundary);
  if (!b) return null;
  return {
    lat: Number(((b.minLat + b.maxLat) / 2).toFixed(6)),
    lng: Number(((b.minLng + b.maxLng) / 2).toFixed(6)),
  };
}

function isPointInRing(lng: number, lat: number, ring: unknown): boolean {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i] as unknown[];
    const b = ring[j] as unknown[];
    if (!Array.isArray(a) || !Array.isArray(b)) continue;
    const [xi, yi, xj, yj] = [a[0], a[1], b[0], b[1]];
    if (
      typeof xi !== "number" ||
      typeof yi !== "number" ||
      typeof xj !== "number" ||
      typeof yj !== "number"
    ) {
      continue;
    }
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function isPointInPoly(lng: number, lat: number, poly: unknown): boolean {
  if (!Array.isArray(poly) || poly.length === 0 || !isPointInRing(lng, lat, poly[0])) {
    return false;
  }
  return poly.slice(1).every((hole) => !isPointInRing(lng, lat, hole));
}

export function findRegionForCoordinate(
  lat: number,
  lng: number,
  regions: BackendOperatorRegion[]
): BackendOperatorRegion | null {
  for (const r of regions) {
    if (r.level !== "district" || !r.boundary || typeof r.boundary !== "object") {
      continue;
    }
    const geo = r.boundary as { type?: unknown; coordinates?: unknown };
    if (geo.type === "Polygon" && isPointInPoly(lng, lat, geo.coordinates)) return r;
    if (
      geo.type === "MultiPolygon" &&
      Array.isArray(geo.coordinates) &&
      geo.coordinates.some((p) => isPointInPoly(lng, lat, p))
    ) {
      return r;
    }
  }
  return null;
}
