import test from "node:test";
import assert from "node:assert/strict";

import {
  ALLOWED_VSI_WORKSPACES,
  CARTO_POSITRON_URL,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  VSI_WMS_CATALOG,
  VSI_WMS_ENDPOINT,
  buildVsiWmsTileOptions,
  isValidWorkspaceQualifiedLayer,
} from "../lib/geo/wmsConfig.ts";
import { isWithinIndonesiaBounds } from "../lib/geo/indonesiaBounds.ts";
import { parseCartoTileParams } from "../lib/geo/cartoTileParams.ts";
import {
  calculateMemberHazardDistances,
  computePointDistanceKm,
  formatDistanceKm,
  isValidCoordinatePair,
} from "../lib/geo/distanceCalc.ts";

function makeMember(overrides = {}) {
  const location = {
    latitude: -8.176,
    longitude: 112.948,
    accuracyMeters: 25,
    recordedAt: "2026-12-11T07:00:00Z",
    freshness: "current",
    kabupatenId: "lumajang",
    kecamatanId: "pronojowo",
    locationLabel: "Pronojiwo",
    ...overrides.location,
  };
  return {
    id: "mem-01", userId: "user-01", displayName: "Warga Uji",
    maskedPhone: "+62812****001", hasSmsConsent: true, safetyStatus: "unconfirmed",
    checkInNote: null, checkInAt: null, geoRisk: "unknown",
    exposedHazardTitle: null, isSimulated: true, ...overrides, location,
  };
}

function makeHazard(overrides = {}) {
  return {
    id: "haz-semeru", type: "volcano", title: "G. Semeru", alertLevel: "siaga",
    kabupatenId: "lumajang", latitude: -8.108, longitude: 112.922,
    recommendedRadiusKm: 8, summary: "Aktivitas vulkanik",
    sourceLabel: "MAGMA Indonesia (Simulasi)", updatedAt: "2026-12-11T07:00:00Z",
    isSimulated: true, ...overrides,
  };
}

test("WMS Config: endpoint and catalog invariants", () => {
  assert.equal(
    VSI_WMS_ENDPOINT,
    "https://vsi.esdm.go.id/data/api/public/geohazard/map-layer/wms"
  );
  assert.ok(ALLOWED_VSI_WORKSPACES.includes("pmbgi"));
  assert.ok(ALLOWED_VSI_WORKSPACES.includes("stakeholder_pvmbg"));
  assert.ok(VSI_WMS_CATALOG.length >= 2);
  assert.ok(VSI_WMS_CATALOG.some((s) => s.qualifiedName === "pmbgi:krb_tsunami_indonesia"));
  assert.ok(VSI_WMS_CATALOG.some((s) => s.qualifiedName === "stakeholder_pvmbg:Jabar_Zonasi"));
  for (const spec of VSI_WMS_CATALOG) {
    assert.equal(isValidWorkspaceQualifiedLayer(spec.qualifiedName), true);
    assert.equal(isValidWorkspaceQualifiedLayer(spec.id), true);
    assert.ok(ALLOWED_VSI_WORKSPACES.includes(spec.workspace));
    assert.equal(spec.qualifiedName, `${spec.workspace}:${spec.layerName}`);
  }
  assert.deepEqual([...DEFAULT_MAP_CENTER], [-2.5, 118.0]);
  assert.equal(isWithinIndonesiaBounds(DEFAULT_MAP_CENTER[0], DEFAULT_MAP_CENTER[1]), true);
  assert.equal(DEFAULT_MAP_ZOOM, 5);
});

test("WMS Config: isValidWorkspaceQualifiedLayer validation", () => {
  assert.equal(isValidWorkspaceQualifiedLayer("pmbgi:krb_tsunami_indonesia"), true);
  assert.equal(isValidWorkspaceQualifiedLayer("stakeholder_pvmbg:Jabar_Zonasi"), true);

  const invalidNames = [
    "", "   ", " pmbgi:krb_tsunami_indonesia", "pmbgi:krb_tsunami_indonesia ",
    "krb_tsunami_indonesia", "evil:krb_tsunami_indonesia", "pmbgi:",
    ":krb_tsunami_indonesia", "pmbgi:a:b", "pmbgi:bad layer", null, undefined,
  ];
  for (const name of invalidNames) {
    assert.equal(isValidWorkspaceQualifiedLayer(name), false, `reject ${String(name)}`);
  }
});

test("WMS Config: buildVsiWmsTileOptions returns safe options and throws on invalid layers", () => {
  for (const layerId of ["pmbgi:krb_tsunami_indonesia", "stakeholder_pvmbg:Jabar_Zonasi"]) {
    const opts = buildVsiWmsTileOptions(layerId);
    assert.equal(opts.layers, layerId);
    assert.equal(opts.format, "image/png");
    assert.equal(opts.transparent, true);
    assert.equal(opts.version, "1.1.1");
    assert.equal(opts.tiled, true);
    assert.equal(opts.srs, "EPSG:3857");
    assert.ok(typeof opts.attribution === "string" && opts.attribution.length > 0);
    assert.equal("crossOrigin" in opts && opts.crossOrigin === true, false);
    assert.equal("request" in opts, false);
    assert.equal(JSON.stringify(opts).toLowerCase().includes("getcapabilities"), false);
  }

  const badLayers = ["", "krb_tsunami_indonesia", "evil:krb_tsunami_indonesia", "pmbgi:unlisted_layer", "pmbgi:a:b"];
  for (const layer of badLayers) {
    assert.throws(() => buildVsiWmsTileOptions(layer));
  }
});

test("Distance Calc: isValidCoordinatePair validates bounds and finite numbers", () => {
  const valid = [[-90, -180], [90, 180], [0, 0], [-8.108, 112.922]];
  for (const [lat, lng] of valid) {
    assert.equal(isValidCoordinatePair(lat, lng), true);
  }

  const invalid = [
    [null, 112.9], [-8.1, undefined], [NaN, 112.9], [-8.1, Infinity],
    [-Infinity, 0], [-90.001, 0], [90.001, 0], [0, -180.001], [0, 180.001],
  ];
  for (const [lat, lng] of invalid) {
    assert.equal(isValidCoordinatePair(lat, lng), false);
  }
});

test("Distance Calc: computePointDistanceKm and formatDistanceKm", () => {
  const semeruToMem01 = computePointDistanceKm(-8.108, 112.922, -8.176, 112.948);
  assert.ok(semeruToMem01 !== null);
  assert.ok(Math.abs(semeruToMem01 - 8.08) <= 0.1, `got ${semeruToMem01}`);
  assert.equal(computePointDistanceKm(-8.108, 112.922, -8.108, 112.922), 0);
  assert.equal(computePointDistanceKm(null, 112.922, -8.108, 112.922), null);
  assert.equal(computePointDistanceKm(-8.108, 112.922, NaN, 112.922), null);

  assert.equal(formatDistanceKm(0.5), "500 m (0.50 km)");
  assert.equal(formatDistanceKm(0), "0 m (0.00 km)");
  assert.equal(formatDistanceKm(1), "1.00 km");
  assert.equal(formatDistanceKm(8.084), "8.08 km");
  assert.equal(formatDistanceKm(-1), "Tidak tersedia");
  assert.equal(formatDistanceKm(NaN), "Tidak tersedia");
});

test("Distance Calc: unavailable GPS, null coordinates, stale GPS, and magmaUnavailable", () => {
  const hazard = makeHazard();
  const selectionCenter = { lat: -8.133, lng: 112.978 };

  const unavailableFreshness = makeMember({
    id: "mem-unavail",
    location: { freshness: "unavailable", latitude: -8.176, longitude: 112.948 },
  });
  const nullCoords = makeMember({
    id: "mem-null",
    location: { freshness: "current", latitude: null, longitude: null },
  });
  const staleMember = makeMember({
    id: "mem-stale",
    location: { freshness: "stale", latitude: -8.176, longitude: 112.948 },
  });

  const normal = calculateMemberHazardDistances(
    [unavailableFreshness, nullCoords, staleMember],
    [hazard],
    { selectionCenter }
  );
  const byId = Object.fromEntries(normal.map((r) => [r.memberId, r]));

  for (const id of ["mem-unavail", "mem-null"]) {
    assert.equal(byId[id].hasCoordinates, false);
    assert.equal(byId[id].distanceToTargetKm, null);
    assert.equal(byId[id].distanceToNearestKm, null);
    assert.equal(byId[id].withinRecommendedRadius, null);
    assert.equal(byId[id].distanceToSelectionCenterKm, null);
  }

  assert.equal(byId["mem-stale"].freshness, "stale");
  assert.equal(byId["mem-stale"].isSimulatedGps, true);
  assert.equal(byId["mem-stale"].isSimulatedHazard, true);
  assert.ok(byId["mem-stale"].distanceToTargetKm > 0);
  assert.ok(byId["mem-stale"].distanceToSelectionCenterKm > 0);

  const down = calculateMemberHazardDistances([staleMember], [hazard], {
    magmaUnavailable: true,
    selectionCenter,
  });
  assert.equal(down[0].distanceToTargetKm, null);
  assert.equal(down[0].nearestHazardId, null);
  assert.equal(down[0].distanceToNearestKm, null);
  assert.equal(down[0].withinRecommendedRadius, null);
  assert.ok(down[0].distanceToSelectionCenterKm > 0);
});

test("Distance Calc: selectedHazardId, tie-breaking, withinRecommendedRadius, and deterministic sort", () => {
  const hazB = makeHazard({
    id: "haz-b",
    latitude: -8.108,
    longitude: 112.922,
    recommendedRadiusKm: null,
  });
  const hazA = makeHazard({
    id: "haz-a",
    latitude: -8.108,
    longitude: 112.922,
    recommendedRadiusKm: 8.5,
  });
  const hazBoundary = makeHazard({
    id: "haz-exact",
    latitude: -8.1,
    longitude: 112.9,
    recommendedRadiusKm: 0,
  });

  const mNear = makeMember({
    id: "mem-near",
    safetyStatus: "safe",
    location: { latitude: -8.1, longitude: 112.9, freshness: "current" },
  });
  const mTieSafeStale = makeMember({
    id: "mem-d",
    safetyStatus: "safe",
    location: { latitude: -8.176, longitude: 112.948, freshness: "stale" },
  });
  const mTieUnconf = makeMember({
    id: "mem-c",
    safetyStatus: "unconfirmed",
    location: { latitude: -8.176, longitude: 112.948, freshness: "stale" },
  });
  const mTieSosB = makeMember({
    id: "mem-b",
    safetyStatus: "sos",
    location: { latitude: -8.176, longitude: 112.948, freshness: "current" },
  });
  const mTieSosA = makeMember({
    id: "mem-a",
    safetyStatus: "sos",
    location: { latitude: -8.176, longitude: 112.948, freshness: "current" },
  });
  const mTieSosStale = makeMember({
    id: "mem-e",
    safetyStatus: "sos",
    location: { latitude: -8.176, longitude: 112.948, freshness: "stale" },
  });
  const mUnlocated = makeMember({
    id: "mem-z",
    safetyStatus: "sos",
    location: { latitude: null, longitude: null, freshness: "unavailable" },
  });

  // Tie-breaking on nearest hazard when two hazards are at identical coords: haz-a < haz-b
  const tieNearest = calculateMemberHazardDistances([mTieSosA], [hazB, hazA]);
  assert.equal(tieNearest[0].nearestHazardId, "haz-a");
  assert.equal(tieNearest[0].targetHazardId, "haz-a");
  assert.equal(tieNearest[0].withinRecommendedRadius, true);

  // selectedHazardId overrides nearest hazard; null recommendedRadiusKm -> null flag
  const selected = calculateMemberHazardDistances([mTieSosA], [hazB, hazA], {
    selectedHazardId: "haz-b",
  });
  assert.equal(selected[0].targetHazardId, "haz-b");
  assert.equal(selected[0].nearestHazardId, "haz-a");
  assert.equal(selected[0].withinRecommendedRadius, null);

  // Boundary <= recommendedRadiusKm (0 <= 0 -> true) vs > recommendedRadiusKm
  const boundary = calculateMemberHazardDistances([mNear, mTieSosA], [hazBoundary]);
  assert.equal(boundary[0].memberId, "mem-near");
  assert.equal(boundary[0].distanceToTargetKm, 0);
  assert.equal(boundary[0].withinRecommendedRadius, true);
  assert.equal(boundary[1].withinRecommendedRadius, false);

  // Deterministic sort across repeated runs with reversed input order
  const input = [mUnlocated, mTieSafeStale, mTieSosStale, mTieUnconf, mTieSosB, mTieSosA, mNear];
  const run1 = calculateMemberHazardDistances(input, [hazB, hazA], { selectedHazardId: "haz-a" });
  const run2 = calculateMemberHazardDistances([...input].reverse(), [hazA, hazB], {
    selectedHazardId: "haz-a",
  });

  const expectedOrder = ["mem-near", "mem-a", "mem-b", "mem-e", "mem-c", "mem-d", "mem-z"];
  assert.deepEqual(run1.map((r) => r.memberId), expectedOrder);
  assert.deepEqual(run2.map((r) => r.memberId), expectedOrder);
});

test("CARTO Proxy Config & Tile Param Validation", () => {
  assert.equal(CARTO_POSITRON_URL, "/api/maps/carto/{z}/{x}/{y}{r}.png");
  assert.equal(CARTO_POSITRON_URL.includes("key="), false);
  assert.equal(CARTO_POSITRON_URL.includes("basemaps.cartocdn.com"), false);

  assert.deepEqual(parseCartoTileParams("11", "1666", "1070.png"), {
    z: 11,
    x: 1666,
    y: 1070,
    retina: false,
  });
  assert.deepEqual(parseCartoTileParams("11", "1666", "1070@2x.png"), {
    z: 11,
    x: 1666,
    y: 1070,
    retina: true,
  });

  const badTiles = [
    ["-1", "0", "0.png"],
    ["21", "0", "0.png"],
    ["2", "4", "0.png"],
    ["2", "0", "4.png"],
    ["11", "1666", "../1070.png"],
    ["11", "1666", "1070.jpg"],
    ["11", "1666", "1070.png?key=leak"],
  ];
  for (const [z, x, yFile] of badTiles) {
    assert.equal(parseCartoTileParams(z, x, yFile), null, `reject ${z}/${x}/${yFile}`);
  }
});
