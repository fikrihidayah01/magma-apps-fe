import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AxiosHeaders } from "axios";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { shouldApplyLoadAllMembers } from "@/features/console/consoleDataHelpers";
import {
  enrichMemberRegions,
  toScopedFamilyView,
} from "@/features/families/services/operatorFamiliesService";
import { buildMonitoringFilterParams } from "@/features/monitoring/services/operatorMonitoringService";
import {
  BACKEND_SESSION_COOKIE_NAME,
  isBackendConfigured,
} from "@/lib/api/server";
import {
  getLiveOperatorToken,
  getOperatorSession,
} from "@/lib/auth/session";
import type {
  FamilyMemberRecord,
  KabupatenOption,
  OperatorFamilySummary,
  RegionFilterState,
} from "@/types/cuak";
import {
  getSetCookies,
  withEnvAndAxiosAdapter,
} from "./helpers/mockBackendAdapter";

const BASE_FILTER: RegionFilterState = {
  kabupatenId: "all",
  kecamatanId: "all",
  useRadiusFilter: false,
  radiusKm: 8,
  radiusCenterLat: -8.133,
  radiusCenterLng: 112.978,
};

function makeLoginReq(username: string, password: string): Request {
  return new Request("https://console.cuak.example.com/api/auth/login", {
    method: "POST",
    headers: {
      Host: "console.cuak.example.com",
      Origin: "https://console.cuak.example.com",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ username, password }),
  });
}

describe("M5 QA Regressions", () => {
  it("POST /api/auth/login parses AxiosHeaders comma-joined clearThenSet and fails closed on setThenClear", async () => {
    const clearThenSet =
      `${BACKEND_SESSION_COOKIE_NAME}=; Path=/api/v1/operator; Expires=Thu, 01 Jan 1970 00:00:01 GMT, ` +
      `${BACKEND_SESSION_COOKIE_NAME}=tok123; Path=/api/v1/operator; Expires=Wed, 13 Dec 2026 08:00:00 GMT; HttpOnly; SameSite=Lax`;
    const setThenClear =
      `${BACKEND_SESSION_COOKIE_NAME}=tok123; Path=/api/v1/operator; Expires=Wed, 13 Dec 2026 08:00:00 GMT; HttpOnly, ` +
      `${BACKEND_SESSION_COOKIE_NAME}=; Path=/api/v1/operator; Expires=Thu, 01 Jan 1970 00:00:01 GMT`;

    await withEnvAndAxiosAdapter(
      {
        BACKEND_API_URL: "https://be.cuak.example.com",
        OPERATOR_WEB_ORIGIN: "https://console.cuak.example.com",
        NODE_ENV: "production",
      },
      async (config) => {
        if (config.url === "/api/v1/operator/auth/login") {
          const body = JSON.parse(String(config.data)) as { username?: string };
          const headerVal =
            body.username === "cleared" ? setThenClear : clearThenSet;
          return {
            status: 200,
            statusText: "OK",
            headers: new AxiosHeaders({ "set-cookie": headerVal }),
            data: {
              request_id: "req-login",
              payload: { expires_at: "2026-12-13T08:00:00Z" },
            },
          };
        }
        if (config.url === "/api/v1/operator/me") {
          return {
            status: 200,
            statusText: "OK",
            headers: {},
            data: {
              request_id: "req-me",
              payload: {
                id: "550e8400-e29b-41d4-a716-446655440000",
                username: "op_semeru",
                region_ids: ["3508"],
              },
            },
          };
        }
        return { status: 404, statusText: "Not Found", headers: {}, data: {} };
      },
      async () => {
        const okRes = await loginPost(makeLoginReq("op_semeru", "valid-pass"));
        assert.equal(okRes.status, 200);
        const liveCookie = getSetCookies(okRes).find((cookie) =>
          cookie.startsWith(`${BACKEND_SESSION_COOKIE_NAME}=`)
        );
        assert.ok(liveCookie);
        assert.match(liveCookie, new RegExp(`${BACKEND_SESSION_COOKIE_NAME}=tok123`));
        assert.match(liveCookie, /HttpOnly/i);
        assert.match(liveCookie, /Secure/i);

        const failRes = await loginPost(makeLoginReq("cleared", "valid-pass"));
        assert.equal(failRes.status, 502);
        assert.equal(getSetCookies(failRes).length, 0);
      }
    );
  });

  it("buildMonitoringFilterParams routes orphan districts and kec-* to district_id while keeping cities as city_id", () => {
    const allowedRegions: KabupatenOption[] = [
      {
        id: "demo-orphan",
        name: "Kecamatan Orphan",
        province: "",
        centerLat: -8.1,
        centerLng: 112.9,
        kecamatan: [
          {
            id: "demo-orphan",
            name: "Kecamatan Orphan",
            centerLat: -8.1,
            centerLng: 112.9,
            parentId: null,
          },
        ],
      },
      {
        id: "demo-city",
        name: "Synthetic City",
        province: "",
        centerLat: -8.15,
        centerLng: 112.95,
        kecamatan: [
          {
            id: "demo-a",
            name: "District A",
            centerLat: -8.15,
            centerLng: 112.95,
            parentId: "demo-city",
          },
        ],
      },
      {
        id: "3508",
        name: "Kabupaten Lumajang",
        province: "BPS",
        centerLat: -8.133,
        centerLng: 113.224,
        kecamatan: [
          {
            id: "350801",
            name: "Tempursari",
            centerLat: -8.25,
            centerLng: 112.96,
            parentId: "3508",
          },
        ],
      },
    ];

    assert.deepEqual(
      buildMonitoringFilterParams(
        { ...BASE_FILTER, kabupatenId: "demo-orphan" },
        allowedRegions
      ),
      { district_id: "demo-orphan" }
    );
    assert.deepEqual(
      buildMonitoringFilterParams(
        { ...BASE_FILTER, kabupatenId: "demo-city" },
        allowedRegions
      ),
      { city_id: "demo-city" }
    );
    assert.deepEqual(
      buildMonitoringFilterParams(
        { ...BASE_FILTER, kabupatenId: "3508" },
        allowedRegions
      ),
      { city_id: "3508" }
    );
    assert.deepEqual(
      buildMonitoringFilterParams({ ...BASE_FILTER, kabupatenId: "kec-pronojiwo" }),
      { district_id: "kec-pronojiwo" }
    );
  });

  it("app/api/auth/me requires Request param and expired-session gate state holds on BE 401", async () => {
    type FirstParam<F> = F extends (arg: infer A, ...rest: never[]) => unknown ? A : never;
    const _typeContractCheck: FirstParam<typeof meGet> = new Request(
      "http://localhost:3000/api/auth/me"
    );
    assert.ok(_typeContractCheck instanceof Request);
    assert.equal(meGet.length, 1);

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "https://be.cuak.example.com", NODE_ENV: "test" },
      async () => ({
        status: 401,
        statusText: "Unauthorized",
        headers: {},
        data: {
          request_id: "req-401",
          payload: { error: { code: 401, message: "session expired" } },
        },
      }),
      async () => {
        const req = new Request("http://localhost:3000/dashboard", {
          headers: { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=expired_tok` },
        });
        assert.equal(isBackendConfigured(), true);
        assert.equal(await getLiveOperatorToken(req), "expired_tok");
        assert.equal(await getOperatorSession(req), null);
      }
    );
  });

  it("enrichMemberRegions, toScopedFamilyView, and shouldApplyLoadAllMembers preserve detail & race invariants", () => {
    const regions: KabupatenOption[] = [
      {
        id: "3508",
        name: "Kabupaten Lumajang",
        province: "BPS",
        centerLat: -8.133,
        centerLng: 113.224,
        kecamatan: [
          {
            id: "350802",
            name: "Pronojiwo",
            centerLat: -8.21,
            centerLng: 112.94,
            parentId: "3508",
          },
        ],
      },
    ];
    const members: FamilyMemberRecord[] = [
      {
        id: "m-1",
        userId: "u-1",
        displayName: "Sari",
        maskedPhone: null,
        hasSmsConsent: false,
        safetyStatus: "sos",
        checkInNote: null,
        checkInAt: null,
        geoRisk: "exposed",
        exposedHazardTitle: "Semeru",
        location: {
          latitude: -8.21,
          longitude: 112.94,
          accuracyMeters: 12,
          recordedAt: "2026-12-12T10:00:00Z",
          freshness: "current",
          kabupatenId: null,
          kecamatanId: "350802",
          locationLabel: "350802",
        },
        isSimulated: false,
      },
      {
        id: "m-2",
        userId: "u-2",
        displayName: "Budi",
        maskedPhone: "+628***99",
        hasSmsConsent: true,
        safetyStatus: "safe",
        checkInNote: "Aman",
        checkInAt: "2026-12-12T09:50:00Z",
        geoRisk: "outside_mapped_zone",
        exposedHazardTitle: null,
        location: {
          latitude: null,
          longitude: null,
          accuracyMeters: null,
          recordedAt: null,
          freshness: "unavailable",
          kabupatenId: "3508",
          kecamatanId: "unknown-kec",
          locationLabel: "Luar Wilayah",
        },
        isSimulated: false,
      },
    ];

    const enriched = enrichMemberRegions(members, regions);
    assert.equal(enriched[0].location.kabupatenId, "3508");
    assert.equal(enriched[0].location.locationLabel, "Pronojiwo");
    assert.equal(enriched[1].location.locationLabel, "Luar Wilayah");

    const summary: OperatorFamilySummary = {
      id: "fam-1",
      name: "Keluarga Sari",
      coverageComplete: false,
      safetyStatus: "sos",
      visibleMembersCount: 2,
    };

    const view = toScopedFamilyView(summary, enriched, { breakdownCountsKnown: true });
    assert.equal(view.sosCount, 1);
    assert.equal(view.safeCount, 1);
    assert.equal(view.staleCount, 1);
    assert.equal(view.circle.hasOutOfScopeMembers, true);
    assert.equal(view.breakdownCountsKnown, true);

    const summaryView = toScopedFamilyView(summary, [], { breakdownCountsKnown: false });
    assert.equal(summaryView.breakdownCountsKnown, false);
    assert.equal(summaryView.sosCount, 0);

    assert.equal(
      shouldApplyLoadAllMembers({
        mapGen: 2,
        currentMapGen: 3,
        appliedMapGen: 2,
        sameOperator: true,
        existingMemberCount: 5,
      }),
      false
    );
    assert.equal(
      shouldApplyLoadAllMembers({
        mapGen: 2,
        currentMapGen: 3,
        appliedMapGen: 0,
        sameOperator: true,
        existingMemberCount: 0,
      }),
      true
    );
    assert.equal(
      shouldApplyLoadAllMembers({
        mapGen: 3,
        currentMapGen: 3,
        appliedMapGen: 2,
        sameOperator: true,
        existingMemberCount: 5,
      }),
      true
    );
  });
});
