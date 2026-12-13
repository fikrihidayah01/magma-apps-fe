import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateMemberHazardDistances,
  computePointDistanceKm,
  haversineDistanceKm as distHaversine,
  isValidCoordinatePair,
} from "../lib/geo/distanceCalc.ts";
import {
  getUniqueMembers,
  haversineDistanceKm as mathHaversine,
  isMemberInScope,
} from "../lib/geo/hazardMath.ts";
import {
  buildVsiWmsTileOptions,
  getVsiWmsLayerSpec,
  isValidWorkspaceQualifiedLayer,
} from "../lib/geo/wmsConfig.ts";

function makeMember(overrides = {}) {
  const location = {
    latitude: -8.176,
    longitude: 112.948,
    accuracyMeters: 25,
    recordedAt: "2026-12-10T21:00:00+07:00",
    freshness: "current",
    kabupatenId: "kab-lumajang",
    kecamatanId: "kec-pronojiwo",
    locationLabel: "Pronojiwo",
    ...overrides.location,
  };
  return {
    id: "mem-test",
    userId: "usr-test",
    displayName: "Warga Uji",
    maskedPhone: "+62 812-****-0001",
    hasSmsConsent: true,
    safetyStatus: "unconfirmed",
    checkInNote: null,
    checkInAt: null,
    geoRisk: "unknown",
    exposedHazardTitle: null,
    isSimulated: true,
    ...overrides,
    location,
  };
}

function makeHazard(overrides = {}) {
  return {
    id: "haz-test",
    type: "volcano",
    title: "G. Uji",
    alertLevel: "siaga",
    kabupatenId: "kab-lumajang",
    latitude: -8.108,
    longitude: 112.922,
    recommendedRadiusKm: 8,
    summary: "Ringkasan uji",
    sourceLabel: "MAGMA Indonesia (Simulasi MVP)",
    updatedAt: "2026-12-10T21:10:00+07:00",
    isSimulated: true,
    ...overrides,
  };
}

test("Differential: distanceCalc.haversineDistanceKm matches hazardMath.haversineDistanceKm", () => {
  const pairs = [
    [-8.108, 112.922, -8.176, 112.948],
    [0, 0, 0, 0],
    [0, 0, 0, 180],
    [-90, -180, 90, 180],
    [-7.541, 110.446, -7.624, 110.451],
  ];

  for (const [lat1, lng1, lat2, lng2] of pairs) {
    const d1 = distHaversine(lat1, lng1, lat2, lng2);
    const d2 = mathHaversine(lat1, lng1, lat2, lng2);
    assert.equal(d1, d2);
  }
});

test("Boundary: antipodal coordinates must not produce NaN in Haversine or distance calculations", () => {
  const lat1 = -38.629632;
  const lng1 = -85.037037;
  const lat2 = 38.629632;
  const lng2 = 94.962963;

  const dCalc = distHaversine(lat1, lng1, lat2, lng2);
  const dMath = mathHaversine(lat1, lng1, lat2, lng2);

  assert.equal(Number.isFinite(dCalc), true, `distanceCalc returned ${dCalc}`);
  assert.equal(Number.isFinite(dMath), true, `hazardMath returned ${dMath}`);
  assert.ok(Math.abs(dCalc - 20015.087) < 0.01, `expected ~20015.09 km, got ${dCalc}`);
});

test("Boundary: extreme valid coordinates, negative/zero radius, missing selectedHazardId, and magmaUnavailable", () => {
  assert.equal(isValidCoordinatePair(-90, -180), true);
  assert.equal(isValidCoordinatePair(90, 180), true);
  assert.equal(isValidCoordinatePair(0, 0), true);

  const poleDist = computePointDistanceKm(-90, -180, 90, 180);
  assert.ok(poleDist !== null && Math.abs(poleDist - 20015.087) < 0.01);

  const originMember = makeMember({
    id: "mem-origin",
    location: { latitude: 0, longitude: 0, freshness: "current" },
  });
  const negRadiusHazard = makeHazard({
    id: "haz-neg",
    latitude: 0,
    longitude: 0,
    recommendedRadiusKm: -5,
  });
  const zeroRadiusHazard = makeHazard({
    id: "haz-zero",
    latitude: 0,
    longitude: 0,
    recommendedRadiusKm: 0,
  });

  const negRes = calculateMemberHazardDistances([originMember], [negRadiusHazard]);
  assert.equal(negRes[0].distanceToTargetKm, 0);
  assert.equal(negRes[0].withinRecommendedRadius, false);

  const zeroRes = calculateMemberHazardDistances([originMember], [zeroRadiusHazard]);
  assert.equal(zeroRes[0].distanceToTargetKm, 0);
  assert.equal(zeroRes[0].withinRecommendedRadius, true);

  const missingSelection = calculateMemberHazardDistances(
    [originMember],
    [
      makeHazard({ id: "haz-far", latitude: 10, longitude: 10 }),
      makeHazard({ id: "haz-near", latitude: 0, longitude: 0 }),
    ],
    { selectedHazardId: "non-existent-hazard" }
  );
  assert.equal(missingSelection[0].targetHazardId, "haz-near");
  assert.equal(missingSelection[0].nearestHazardId, "haz-near");
  assert.equal(missingSelection[0].distanceToTargetKm, 0);

  const downNoCenter = calculateMemberHazardDistances([originMember], [zeroRadiusHazard], {
    magmaUnavailable: true,
    selectionCenter: null,
  });
  assert.equal(downNoCenter[0].distanceToTargetKm, null);
  assert.equal(downNoCenter[0].distanceToSelectionCenterKm, null);

  const downWithCenter = calculateMemberHazardDistances([originMember], [zeroRadiusHazard], {
    magmaUnavailable: true,
    selectionCenter: { lat: 0, lng: 1 },
  });
  assert.equal(downWithCenter[0].distanceToTargetKm, null);
  assert.ok(
    downWithCenter[0].distanceToSelectionCenterKm !== null &&
      downWithCenter[0].distanceToSelectionCenterKm > 110
  );
});

test("Dataset: inline Lumajang and Sleman member/hazard fixtures sort and evaluate radii accurately", () => {
  const lumajangScope = ["kab-lumajang", "kab-malang"];
  const fixtureMembers = [
    makeMember({
      id: "mem-01",
      userId: "usr-01",
      location: { latitude: -8.22, longitude: 112.95, freshness: "stale", kabupatenId: "kab-lumajang" },
    }),
    makeMember({
      id: "mem-02",
      userId: "usr-02",
      location: { latitude: -8.13, longitude: 112.94, freshness: "current", kabupatenId: "kab-lumajang" },
    }),
    makeMember({
      id: "mem-03",
      userId: "usr-03",
      location: { latitude: -8.15, longitude: 112.96, freshness: "current", kabupatenId: "kab-lumajang" },
    }),
    makeMember({
      id: "mem-06",
      userId: "usr-06",
      location: { latitude: null, longitude: null, freshness: "unavailable", kabupatenId: "kab-lumajang" },
    }),
    makeMember({
      id: "mem-10",
      userId: "usr-10",
      location: { latitude: -7.58, longitude: 110.44, freshness: "current", kabupatenId: "kab-sleman" },
    }),
    makeMember({
      id: "mem-11",
      userId: "usr-11",
      location: { latitude: -7.65, longitude: 110.43, freshness: "current", kabupatenId: "kab-sleman" },
    }),
  ];
  const fixtureHazards = [
    makeHazard({
      id: "magma-sim-semeru",
      kabupatenId: "kab-lumajang",
      latitude: -8.108,
      longitude: 112.922,
      recommendedRadiusKm: 8,
    }),
    makeHazard({
      id: "magma-sim-merapi",
      kabupatenId: "kab-sleman",
      latitude: -7.541,
      longitude: 110.446,
      recommendedRadiusKm: 7,
    }),
  ];

  const lumajangMembers = getUniqueMembers(
    fixtureMembers.filter((m) => isMemberInScope(m, lumajangScope))
  );
  const lumajangHazards = fixtureHazards.filter((h) =>
    lumajangScope.includes(h.kabupatenId)
  );
  const lmjRows = calculateMemberHazardDistances(lumajangMembers, lumajangHazards, {
    selectedHazardId: "magma-sim-semeru",
  });
  const lmjById = Object.fromEntries(lmjRows.map((r) => [r.memberId, r]));

  assert.equal(lmjRows.length, 4);
  assert.equal(lmjById["mem-02"].withinRecommendedRadius, true);
  assert.equal(lmjById["mem-01"].withinRecommendedRadius, false);
  assert.equal(lmjById["mem-01"].freshness, "stale");
  assert.ok(lmjById["mem-01"].distanceToTargetKm !== null && lmjById["mem-01"].distanceToTargetKm > 8);
  assert.equal(lmjById["mem-06"].hasCoordinates, false);
  assert.equal(lmjById["mem-06"].distanceToTargetKm, null);
  assert.equal(lmjRows[lmjRows.length - 1].memberId, "mem-06");

  const slemanScope = ["kab-sleman"];
  const slemanMembers = getUniqueMembers(
    fixtureMembers.filter((m) => isMemberInScope(m, slemanScope))
  );
  const slemanHazards = fixtureHazards.filter((h) =>
    slemanScope.includes(h.kabupatenId)
  );
  const slmRows = calculateMemberHazardDistances(slemanMembers, slemanHazards, {
    selectedHazardId: slemanHazards[0]?.id ?? null,
  });
  assert.equal(slmRows.length, 2);
  assert.equal(slmRows[0].memberId, "mem-10");
  assert.equal(slmRows[0].targetHazardId, "magma-sim-merapi");
  assert.equal(slmRows[1].memberId, "mem-11");
});

test("WMS Hygiene: rejects URL-encoded, query injection, newline, whitespace, and case-mismatch inputs", () => {
  const maliciousOrMalformed = [
    "pmbgi:krb_tsunami_indonesia?request=GetCapabilities",
    "pmbgi%3Akrb_tsunami_indonesia",
    "pmbgi:krb_tsunami_indonesia\n",
    "pmbgi:krb_tsunami_indonesia\r\n",
    "pmbgi:krb_tsunami_indonesia&layers=evil",
    "pmbgi:krb_tsunami_indonesia#frag",
    "PMBGI:krb_tsunami_indonesia",
    "pmbgi/krb_tsunami_indonesia",
    "pmbgi\\krb_tsunami_indonesia",
  ];

  for (const input of maliciousOrMalformed) {
    assert.equal(isValidWorkspaceQualifiedLayer(input), false, `should reject ${JSON.stringify(input)}`);
    assert.equal(getVsiWmsLayerSpec(input), null);
    assert.throws(() => buildVsiWmsTileOptions(input));
  }

  // Case mismatch on layer name passes regex/workspace check but is rejected by catalog lookup
  assert.equal(isValidWorkspaceQualifiedLayer("pmbgi:KRB_TSUNAMI_INDONESIA"), true);
  assert.equal(getVsiWmsLayerSpec("pmbgi:KRB_TSUNAMI_INDONESIA"), null);
  assert.throws(() => buildVsiWmsTileOptions("pmbgi:KRB_TSUNAMI_INDONESIA"));
});
