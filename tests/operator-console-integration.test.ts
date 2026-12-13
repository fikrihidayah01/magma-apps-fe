import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as familiesGet } from "@/app/api/operator/families/route";
import {
  applyKabupatenFilterChange,
  applyKecamatanFilterChange,
  applyRadiusFilterPatch,
} from "@/features/console/consoleDataHelpers";
import {
  mergeConsoleBroadcastBatches,
  resolveEffectiveFilter,
} from "@/features/console/useOperatorConsoleData";
import { BACKEND_SESSION_COOKIE_NAME } from "@/lib/api/server";
import type {
  BroadcastBatchRecord,
  KabupatenOption,
  RegionFilterState,
} from "@/types/cuak";
import { VALID_TOKEN, withEnvAndAxiosAdapter } from "./helpers/mockBackendAdapter";

function makeFamilyId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

interface MockFamilyRow {
  id: string;
  name: string;
  coverage_complete: boolean;
  safety_status: "sos" | "safe" | "unconfirmed";
  visible_members: number;
}

function paginateMockFamilies(rows: MockFamilyRow[], limit: number, cursor?: string) {
  let startIndex = 0;
  if (cursor) {
    const idx = rows.findIndex((row) => row.id === cursor);
    startIndex = idx >= 0 ? idx + 1 : rows.length;
  }
  const slice = rows.slice(startIndex, startIndex + limit);
  const hasMore = startIndex + limit < rows.length;
  return {
    as_of: "2026-12-12T10:00:00Z",
    families: slice,
    next_cursor: hasMore && slice.length > 0 ? slice[slice.length - 1].id : null,
  };
}

describe("Operator Console & Families Pagination Integration Regressions", () => {
  it("continues cursor pagination for sparse status=unconfirmed across >500 sos rows", async () => {
    const dataset: MockFamilyRow[] = [
      ...Array.from({ length: 500 }, (_, i) => ({
        id: makeFamilyId(i),
        name: `SOS ${i}`,
        coverage_complete: true,
        safety_status: "sos" as const,
        visible_members: 2,
      })),
      ...Array.from({ length: 50 }, (_, i) => ({
        id: makeFamilyId(500 + i),
        name: `Unconfirmed ${i}`,
        coverage_complete: true,
        safety_status: "unconfirmed" as const,
        visible_members: 2,
      })),
    ];

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "https://api.cuak.internal:8443", NODE_ENV: "test" },
      async (config) => {
        const params = (config.params ?? {}) as { limit?: number; cursor?: string };
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          data: {
            request_id: "req-sparse",
            payload: paginateMockFamilies(dataset, Number(params.limit ?? 25), params.cursor),
          },
        };
      },
      async () => {
        const headers = { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` };
        const firstRes = await familiesGet(
          new Request("http://localhost:3000/api/operator/families?status=unconfirmed&limit=10", { headers })
        );
        assert.equal(firstRes.status, 200);
        const firstBody = await firstRes.json();
        assert.equal(firstBody.families.length, 0);
        assert.equal(firstBody.nextCursor, makeFamilyId(499));

        const collectedIds: string[] = [];
        let cursor: string | null = firstBody.nextCursor;
        let guard = 0;
        while (cursor && guard < 10) {
          guard += 1;
          const res = await familiesGet(
            new Request(
              `http://localhost:3000/api/operator/families?status=unconfirmed&limit=10&cursor=${cursor}`,
              { headers }
            )
          );
          assert.equal(res.status, 200);
          const body = await res.json();
          for (const item of body.families) {
            assert.equal(item.safetyStatus, "unconfirmed");
            collectedIds.push(item.id);
          }
          cursor = body.nextCursor;
        }

        assert.equal(cursor, null);
        assert.equal(collectedIds.length, 50);
        assert.equal(new Set(collectedIds).size, 50);
      }
    );
  });

  it("stops scanning immediately on page 1 when BE sort order guarantees no more sos or safe matches", async () => {
    const sosDataset: MockFamilyRow[] = [
      ...Array.from({ length: 10 }, (_, i) => ({
        id: makeFamilyId(i),
        name: `SOS ${i}`,
        coverage_complete: true,
        safety_status: "sos" as const,
        visible_members: 2,
      })),
      ...Array.from({ length: 500 }, (_, i) => ({
        id: makeFamilyId(10 + i),
        name: `Safe ${i}`,
        coverage_complete: true,
        safety_status: "safe" as const,
        visible_members: 2,
      })),
    ];

    const safeDataset: MockFamilyRow[] = [
      ...Array.from({ length: 10 }, (_, i) => ({
        id: makeFamilyId(i),
        name: `SOS ${i}`,
        coverage_complete: true,
        safety_status: "sos" as const,
        visible_members: 2,
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        id: makeFamilyId(10 + i),
        name: `Safe ${i}`,
        coverage_complete: true,
        safety_status: "safe" as const,
        visible_members: 2,
      })),
      ...Array.from({ length: 500 }, (_, i) => ({
        id: makeFamilyId(20 + i),
        name: `Unconfirmed ${i}`,
        coverage_complete: true,
        safety_status: "unconfirmed" as const,
        visible_members: 2,
      })),
    ];

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "https://api.cuak.internal:8443", NODE_ENV: "test" },
      async (config) => {
        const params = (config.params ?? {}) as { limit?: number; cursor?: string; city_id?: string };
        const rows = params.city_id === "safe-test" ? safeDataset : sosDataset;
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          data: {
            request_id: "req-exact",
            payload: paginateMockFamilies(rows, Number(params.limit ?? 25), params.cursor),
          },
        };
      },
      async (recorded) => {
        const headers = { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` };
        const sosRes = await familiesGet(
          new Request("http://localhost:3000/api/operator/families?status=sos&limit=10", { headers })
        );
        assert.equal(sosRes.status, 200);
        const sosBody = await sosRes.json();
        assert.equal(sosBody.families.length, 10);
        assert.equal(sosBody.nextCursor, null);
        assert.equal(recorded.length, 1);

        const safeRes = await familiesGet(
          new Request(
            "http://localhost:3000/api/operator/families?city_id=safe-test&status=safe&limit=10",
            { headers }
          )
        );
        assert.equal(safeRes.status, 200);
        const safeBody = await safeRes.json();
        assert.equal(safeBody.families.length, 10);
        assert.equal(safeBody.nextCursor, null);
        assert.equal(recorded.length, 2);
      }
    );
  });

  it("merges live broadcast batches without injecting initial simulation batches", () => {
    assert.deepEqual(mergeConsoleBroadcastBatches([], {}), []);

    const batchOne: BroadcastBatchRecord = {
      id: makeFamilyId(1),
      createdAt: "2026-12-12T10:00:00Z",
      operatorName: "Operator Sleman",
      regionLabel: "Kab. Sleman",
      internalTitle: "Peringatan Awal",
      category: "hazard_info",
      messageBody: "Pantau informasi resmi MAGMA Indonesia.",
      targetCount: 1,
      summary: { accepted: 1, sent: 0, delivered: 0, failed: 0, unknown: 0 },
      recipients: [],
      gatewayMode: "httpsms_live",
      isSimulated: false,
    };
    const batchOneUpdated: BroadcastBatchRecord = {
      ...batchOne,
      internalTitle: "Batch Diperbarui",
    };

    const merged = mergeConsoleBroadcastBatches([batchOne, batchOne], {
      [batchOne.id]: batchOneUpdated,
    });
    assert.equal(merged.length, 1);
    assert.equal(merged[0].internalTitle, "Batch Diperbarui");
  });

  it("synchronizes non-Lumajang radius center to allowedRegions[0] when hasCustomCenter is false and preserves null without geometry", () => {
    const initialFilter: RegionFilterState = {
      kabupatenId: "all",
      kecamatanId: "all",
      useRadiusFilter: false,
      radiusKm: 8,
      radiusCenterLat: null,
      radiusCenterLng: null,
    };

    const slemanRegion: KabupatenOption = {
      id: "kab-sleman",
      name: "Kab. Sleman",
      province: "DI Yogyakarta",
      centerLat: -7.612,
      centerLng: 110.431,
      kecamatan: [
        {
          id: "kec-pakem",
          name: "Kec. Pakem",
          centerLat: -7.665,
          centerLng: 110.418,
        },
      ],
    };

    const syncedFilter = resolveEffectiveFilter(initialFilter, [slemanRegion], false);
    assert.equal(syncedFilter.radiusCenterLat, -7.612);
    assert.equal(syncedFilter.radiusCenterLng, 110.431);

    const customFilter = resolveEffectiveFilter(
      { ...initialFilter, useRadiusFilter: true, radiusCenterLat: -7.7, radiusCenterLng: 110.5 },
      [slemanRegion],
      true
    );
    assert.equal(customFilter.radiusCenterLat, -7.7);
    assert.equal(customFilter.radiusCenterLng, 110.5);

    const noRegionFilter = resolveEffectiveFilter(initialFilter, [], false);
    assert.equal(noRegionFilter.radiusCenterLat, null);
    assert.equal(noRegionFilter.radiusCenterLng, null);

    const nullCenterFilter = resolveEffectiveFilter(
      initialFilter,
      [{ ...slemanRegion, centerLat: null, centerLng: null }],
      false
    );
    assert.equal(nullCenterFilter.radiusCenterLat, null);
    assert.equal(nullCenterFilter.radiusCenterLng, null);
  });

  it("resets stale coordinates and useRadiusFilter when switching regions without geometry or clearing center", () => {
    const kabA: KabupatenOption = {
      id: "kab-A",
      name: "Kab. A",
      province: "Jawa Timur",
      centerLat: -8.133,
      centerLng: 112.978,
      kecamatan: [
        { id: "kec-1", name: "Kec. 1", centerLat: -8.21, centerLng: 112.91 },
        { id: "kec-2", name: "Kec. 2", centerLat: null, centerLng: null },
      ],
    };
    const kabB: KabupatenOption = {
      id: "kab-B",
      name: "Kab. B",
      province: "Jawa Timur",
      centerLat: null,
      centerLng: null,
      kecamatan: [
        { id: "kec-b1", name: "Kec. B1", centerLat: -7.95, centerLng: 112.63 },
        { id: "kec-b2", name: "Kec. B2", centerLat: null, centerLng: null },
      ],
    };
    const kabZero: KabupatenOption = {
      id: "kab-zero",
      name: "Kab. Zero",
      province: "Equatorial",
      centerLat: 0,
      centerLng: 0,
      kecamatan: [],
    };

    const startFilter: RegionFilterState = {
      kabupatenId: "kab-A",
      kecamatanId: "all",
      useRadiusFilter: true,
      radiusKm: 8,
      radiusCenterLat: -8.133,
      radiusCenterLng: 112.978,
    };

    // 1. kab-A (valid center, useRadiusFilter: true) -> kab-B (null center) resets center to null and useRadiusFilter to false
    const switchedToKabB = applyKabupatenFilterChange(startFilter, "kab-B", [kabA, kabB]);
    assert.equal(switchedToKabB.kabupatenId, "kab-B");
    assert.equal(switchedToKabB.kecamatanId, "all");
    assert.equal(switchedToKabB.radiusCenterLat, null);
    assert.equal(switchedToKabB.radiusCenterLng, null);
    assert.equal(switchedToKabB.useRadiusFilter, false);

    // Explicit (0, 0) center preserves useRadiusFilter: true
    const switchedToZero = applyKabupatenFilterChange(startFilter, "kab-zero", [kabA, kabZero]);
    assert.equal(switchedToZero.radiusCenterLat, 0);
    assert.equal(switchedToZero.radiusCenterLng, 0);
    assert.equal(switchedToZero.useRadiusFilter, true);

    // 2. kab-A -> "all" when allowedRegions[0] has null center resets to null and false
    const switchedToAllNullFirst = applyKabupatenFilterChange(startFilter, "all", [kabB, kabA]);
    assert.equal(switchedToAllNullFirst.kabupatenId, "all");
    assert.equal(switchedToAllNullFirst.radiusCenterLat, null);
    assert.equal(switchedToAllNullFirst.radiusCenterLng, null);
    assert.equal(switchedToAllNullFirst.useRadiusFilter, false);

    // 3. kec-1 (valid center) -> kec-2 (null center) falls back to parent kab-A center, never retaining kec-1 center
    const atKec1 = applyKecamatanFilterChange(startFilter, "kec-1", [kabA, kabB]);
    assert.equal(atKec1.radiusCenterLat, -8.21);
    assert.equal(atKec1.radiusCenterLng, 112.91);
    assert.equal(atKec1.useRadiusFilter, true);

    const atKec2 = applyKecamatanFilterChange(atKec1, "kec-2", [kabA, kabB]);
    assert.equal(atKec2.kecamatanId, "kec-2");
    assert.equal(atKec2.radiusCenterLat, -8.133);
    assert.equal(atKec2.radiusCenterLng, 112.978);
    assert.equal(atKec2.useRadiusFilter, true);

    // kec-b1 (valid center) -> kec-b2 (null center) under kab-B (null center) resets to null and false
    const atKecB1 = applyKecamatanFilterChange(
      { ...switchedToKabB, useRadiusFilter: true, radiusCenterLat: -7.95, radiusCenterLng: 112.63 },
      "kec-b1",
      [kabA, kabB]
    );
    assert.equal(atKecB1.radiusCenterLat, -7.95);
    assert.equal(atKecB1.radiusCenterLng, 112.63);

    const atKecB2 = applyKecamatanFilterChange(
      { ...atKecB1, useRadiusFilter: true },
      "kec-b2",
      [kabA, kabB]
    );
    assert.equal(atKecB2.radiusCenterLat, null);
    assert.equal(atKecB2.radiusCenterLng, null);
    assert.equal(atKecB2.useRadiusFilter, false);

    // 4. updateRadiusFilter clearing radiusCenterLat: null forces useRadiusFilter: false
    const clearedLat = applyRadiusFilterPatch(startFilter, { radiusCenterLat: null });
    assert.equal(clearedLat.radiusCenterLat, null);
    assert.equal(clearedLat.useRadiusFilter, false);

    const clearedLatWithTrue = applyRadiusFilterPatch(startFilter, {
      radiusCenterLat: null,
      useRadiusFilter: true,
    });
    assert.equal(clearedLatWithTrue.radiusCenterLat, null);
    assert.equal(clearedLatWithTrue.useRadiusFilter, false);
  });
});
