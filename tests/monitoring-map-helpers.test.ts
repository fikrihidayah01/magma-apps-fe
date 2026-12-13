import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  filterNonDuplicateScopedHazards,
  getScopedHazardAttribution,
} from "@/features/monitoring/regionBoundaryHelpers";
import { collectScopeFitPoints } from "@/features/monitoring/regionCenterHelpers";
import {
  extractGeoJsonBounds,
  extractGeoJsonPolygonRings,
} from "@/lib/api/mappers/operatorGeoJsonHelpers";
import type {
  KabupatenOption,
  MagmaHazardRecord,
  RegionFilterState,
} from "@/types/cuak";
import type { MagmaEarthquakeItem, MagmaVolcanoItem } from "@/types/magma";

function makeHazard(
  overrides: Partial<MagmaHazardRecord> = {}
): MagmaHazardRecord {
  return {
    id: "haz-1",
    type: "landslide",
    title: "Gerakan Tanah Pronojiwo",
    alertLevel: "waspada",
    kabupatenId: "3508",
    latitude: -8.21,
    longitude: 112.93,
    recommendedRadiusKm: null,
    summary: "Potensi gerakan tanah",
    sourceLabel: "PVMBG / Ground Movement",
    updatedAt: "2026-12-13T08:00:00Z",
    isSimulated: false,
    ...overrides,
  };
}

function makeVolcano(
  overrides: Partial<MagmaVolcanoItem> = {}
): MagmaVolcanoItem {
  return {
    code: "SMR",
    smithsonianId: 263300,
    name: "Semeru",
    regency: "Lumajang",
    province: "Jawa Timur",
    nearestCity: "Lumajang",
    elevationMasl: 3676,
    latitude: -8.108,
    longitude: 112.922,
    statusLevel: 3,
    alertLevel: "siaga",
    hasVona: true,
    sinceDate: "2026-12-01",
    sinceTimezone: "WIB",
    ...overrides,
  };
}

function makeEarthquake(
  overrides: Partial<MagmaEarthquakeItem> = {}
): MagmaEarthquakeItem {
  return {
    id: "eq-magma-1",
    title: "Gempa 5.2 SR",
    descriptionText: "Gempa terasa",
    recommendationText: "Waspada",
    localDatetime: "2026-12-13 10:00",
    timeZone: "WIB",
    magnitude: 5.2,
    depthKm: 10,
    latitude: -8.5,
    longitude: 112.9,
    locationLabel: "Selatan Lumajang",
    nearestCity: "Lumajang",
    intensityMmi: "III MMI",
    tsunamiPotential: false,
    shareUrl: null,
    ...overrides,
  };
}

describe("M2 Monitoring Map, GeoJSON Boundaries & Scoped Hazard Helpers", () => {
  it("extractGeoJsonPolygonRings & extractGeoJsonBounds validate RFC 7946 depths and swap [lng,lat] -> [lat,lng]", () => {
    const featurePolygon = {
      type: "Feature",
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [112.9, -8.2],
            [113.0, -8.2],
            [113.0, -8.1],
            [112.9, -8.1],
            [112.9, -8.2],
          ],
        ],
      },
    };
    const rings = extractGeoJsonPolygonRings(featurePolygon);
    assert.equal(rings.length, 1);
    assert.deepEqual(rings[0][0][0], [-8.2, 112.9]);
    assert.deepEqual(extractGeoJsonBounds(featurePolygon), {
      minLat: -8.2,
      maxLat: -8.1,
      minLng: 112.9,
      maxLng: 113.0,
    });

    const malformedDepthPolygon = {
      type: "Polygon",
      coordinates: [
        [112.9, -8.2],
        [113.0, -8.2],
        [113.0, -8.1],
      ],
    };
    assert.deepEqual(extractGeoJsonPolygonRings(malformedDepthPolygon), []);

    const partialInvalidRing = {
      type: "Polygon",
      coordinates: [
        [
          [200, -8.2],
          [113.0, -95],
          [113.0, -8.1],
          [112.9, -8.1],
        ],
      ],
    };
    assert.deepEqual(extractGeoJsonPolygonRings(partialInvalidRing), []);
    assert.equal(extractGeoJsonBounds(partialInvalidRing), null);

    const allOutOfRange = {
      type: "Polygon",
      coordinates: [
        [
          [200, -8.2],
          [113.0, -95],
          [-190, 92],
        ],
      ],
    };
    assert.deepEqual(extractGeoJsonPolygonRings(allOutOfRange), []);
    assert.equal(extractGeoJsonBounds(allOutOfRange), null);
  });

  it("filterNonDuplicateScopedHazards preserves landslides even when MAGMA volcanoes & earthquakes are loaded", () => {
    const landslide = makeHazard({ id: "ls-1", type: "landslide" });
    const dupVolcanoByName = makeHazard({
      id: "be-vol-1",
      type: "volcano",
      title: "G. Semeru",
      latitude: -8.11,
      longitude: 112.92,
    });
    const uniqueVolcano = makeHazard({
      id: "be-vol-2",
      type: "volcano",
      title: "G. Bromo",
      latitude: -7.942,
      longitude: 112.953,
    });
    const dupEqById = makeHazard({
      id: "eq-magma-1",
      type: "earthquake",
      title: "Gempa 5.2 SR",
      latitude: -8.5,
      longitude: 112.9,
    });

    const all = [landslide, dupVolcanoByName, uniqueVolcano, dupEqById];
    const filtered = filterNonDuplicateScopedHazards(
      all,
      [makeVolcano()],
      [makeEarthquake()]
    );
    assert.deepEqual(
      filtered.map((h) => h.id),
      ["ls-1", "be-vol-2"]
    );

    const whenMagmaEmpty = filterNonDuplicateScopedHazards(all, [], []);
    assert.equal(whenMagmaEmpty.length, 4);
  });

  it("getScopedHazardAttribution distinguishes live BE attribution from simulation", () => {
    assert.deepEqual(
      getScopedHazardAttribution(
        makeHazard({ sourceLabel: "MAGMA / BE Ground Movement", isSimulated: false })
      ),
      { badgeText: "MAGMA / BE Ground Movement", isNonOfficial: false }
    );
    assert.deepEqual(
      getScopedHazardAttribution(
        makeHazard({ sourceLabel: "", isSimulated: false })
      ),
      { badgeText: "Feed Bahaya Operator", isNonOfficial: false }
    );
    assert.deepEqual(
      getScopedHazardAttribution(
        makeHazard({ sourceLabel: "", isSimulated: true })
      ),
      { badgeText: "Referensi Uji (Non-Resmi)", isNonOfficial: true }
    );
  });

  it("collectScopeFitPoints prioritizes district boundary bounds and safely handles null centers", () => {
    const regions: KabupatenOption[] = [
      {
        id: "3508",
        name: "Kab. Lumajang",
        province: "Jawa Timur",
        centerLat: null,
        centerLng: null,
        boundary: {
          type: "Polygon",
          coordinates: [
            [
              [112.85, -8.3],
              [113.2, -8.3],
              [113.2, -7.95],
              [112.85, -7.95],
              [112.85, -8.3],
            ],
          ],
        },
        kecamatan: [
          {
            id: "350801",
            name: "Kec. Pronojiwo",
            centerLat: null,
            centerLng: null,
            boundary: {
              type: "Polygon",
              coordinates: [
                [
                  [112.9, -8.25],
                  [112.98, -8.25],
                  [112.98, -8.15],
                  [112.9, -8.15],
                  [112.9, -8.25],
                ],
              ],
            },
          },
        ],
      },
    ];

    const districtFilter: RegionFilterState = {
      kabupatenId: "3508",
      kecamatanId: "350801",
      useRadiusFilter: false,
      radiusKm: 8,
      radiusCenterLat: null,
      radiusCenterLng: null,
    };

    assert.deepEqual(
      collectScopeFitPoints({
        members: [],
        hazards: [],
        filter: districtFilter,
        showScopedHazards: false,
        allowedRegions: regions,
      }),
      [
        [-8.25, 112.9],
        [-8.15, 112.98],
      ]
    );

    const noBoundaryRegions: KabupatenOption[] = [
      {
        id: "3508",
        name: "Kab. Lumajang",
        province: "Jawa Timur",
        centerLat: null,
        centerLng: null,
        kecamatan: [],
      },
    ];
    assert.deepEqual(
      collectScopeFitPoints({
        members: [],
        hazards: [],
        filter: { ...districtFilter, kecamatanId: "all" },
        showScopedHazards: false,
        allowedRegions: noBoundaryRegions,
      }),
      []
    );

    const districtCenterRegions: KabupatenOption[] = [
      {
        ...regions[0],
        kecamatan: [
          {
            id: "350802",
            name: "Kec. Candipuro",
            centerLat: -8.145,
            centerLng: 113.065,
          },
        ],
      },
    ];
    assert.deepEqual(
      collectScopeFitPoints({
        members: [],
        hazards: [],
        filter: { ...districtFilter, kecamatanId: "350802" },
        showScopedHazards: false,
        allowedRegions: districtCenterRegions,
      }),
      [[-8.145, 113.065]]
    );
  });
});
