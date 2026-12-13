import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { AxiosHeaders } from "axios";
import { buildBackendMonitoringFilter } from "@/features/broadcast/broadcastBackendUtils";
import { shouldApplyLoadAllMembers } from "@/features/console/consoleDataHelpers";
import {
  collectScopeFitPoints,
  getRegionCenterPoint,
  resolveRegionBoundaryOrCenter,
} from "@/features/monitoring/regionCenterHelpers";
import { handlePostAiAnalyze, handlePostAiTemplate } from "@/lib/ai/aiRouteHandlers";
import { BackendDataAdapter, buildMonitoringFilterParams } from "@/lib/ai/backendDataAdapter";
import type { DataContextAdapter } from "@/lib/ai/knowledgeContracts";
import { mapBackendRegionsToKabupatenOptions } from "@/lib/api/mappers/operatorMappers";
import { BackendApiError } from "@/lib/api/server";
import type { KabupatenOption, RegionFilterState } from "@/types/cuak";
import { VALID_TOKEN, withEnvAndAxiosAdapter } from "./helpers/mockBackendAdapter";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const BE_ENV_EXAMPLE = path.resolve(REPO_ROOT, "..", "magma-apps-be", "config", ".env.example");

describe("M4 Caveat & Cross-Repo Contract Regressions", () => {
  it("shouldApplyLoadAllMembers prevents slow loadAll or 30s polls from overwriting newer viewport map state", () => {
    assert.equal(
      shouldApplyLoadAllMembers({
        mapGen: 1,
        currentMapGen: 2,
        appliedMapGen: 2,
        sameOperator: true,
        existingMemberCount: 5,
      }),
      false
    );
    assert.equal(
      shouldApplyLoadAllMembers({
        mapGen: 1,
        currentMapGen: 2,
        appliedMapGen: 2,
        sameOperator: true,
        existingMemberCount: 0,
      }),
      false
    );
    assert.equal(
      shouldApplyLoadAllMembers({
        mapGen: 2,
        currentMapGen: 3,
        appliedMapGen: 1,
        sameOperator: true,
        existingMemberCount: 4,
      }),
      false
    );
    assert.equal(
      shouldApplyLoadAllMembers({
        mapGen: 1,
        currentMapGen: 2,
        appliedMapGen: 0,
        sameOperator: true,
        existingMemberCount: 0,
      }),
      true
    );
    assert.equal(
      shouldApplyLoadAllMembers({
        mapGen: 2,
        currentMapGen: 3,
        appliedMapGen: 1,
        sameOperator: false,
        existingMemberCount: 3,
      }),
      true
    );
    assert.equal(
      shouldApplyLoadAllMembers({
        mapGen: 4,
        currentMapGen: 4,
        appliedMapGen: 2,
        sameOperator: true,
        existingMemberCount: 5,
      }),
      true
    );
  });

  it("regionCenterHelpers resolves live allowedRegions GeoJSON MultiPolygon centroids and returns null without allowedRegions", () => {
    const garutBoundary = {
      type: "MultiPolygon",
      coordinates: [[[[107.88, -7.24], [107.92, -7.24], [107.92, -7.2], [107.88, -7.2], [107.88, -7.24]]]],
    };
    const districtBoundary = {
      type: "MultiPolygon",
      coordinates: [[[[107.89, -7.23], [107.91, -7.23], [107.91, -7.21], [107.89, -7.21], [107.89, -7.23]]]],
    };

    const mappedRegions: KabupatenOption[] = mapBackendRegionsToKabupatenOptions([
      {
        id: "3205",
        parent_id: null,
        name: "Kab. Garut",
        level: "city",
        source: "Kemendagri",
        boundary_version: "v1",
        data_mode: "live",
        boundary: garutBoundary,
      },
      {
        id: "320501",
        parent_id: "3205",
        name: "Kec. Garut Kota",
        level: "district",
        source: "Kemendagri",
        boundary_version: "v1",
        data_mode: "live",
        boundary: districtBoundary,
      },
    ]);

    assert.ok(mappedRegions[0].boundary);
    assert.ok(mappedRegions[0].kecamatan[0].boundary);
    assert.deepEqual(resolveRegionBoundaryOrCenter(mappedRegions[0]), [-7.22, 107.9]);
    assert.deepEqual(getRegionCenterPoint("3205", "all", mappedRegions), [-7.22, 107.9]);
    assert.deepEqual(getRegionCenterPoint("3205", "320501", mappedRegions), [-7.22, 107.9]);
    assert.deepEqual(getRegionCenterPoint("all", "all", mappedRegions), [-7.22, 107.9]);

    const filter: RegionFilterState = {
      kabupatenId: "all",
      kecamatanId: "all",
      useRadiusFilter: false,
      radiusKm: 8,
      radiusCenterLat: -8.133,
      radiusCenterLng: 112.978,
    };
    assert.deepEqual(
      collectScopeFitPoints({
        members: [],
        hazards: [],
        filter,
        showScopedHazards: false,
        allowedRegions: mappedRegions,
      }),
      [
        [-7.24, 107.88],
        [-7.2, 107.92],
      ]
    );

    assert.equal(getRegionCenterPoint("kab-lumajang", "kec-pronojiwo"), null);
    assert.deepEqual(
      getRegionCenterPoint("kab-lumajang", "kec-pronojiwo", [
        {
          id: "kab-lumajang",
          name: "Kab. Lumajang",
          province: "Jawa Timur",
          centerLat: -8.133,
          centerLng: 112.978,
          kecamatan: [
            {
              id: "kec-pronojiwo",
              name: "Kec. Pronojiwo",
              centerLat: -8.203,
              centerLng: 112.938,
            },
          ],
        },
      ]),
      [-8.203, 112.938]
    );
    assert.equal(getRegionCenterPoint("all", "all"), null);
    assert.equal(
      getRegionCenterPoint("kab-lumajang", "all", [
        { id: "3171", name: "Jakarta Selatan", province: "DKI Jakarta", centerLat: -6.261, centerLng: 106.81, kecamatan: [] },
      ]),
      null
    );
  });

  it("allows scoped synthetic parent city_id in Broadcast & AI filters while remaining fail-closed on out-of-scope regions", async () => {
    const demoRegions: KabupatenOption[] = [
      {
        id: "demo-city",
        name: "Wilayah Demo",
        province: "",
        centerLat: -8.1,
        centerLng: 112.9,
        kecamatan: [{ id: "demo-a", name: "Demo A", centerLat: -8.1, centerLng: 112.9 }],
      },
    ];
    const baseFilter: RegionFilterState = {
      kabupatenId: "demo-city",
      kecamatanId: "all",
      useRadiusFilter: false,
      radiusKm: 5,
      radiusCenterLat: -8.1,
      radiusCenterLng: 112.9,
    };

    assert.deepEqual(buildBackendMonitoringFilter(baseFilter, ["demo-a"], demoRegions), {
      city_id: "demo-city",
    });
    assert.deepEqual(
      buildBackendMonitoringFilter({ ...baseFilter, kabupatenId: "kab-outsider" }, ["demo-a"], demoRegions),
      { city_id: "kab-outsider" }
    );

    assert.deepEqual(
      buildMonitoringFilterParams({
        allowedKabupatenIds: ["demo-a"],
        kabupatenId: "demo-city",
        kecamatanId: "all",
        useRadiusFilter: false,
        radiusKm: 5,
        radiusCenterLat: -8.1,
        radiusCenterLng: 112.9,
      }),
      { city_id: "demo-city" }
    );

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "http://127.0.0.1:18080", AI_DATA_MODE: "live" },
      async (config) => {
        if (config.url === "/api/v1/operator/me") {
          return {
            status: 200,
            statusText: "OK",
            headers: new AxiosHeaders(),
            data: { request_id: "r-me", payload: { id: "op-demo", username: "op.demo", region_ids: ["demo-a"] } },
          };
        }
        return {
          status: 403,
          statusText: "Forbidden",
          headers: new AxiosHeaders(),
          data: { request_id: "r-403", payload: { error: { code: 403, message: "access outside the permitted scope" } } },
        };
      },
      async (recorded) => {
        const adapter = new BackendDataAdapter();
        await assert.rejects(
          () =>
            adapter.getRegionSnapshot({
              allowedKabupatenIds: ["demo-a"],
              kabupatenId: "kab-outside",
              kecamatanId: "all",
              useRadiusFilter: false,
              radiusKm: 5,
              radiusCenterLat: -8.1,
              radiusCenterLng: 112.9,
              operatorToken: VALID_TOKEN,
            }),
          (err: unknown) => err instanceof BackendApiError && err.status === 403
        );
        assert.equal(
          recorded.filter((c) => c.url === "/api/v1/operator/dashboard").length,
          1
        );

        const routeRes = await handlePostAiAnalyze(
          new Request("http://localhost:3000/api/ai/analyze", {
            method: "POST",
            headers: {
              Host: "localhost:3000",
              Origin: "http://localhost:3000",
              "Content-Type": "application/json",
              Cookie: `cuak_operator=${VALID_TOKEN}`,
            },
            body: JSON.stringify({
              kabupatenId: "kab-outside",
              kecamatanId: "all",
              useRadiusFilter: false,
              radiusKm: 5,
              radiusCenterLat: -8.1,
              radiusCenterLng: 112.9,
            }),
          })
        );
        assert.equal(routeRes.status, 403);
      }
    );

    let snapshotCalled = false;
    const spyLiveAdapter: DataContextAdapter = {
      mode: "live",
      getRegionSnapshot: async () => {
        snapshotCalled = true;
        throw new Error("should not invoke dataAdapter for out-of-scope region");
      },
    };
    const spyDeps = {
      getSession: async () => ({
        id: "op-demo", name: "Op Demo", email: "op@demo.cuak",
        agencyLabel: "BPBD", role: "operator" as const,
        allowedKabupatenIds: ["demo-a"], isSimulated: false,
      }),
      dataAdapter: spyLiveAdapter,
    };
    for (const badScope of [
      { kabupatenId: "kab-outsider", kecamatanId: "all" },
      { kabupatenId: "3205", kecamatanId: "320501" },
    ]) {
      const analyze403 = await handlePostAiAnalyze(
        new Request("http://localhost:3000/api/ai/analyze", {
          method: "POST",
          headers: { Host: "localhost:3000", Origin: "http://localhost:3000", "Content-Type": "application/json" },
          body: JSON.stringify({ ...badScope, useRadiusFilter: false, radiusKm: 5, radiusCenterLat: -8.1, radiusCenterLng: 112.9 }),
        }),
        spyDeps
      );
      assert.equal(analyze403.status, 403);
      const template403 = await handlePostAiTemplate(
        new Request("http://localhost:3000/api/ai/template", {
          method: "POST",
          headers: { Host: "localhost:3000", Origin: "http://localhost:3000", "Content-Type": "application/json" },
          body: JSON.stringify({ ...badScope, category: "hazard_info", useRadiusFilter: false, radiusKm: 5, radiusCenterLat: -8.1, radiusCenterLng: 112.9 }),
        }),
        spyDeps
      );
      assert.equal(template403.status, 403);
    }
    assert.equal(snapshotCalled, false);
  });

  it("FE/BE .env.example and cross-repo integration docs cover required config with zero real secrets", () => {
    const feEnv = fs.readFileSync(path.join(REPO_ROOT, ".env.example"), "utf8");
    for (const key of [
      "BACKEND_API_URL=",
      "OPERATOR_WEB_ORIGIN=",
      "MAGMA_API_BASE_URL=",
      "MAGMA_API_TOKEN=",
      "AI_DATA_MODE=",
      "https://dolpin-fourthree.bccdev.id",
    ]) {
      assert.equal(feEnv.includes(key), true, `Missing ${key} in FE .env.example`);
    }
    assert.equal(/NEXT_PUBLIC_(?:BACKEND|OPERATOR|GEMINI|HTTPSMS|MAGMA|CARTO)/.test(feEnv), false);
    assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(feEnv), false);

    if (fs.existsSync(BE_ENV_EXAMPLE)) {
      const beEnv = fs.readFileSync(BE_ENV_EXAMPLE, "utf8");
      for (const key of [
        "APP_ENV=",
        "DEMO_MODE=",
        "OPERATOR_WEB_ORIGIN=",
        "MOBILE_JWT_SECRET=",
        "https://dolpin-fourthree.bccdev.id",
      ]) {
        assert.equal(beEnv.includes(key), true, `Missing ${key} in BE config/.env.example`);
      }
      assert.equal(/AIza[0-9A-Za-z_-]{20,}|-----BEGIN /.test(beEnv), false);
    }

    const docPath = path.join(REPO_ROOT, "docs", "cross-repo-integration.md");
    assert.equal(fs.existsSync(docPath), true);
    const docText = fs.readFileSync(docPath, "utf8");
    for (const term of [
      "https://dolpin-fourthree.bccdev.id",
      "OPERATOR_WEB_ORIGIN",
      "cuak_operator",
      "Idempotency-Key",
      "user_consents",
      "sharing_mode",
      "location_freshness",
      "/api/v1/locations",
      "/api/v1/sos/{id}/resolve",
    ]) {
      assert.equal(docText.includes(term), true, `Missing ${term} in docs/cross-repo-integration.md`);
    }
  });
});
