import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractOperatorApiError,
  isOperatorRequestAborted,
} from "@/features/monitoring/services/operatorMonitoringService";
import {
  extractGeoJsonCenter,
  mapBackendDashboardToSnapshot,
  mapBackendFamilyDetailToOperatorDetail,
  mapBackendFamilySummaryToCircle,
  mapBackendHazardFeedsToRecords,
  mapBackendHazardLayersToSnapshot,
  mapBackendMapFeatureToFamilyMemberRecord,
  mapBackendMapToSnapshot,
  mapBackendRegionsToKabupatenOptions,
  mapHazardExposure,
  mapLocationFreshness,
} from "@/lib/api/mappers/operatorMappers";
import {
  backendHazardLayersPayloadSchema,
  backendMonitoringDashboardPayloadSchema,
  backendMonitoringFamilyDetailPayloadSchema,
  backendMonitoringMapPayloadSchema,
  monitoringFilterQuerySchema,
  operatorFamiliesQuerySchema,
  operatorFamilyIdUuidSchema,
  operatorMapQuerySchema,
  parseBboxString,
} from "@/lib/validation/operatorSchemas";

describe("Operator Zod Schemas & DTO Mappers", () => {
  it("validates radius triad, bbox, zoom, context_id, limit, and UUID path params", () => {
    const partialRadius = monitoringFilterQuerySchema.safeParse({
      center_lat: -8.15,
      center_lng: 112.95,
    });
    assert.equal(partialRadius.success, false);

    const outOfRangeRadius = monitoringFilterQuerySchema.safeParse({
      center_lat: -8.15,
      center_lng: 112.95,
      radius_m: 150000,
    });
    assert.equal(outOfRangeRadius.success, false);

    const validRadius = monitoringFilterQuerySchema.safeParse({
      city_id: "3508",
      center_lat: -8.15,
      center_lng: 112.95,
      radius_m: 5000,
      context_id: "semeru-2026",
    });
    assert.equal(validRadius.success, true);

    const longContext = monitoringFilterQuerySchema.safeParse({
      context_id: "c".repeat(101),
    });
    assert.equal(longContext.success, false);

    assert.deepEqual(parseBboxString("112.8,-8.3,113.1,-8.0"), [
      112.8, -8.3, 113.1, -8.0,
    ]);
    assert.equal(parseBboxString("113.1,-8.3,112.8,-8.0"), null);
    assert.equal(parseBboxString("112.8,-8.3,bad,-8.0"), null);

    assert.equal(
      operatorMapQuerySchema.safeParse({ bbox: "112.8,-8.3,113.1,-8.0", zoom: 12 })
        .success,
      true
    );
    assert.equal(operatorMapQuerySchema.safeParse({ zoom: 25 }).success, false);
    assert.equal(operatorMapQuerySchema.safeParse({ zoom: 12.5 }).success, false);

    assert.equal(
      operatorFamiliesQuerySchema.safeParse({ limit: 50, status: "sos" }).success,
      true
    );
    assert.equal(
      operatorFamiliesQuerySchema.safeParse({ limit: 101 }).success,
      false
    );
    assert.equal(
      operatorFamilyIdUuidSchema.safeParse(
        "550e8400-e29b-41d4-a716-446655440000"
      ).success,
      true
    );
    assert.equal(
      operatorFamilyIdUuidSchema.safeParse("fc-sim-01").success,
      false
    );
  });

  it("maps freshness, hazard exposure, [lng, lat] GeoJSON points, and orphan districts", () => {
    assert.equal(mapLocationFreshness("fresh"), "current");
    assert.equal(mapLocationFreshness("stale"), "stale");
    assert.equal(mapLocationFreshness("unknown"), "unavailable");

    assert.equal(mapHazardExposure("exposed"), "exposed");
    assert.equal(mapHazardExposure("outside"), "outside_mapped_zone");
    assert.equal(mapHazardExposure("unknown"), "unknown");

    const samplePolygon = {
      type: "MultiPolygon",
      coordinates: [
        [
          [
            [112.9, -8.2],
            [113.0, -8.2],
            [113.0, -8.1],
            [112.9, -8.1],
            [112.9, -8.2],
          ],
        ],
      ],
    };

    const center = extractGeoJsonCenter(samplePolygon);
    assert.deepEqual(center, { lat: -8.15, lng: 112.95 });

    const regions = [
      {
        id: "kec-pronojiwo",
        parent_id: "kab-lumajang",
        name: "Kec. Pronojiwo",
        level: "district" as const,
        source: "kemendagri",
        boundary_version: "2024",
        data_mode: "live" as const,
        boundary: samplePolygon,
      },
    ];

    const mappedRegions = mapBackendRegionsToKabupatenOptions(regions);
    assert.equal(mappedRegions.length, 1);
    assert.equal(mappedRegions[0].id, "kab-lumajang");
    assert.equal(mappedRegions[0].kecamatan.length, 1);
    assert.equal(mappedRegions[0].kecamatan[0].id, "kec-pronojiwo");
    assert.equal(mappedRegions[0].kecamatan[0].centerLat, -8.15);

    const mappedMember = mapBackendMapFeatureToFamilyMemberRecord(
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [112.95, -8.15] },
        properties: {
          user_id: "12345678-1111-2222-3333-444455556666",
          safety_status: "sos",
          location_freshness: "fresh",
          hazard_exposure: "unknown",
        },
      },
      regions
    );
    assert.equal(mappedMember.location.latitude, -8.15);
    assert.equal(mappedMember.location.longitude, 112.95);
    assert.equal(mappedMember.location.freshness, "current");
    assert.equal(mappedMember.location.kecamatanId, "kec-pronojiwo");
    assert.equal(mappedMember.location.kabupatenId, "kab-lumajang");
    assert.equal(mappedMember.maskedPhone, null);
  });

  it("normalizes nullable BE DTOs (hazards, dashboard, map zoom gating, coverage_complete)", () => {
    const parsedDashboard = backendMonitoringDashboardPayloadSchema.safeParse({
      as_of: "2026-12-12T10:00:00Z",
      freshness_cutoff: "2026-12-12T09:30:00Z",
      filter: {},
      kpi: { users: 4, families: 2, safe: 2, sos: 1, unconfirmed: 1, gps_stale: 1 },
      districts: null,
      location_unknown: null,
      hazard_sources: [
        {
          feed: "ground-movements",
          source: "MAGMA Indonesia",
          data_mode: "",
          status: "unavailable",
          stale: true,
          fetched_at: null,
          coverage: "unknown",
        },
      ],
    });
    assert.equal(parsedDashboard.success, true);
    if (parsedDashboard.success) {
      const snap = mapBackendDashboardToSnapshot(parsedDashboard.data);
      assert.deepEqual(snap.districts, {});
      assert.equal(snap.locationUnknown, null);
      assert.equal(snap.hazardSources[0].dataMode, "");
      assert.equal(snap.hazardSources[0].fetchedAt, null);
    }

    const parsedHazards = backendHazardLayersPayloadSchema.safeParse({
      feeds: [
        {
          feed: "earthquakes",
          source: "BMKG",
          data_mode: "live",
          status: "available",
          stale: false,
          fetched_at: "2026-12-12T10:00:00Z",
          coverage: "indonesia",
          items: [
            {
              id: "eq-1",
              title: "Gempa Selatan",
              lat: -8.5,
              lng: 112.8,
              level: null,
              magnitude: 5.8,
              tsunami: true,
              occurred_at: null,
            },
          ],
        },
        {
          feed: "ground-movements",
          source: "MAGMA",
          data_mode: "",
          status: "available",
          stale: false,
          fetched_at: null,
          coverage: "indonesia",
          items: [
            {
              id: "gm-1",
              title: "Laporan Gerakan Tanah Nasional",
              lat: null,
              lng: null,
              level: null,
              magnitude: null,
              tsunami: null,
              occurred_at: null,
            },
          ],
        },
      ],
      wms: { status: "unavailable" },
    });
    assert.equal(parsedHazards.success, true);
    if (parsedHazards.success) {
      const layerSnap = mapBackendHazardLayersToSnapshot(parsedHazards.data);
      assert.equal(layerSnap.wmsStatus, "unavailable");
      assert.equal(layerSnap.feeds[1].items.length, 1);
      assert.equal(layerSnap.hazards.length, 1);
      assert.equal(layerSnap.hazards[0].type, "tsunami");
      assert.equal(layerSnap.hazards[0].alertLevel, "awas");

      const records = mapBackendHazardFeedsToRecords(parsedHazards.data.feeds);
      assert.equal(records.length, 1);
    }

    const parsedMap = backendMonitoringMapPayloadSchema.safeParse({
      as_of: "2026-12-12T10:00:00Z",
      kpi: { users: 1, families: 1, safe: 0, sos: 1, unconfirmed: 0, gps_stale: 0 },
      regions: null,
      visible_by_district: null,
      hazard_feeds: null,
      members: { type: "FeatureCollection", features: [] },
    });
    assert.equal(parsedMap.success, true);
    if (parsedMap.success) {
      const zoomLow = mapBackendMapToSnapshot(parsedMap.data, 10);
      assert.equal(zoomLow.detailedMembersIncluded, false);
      const zoomHigh = mapBackendMapToSnapshot(parsedMap.data, 12);
      assert.equal(zoomHigh.detailedMembersIncluded, true);
    }

    const parsedDetail = backendMonitoringFamilyDetailPayloadSchema.safeParse({
      id: "550e8400-e29b-41d4-a716-446655440000",
      name: "Keluarga Semeru",
      coverage_complete: false,
      safety_status: "unconfirmed",
      visible_members: 1,
      members: [
        {
          user_id: "u-1",
          display_name: "Warga 1",
          district_id: "kec-pronojiwo",
          lat: -8.17,
          lng: 112.94,
          recorded_at: "2026-12-12T09:50:00Z",
          safety_status: "safe",
          location_freshness: "fresh",
          hazard_exposure: "unknown",
        },
      ],
    });
    assert.equal(parsedDetail.success, true);
    if (parsedDetail.success) {
      const detail = mapBackendFamilyDetailToOperatorDetail(parsedDetail.data);
      assert.equal(detail.family.coverageComplete, false);
      assert.equal(detail.members[0].maskedPhone, null);
      assert.equal(detail.members[0].emergencyContact, null);
      assert.equal(detail.members[0].hasSmsConsent, false);

      const withContacts = backendMonitoringFamilyDetailPayloadSchema.parse({
        id: "fam-2",
        name: "Developer Family",
        coverage_complete: true,
        safety_status: "sos",
        visible_members: 1,
        members: [
          {
            user_id: "u-2",
            display_name: "Fahmi Mfd",
            phone_e164: " ",
            emergency_contact: "+6285717678317",
            district_id: "kec-pronojiwo",
            lat: -7.9415,
            lng: 112.6125,
            recorded_at: "2026-12-13T16:18:00Z",
            safety_status: "sos",
            location_freshness: "fresh",
            hazard_exposure: "unknown",
          },
        ],
      });
      const mappedContacts = mapBackendFamilyDetailToOperatorDetail(withContacts);
      assert.equal(mappedContacts.members[0].maskedPhone, null);
      assert.equal(mappedContacts.members[0].emergencyContact, "+6285717678317");

      const circle = mapBackendFamilySummaryToCircle(
        detail.family,
        detail.members
      );
      assert.equal(circle.hasOutOfScopeMembers, true);
      assert.equal(circle.coverageComplete, false);
    }
  });

  it("returns null centers when boundary is null and provides safe browser error helpers", () => {
    const mappedNullRegions = mapBackendRegionsToKabupatenOptions([
      {
        id: "3404",
        parent_id: null,
        name: "Kab. Sleman",
        level: "city",
        source: "kemendagri",
        boundary_version: "2024",
        data_mode: "live",
        boundary: null,
      },
      {
        id: "340401",
        parent_id: "3404",
        name: "Kec. Pakem",
        level: "district",
        source: "kemendagri",
        boundary_version: "2024",
        data_mode: "live",
        boundary: null,
      },
    ]);
    assert.equal(mappedNullRegions.length, 1);
    assert.equal(mappedNullRegions[0].centerLat, null);
    assert.equal(mappedNullRegions[0].centerLng, null);
    assert.equal(mappedNullRegions[0].kecamatan[0].centerLat, null);
    assert.equal(mappedNullRegions[0].kecamatan[0].centerLng, null);

    assert.equal(isOperatorRequestAborted(new DOMException("Aborted", "AbortError")), true);
    assert.equal(isOperatorRequestAborted({ name: "CanceledError" }), true);
    assert.equal(isOperatorRequestAborted(new Error("Network down")), false);

    const extracted = extractOperatorApiError(
      { response: { status: 503, data: { message: "Layanan sibuk" } } },
      "Fallback"
    );
    assert.deepEqual(extracted, { status: 503, message: "Layanan sibuk" });
  });

  it("enforces GeoJSON nesting depth in extractGeoJsonCenter and mapBackendRegionsToKabupatenOptions", () => {
    // Reject malformed 1D coordinates under Polygon
    assert.equal(
      extractGeoJsonCenter({ type: "Polygon", coordinates: [112.978, -8.133] }),
      null
    );
    // Reject 2D coordinates under Polygon and 3D under MultiPolygon
    assert.equal(
      extractGeoJsonCenter({ type: "Polygon", coordinates: [[112.978, -8.133]] }),
      null
    );
    assert.equal(
      extractGeoJsonCenter({ type: "MultiPolygon", coordinates: [[[112.978, -8.133]]] }),
      null
    );
    assert.equal(
      extractGeoJsonCenter({ type: "Point", coordinates: [[112.978, -8.133]] }),
      null
    );

    const mappedMalformedCity = mapBackendRegionsToKabupatenOptions([
      {
        id: "3508",
        parent_id: null,
        name: "Kab. Uji",
        level: "city",
        source: "kemendagri",
        boundary_version: "2024",
        data_mode: "live",
        boundary: { type: "Polygon", coordinates: [112.978, -8.133] },
      },
    ]);
    assert.equal(mappedMalformedCity[0].centerLat, null);
    assert.equal(mappedMalformedCity[0].centerLng, null);

    // Accept valid GeoJSON geometries at exact RFC 7946 nesting depth
    assert.deepEqual(
      extractGeoJsonCenter({ type: "Point", coordinates: [112.978, -8.133] }),
      { lat: -8.133, lng: 112.978 }
    );
    assert.deepEqual(
      extractGeoJsonCenter({
        type: "MultiPoint",
        coordinates: [[112.9, -8.2], [113.1, -8.0]],
      }),
      { lat: -8.1, lng: 113 }
    );
    assert.deepEqual(
      extractGeoJsonCenter({
        type: "LineString",
        coordinates: [[112.9, -8.2], [113.1, -8.0]],
      }),
      { lat: -8.1, lng: 113 }
    );
    assert.deepEqual(
      extractGeoJsonCenter({
        type: "MultiLineString",
        coordinates: [[[112.9, -8.2], [113.1, -8.0]]],
      }),
      { lat: -8.1, lng: 113 }
    );
    assert.deepEqual(
      extractGeoJsonCenter({
        type: "Polygon",
        coordinates: [[[112.9, -8.2], [113.1, -8.2], [113.1, -8.0], [112.9, -8.2]]],
      }),
      { lat: -8.1, lng: 113 }
    );
    assert.deepEqual(
      extractGeoJsonCenter({
        type: "Feature",
        geometry: { type: "Point", coordinates: [110.431, -7.612] },
      }),
      { lat: -7.612, lng: 110.431 }
    );
    assert.deepEqual(
      extractGeoJsonCenter({
        type: "FeatureCollection",
        features: [
          { type: "Feature", geometry: { type: "Point", coordinates: [110.0, -7.0] } },
          { type: "Feature", geometry: { type: "Point", coordinates: [111.0, -8.0] } },
        ],
      }),
      { lat: -7.5, lng: 110.5 }
    );
  });
});
