import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as dashboardGet } from "@/app/api/operator/dashboard/route";
import { GET as familiesGet } from "@/app/api/operator/families/route";
import { GET as familyDetailGet } from "@/app/api/operator/families/[id]/route";
import { GET as hazardLayersGet } from "@/app/api/operator/hazard-layers/route";
import { GET as mapGet } from "@/app/api/operator/map/route";
import { BACKEND_SESSION_COOKIE_NAME } from "@/lib/api/server";
import {
  EXPECTED_NO_STORE,
  VALID_TOKEN,
  withEnvAndAxiosAdapter,
} from "./helpers/mockBackendAdapter";

const FAMILY_UUID = "550e8400-e29b-41d4-a716-446655440000";

describe("Operator Monitoring & Families BFF Routes", () => {
  it("enforces auth, validation, live DTO mapping, Retry-After, and NO_STORE_HEADERS across all 5 routes", async () => {
    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "https://api.cuak.internal:8443", NODE_ENV: "test" },
      async (config) => {
        const url = config.url ?? "";
        if (url === "/api/v1/operator/dashboard") {
          const params = (config.params ?? {}) as { city_id?: string };
          if (params.city_id === "rate-limit") {
            return {
              status: 429,
              statusText: "Too Many Requests",
              headers: { "retry-after": "15" },
              data: {
                request_id: "req-429",
                payload: { error: { code: 429, message: "Too Many Requests" } },
              },
            };
          }
          return {
            status: 200,
            statusText: "OK",
            headers: {},
            data: {
              request_id: "req-dash",
              payload: {
                as_of: "2026-12-12T10:00:00Z",
                freshness_cutoff: "2026-12-12T09:30:00Z",
                filter: {},
                kpi: { users: 5, families: 2, safe: 3, sos: 1, unconfirmed: 1, gps_stale: 1 },
                districts: {
                  "d-1": { users: 5, families: 2, safe: 3, sos: 1, unconfirmed: 1, gps_stale: 1 },
                },
                location_unknown: null,
                hazard_sources: [],
              },
            },
          };
        }

        if (url === "/api/v1/operator/map") {
          const params = (config.params ?? {}) as { zoom?: number };
          const zoom = Number(params.zoom ?? 0);
          return {
            status: 200,
            statusText: "OK",
            headers: {},
            data: {
              request_id: "req-map",
              payload: {
                as_of: "2026-12-12T10:00:00Z",
                kpi: { users: 1, families: 1, safe: 0, sos: 1, unconfirmed: 0, gps_stale: 0 },
                regions: [],
                visible_by_district: { "d-1": 1 },
                hazard_feeds: [],
                members: {
                  type: "FeatureCollection",
                  features:
                    zoom >= 12
                      ? [
                          {
                            type: "Feature",
                            geometry: { type: "Point", coordinates: [112.95, -8.17] },
                            properties: {
                              user_id: "u-1",
                              safety_status: "sos",
                              location_freshness: "fresh",
                              hazard_exposure: "unknown",
                            },
                          },
                        ]
                      : [],
                },
              },
            },
          };
        }

        if (url === "/api/v1/operator/families") {
          return {
            status: 200,
            statusText: "OK",
            headers: {},
            data: {
              request_id: "req-fam",
              payload: {
                as_of: "2026-12-12T10:00:00Z",
                next_cursor: null,
                families: [
                  {
                    id: FAMILY_UUID,
                    name: "Keluarga A",
                    coverage_complete: true,
                    safety_status: "sos",
                    visible_members: 2,
                  },
                  {
                    id: "660e8400-e29b-41d4-a716-446655440001",
                    name: "Keluarga B",
                    coverage_complete: true,
                    safety_status: "safe",
                    visible_members: 3,
                  },
                ],
              },
            },
          };
        }

        if (url === `/api/v1/operator/families/${FAMILY_UUID}`) {
          return {
            status: 200,
            statusText: "OK",
            headers: {},
            data: {
              request_id: "req-det",
              payload: {
                id: FAMILY_UUID,
                name: "Keluarga A",
                coverage_complete: false,
                safety_status: "unconfirmed",
                visible_members: 1,
                members: [
                  {
                    user_id: "u-1",
                    display_name: "Warga 1",
                    district_id: "d-1",
                    lat: -8.17,
                    lng: 112.95,
                    recorded_at: "2026-12-12T09:50:00Z",
                    safety_status: "safe",
                    location_freshness: "fresh",
                    hazard_exposure: "unknown",
                  },
                ],
              },
            },
          };
        }

        if (url === "/api/v1/operator/hazard-layers") {
          return {
            status: 200,
            statusText: "OK",
            headers: {},
            data: {
              request_id: "req-haz",
              payload: {
                feeds: [
                  {
                    feed: "ground-movements",
                    source: "MAGMA",
                    data_mode: "",
                    status: "unavailable",
                    stale: true,
                    fetched_at: null,
                    coverage: "unknown",
                    items: [{ id: "gm-1", title: "Summary", lat: null, lng: null }],
                  },
                ],
                wms: { status: "unavailable" },
              },
            },
          };
        }

        return { status: 404, statusText: "Not Found", headers: {}, data: {} };
      },
      async (recorded) => {
        const authHeaders = { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` };

        const unauth = await dashboardGet(
          new Request("http://localhost:3000/api/operator/dashboard")
        );
        assert.equal(unauth.status, 401);
        assert.equal(unauth.headers.get("cache-control"), EXPECTED_NO_STORE);

        const badTriad = await dashboardGet(
          new Request(
            "http://localhost:3000/api/operator/dashboard?center_lat=-8.1&center_lng=112.9",
            { headers: authHeaders }
          )
        );
        assert.equal(badTriad.status, 422);
        assert.equal(badTriad.headers.get("cache-control"), EXPECTED_NO_STORE);

        const rateLimited = await dashboardGet(
          new Request(
            "http://localhost:3000/api/operator/dashboard?city_id=rate-limit",
            { headers: authHeaders }
          )
        );
        assert.equal(rateLimited.status, 429);
        assert.equal(rateLimited.headers.get("retry-after"), "15");
        assert.equal(rateLimited.headers.get("cache-control"), EXPECTED_NO_STORE);

        const okDash = await dashboardGet(
          new Request("http://localhost:3000/api/operator/dashboard", {
            headers: authHeaders,
          })
        );
        assert.equal(okDash.status, 200);
        const dashBody = await okDash.json();
        assert.equal(dashBody.kpi.sos, 1);
        assert.equal(dashBody.districts["d-1"].gpsStale, 1);

        const badBbox = await mapGet(
          new Request("http://localhost:3000/api/operator/map?bbox=113,-8,112,-9", {
            headers: authHeaders,
          })
        );
        assert.equal(badBbox.status, 422);

        const badZoom = await mapGet(
          new Request("http://localhost:3000/api/operator/map?zoom=25", {
            headers: authHeaders,
          })
        );
        assert.equal(badZoom.status, 422);

        const lowZoomMap = await mapGet(
          new Request("http://localhost:3000/api/operator/map?zoom=10", {
            headers: authHeaders,
          })
        );
        assert.equal(lowZoomMap.status, 200);
        const lowZoomBody = await lowZoomMap.json();
        assert.equal(lowZoomBody.detailedMembersIncluded, false);
        assert.equal(lowZoomBody.members.length, 0);

        const highZoomMap = await mapGet(
          new Request("http://localhost:3000/api/operator/map?zoom=12", {
            headers: authHeaders,
          })
        );
        const highZoomBody = await highZoomMap.json();
        assert.equal(highZoomBody.detailedMembersIncluded, true);
        assert.equal(highZoomBody.members[0].location.latitude, -8.17);
        assert.equal(highZoomBody.members[0].location.longitude, 112.95);

        const sosFamilies = await familiesGet(
          new Request("http://localhost:3000/api/operator/families?status=sos", {
            headers: authHeaders,
          })
        );
        assert.equal(sosFamilies.status, 200);
        const sosBody = await sosFamilies.json();
        assert.equal(sosBody.families.length, 1);
        assert.equal(sosBody.families[0].id, FAMILY_UUID);
        assert.equal(
          recorded.some((c) => c.url.includes(`/families/${FAMILY_UUID}`)),
          false
        );

        const badUuid = await familyDetailGet(
          new Request("http://localhost:3000/api/operator/families/not-a-uuid", {
            headers: authHeaders,
          }),
          { params: Promise.resolve({ id: "not-a-uuid" }) }
        );
        assert.equal(badUuid.status, 422);
        assert.equal(badUuid.headers.get("cache-control"), EXPECTED_NO_STORE);

        const okDetail = await familyDetailGet(
          new Request(`http://localhost:3000/api/operator/families/${FAMILY_UUID}`, {
            headers: authHeaders,
          }),
          { params: Promise.resolve({ id: FAMILY_UUID }) }
        );
        assert.equal(okDetail.status, 200);
        const detailBody = await okDetail.json();
        assert.equal(detailBody.family.coverageComplete, false);
        assert.equal(detailBody.members[0].maskedPhone, null);

        const okHazards = await hazardLayersGet(
          new Request("http://localhost:3000/api/operator/hazard-layers", {
            headers: authHeaders,
          })
        );
        assert.equal(okHazards.status, 200);
        assert.equal(okHazards.headers.get("cache-control"), EXPECTED_NO_STORE);
        const hazBody = await okHazards.json();
        assert.equal(hazBody.wmsStatus, "unavailable");
        assert.equal(hazBody.hazards.length, 0);
      }
    );
  });

  it("fails closed with 503 and NO_STORE_HEADERS across all 5 operator routes when BACKEND_API_URL is unset", async () => {
    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: undefined, NODE_ENV: "test" },
      null,
      async (recorded) => {
        const authHeaders = { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` };
        const responses = await Promise.all([
          dashboardGet(
            new Request("http://localhost:3000/api/operator/dashboard", {
              headers: authHeaders,
            })
          ),
          mapGet(
            new Request("http://localhost:3000/api/operator/map?zoom=12", {
              headers: authHeaders,
            })
          ),
          familiesGet(
            new Request("http://localhost:3000/api/operator/families?status=sos&limit=1", {
              headers: authHeaders,
            })
          ),
          familyDetailGet(
            new Request(`http://localhost:3000/api/operator/families/${FAMILY_UUID}`, {
              headers: authHeaders,
            }),
            { params: Promise.resolve({ id: FAMILY_UUID }) }
          ),
          hazardLayersGet(
            new Request("http://localhost:3000/api/operator/hazard-layers", {
              headers: authHeaders,
            })
          ),
        ]);

        for (const res of responses) {
          assert.equal(res.status, 503);
          assert.equal(res.headers.get("cache-control"), EXPECTED_NO_STORE);
        }
        assert.equal(recorded.length, 0);
      }
    );
  });
});
