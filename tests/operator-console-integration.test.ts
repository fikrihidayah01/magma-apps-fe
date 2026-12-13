import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as familiesGet } from "@/app/api/operator/families/route";
import {
  buildSimulationConsoleSnapshot,
  detectSimulationSourceMode,
  mergeConsoleBroadcastBatches,
  resolveEffectiveFilter,
  resolveOperatorDataSource,
} from "@/features/console/useOperatorConsoleData";
import { BACKEND_SESSION_COOKIE_NAME } from "@/lib/api/server";
import { OPERATOR_ACCOUNTS } from "@/lib/auth/constants";
import { INITIAL_OPERATIONAL_BROADCAST_BATCHES } from "@/lib/data/operatorDataset";
import type { BroadcastBatchRecord, RegionFilterState } from "@/types/cuak";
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

  it("detects simulation fallback when operator.isSimulated is false and preserves initial broadcast batches", () => {
    const lumajang = OPERATOR_ACCOUNTS.operator_lumajang;
    assert.equal(lumajang.isSimulated, false);

    assert.equal(resolveOperatorDataSource(lumajang.isSimulated, false), "live");
    const detected = detectSimulationSourceMode([
      { sourceMode: "simulation" },
      { sourceMode: "simulation" },
    ]);
    assert.equal(detected, true);
    assert.equal(resolveOperatorDataSource(lumajang.isSimulated, detected), "simulation");

    assert.deepEqual(mergeConsoleBroadcastBatches("live", [], {}), []);

    const simInitial = mergeConsoleBroadcastBatches("simulation", [], {});
    assert.equal(simInitial.length, INITIAL_OPERATIONAL_BROADCAST_BATCHES.length);

    const addedBatch: BroadcastBatchRecord = {
      ...INITIAL_OPERATIONAL_BROADCAST_BATCHES[0],
      id: "batch-added-01",
      internalTitle: "Batch Baru Operator",
    };
    const updatedInitial: BroadcastBatchRecord = {
      ...INITIAL_OPERATIONAL_BROADCAST_BATCHES[0],
      internalTitle: "Batch Diperbarui",
    };
    const mergedSim = mergeConsoleBroadcastBatches(
      "simulation",
      [addedBatch],
      { [updatedInitial.id]: updatedInitial }
    );
    assert.equal(mergedSim[0].id, "batch-added-01");
    assert.equal(
      mergedSim.find((b) => b.id === updatedInitial.id)?.internalTitle,
      "Batch Diperbarui"
    );
  });

  it("synchronizes non-Lumajang radius center to operator_sleman allowedRegions[0] when hasCustomCenter is false", () => {
    const sleman = OPERATOR_ACCOUNTS.operator_sleman;
    const initialFilter: RegionFilterState = {
      kabupatenId: "all",
      kecamatanId: "all",
      useRadiusFilter: true,
      radiusKm: 8,
      radiusCenterLat: -8.133,
      radiusCenterLng: 112.978,
    };

    const snapshot = buildSimulationConsoleSnapshot(
      sleman.allowedKabupatenIds,
      initialFilter,
      false
    );
    const slemanCenter = snapshot.allowedRegions[0];
    assert.equal(slemanCenter.id, "kab-sleman");
    assert.equal(snapshot.effectiveFilter.radiusCenterLat, slemanCenter.centerLat);
    assert.equal(snapshot.effectiveFilter.radiusCenterLng, slemanCenter.centerLng);
    assert.ok(snapshot.filteredMembers.length > 0);
    assert.ok(snapshot.filteredFamilies.length > 0);
    assert.equal(snapshot.filteredFamilies[0].breakdownCountsKnown, true);
    assert.ok(snapshot.filteredFamilies[0].circle.memberIds.length > 0);

    const customFilter = resolveEffectiveFilter(
      { ...initialFilter, radiusCenterLat: -7.7, radiusCenterLng: 110.5 },
      snapshot.allowedRegions,
      true
    );
    assert.equal(customFilter.radiusCenterLat, -7.7);
    assert.equal(customFilter.radiusCenterLng, 110.5);
  });
});
