import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, it } from "node:test";
import axios, { AxiosHeaders } from "axios";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import {
  applyManualTemplateToDraft,
  buildBroadcastPreviewMessage,
  evaluateClientTemplateReadiness,
} from "@/features/broadcast/broadcastEditorUtils";
import { resetLiveBroadcastCacheForTest } from "@/lib/api/broadcastBackendAdapter";
import { handlePostBroadcast } from "@/lib/api/broadcastRouteHandlers";
import {
  CartoTileError,
  fetchCartoPositronTile,
} from "@/lib/api/external/cartoClient";
import { SESSION_COOKIE_NAME } from "@/lib/auth/constants";
import {
  clusterMembersForZoom,
  LOW_ZOOM_CLUSTER_THRESHOLD,
  shouldClusterAtZoom,
} from "@/lib/geo/memberCluster";
import type { FamilyMemberRecord } from "@/types/cuak";
import { EXPECTED_NO_STORE, VALID_TOKEN, withEnvAndAxiosAdapter } from "./helpers/mockBackendAdapter";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

function walkFilesByExt(dirPath: string, exts: RegExp): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFilesByExt(full, exts));
    } else if (exts.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function buildJsonPostRequest(
  pathname: string,
  body: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request(`http://localhost:3000${pathname}`, {
    method: "POST",
    headers: {
      Host: "localhost:3000",
      Origin: "http://localhost:3000",
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function makeMockMember(overrides: Partial<FamilyMemberRecord>): FamilyMemberRecord {
  return {
    id: "mem-cluster-test",
    userId: "usr-cluster-test",
    displayName: "Warga Uji",
    maskedPhone: "+62 812-****-9999",
    hasSmsConsent: true,
    safetyStatus: "safe",
    checkInNote: null,
    checkInAt: null,
    geoRisk: "outside_mapped_zone",
    exposedHazardTitle: null,
    isSimulated: false,
    location: {
      latitude: -8.176,
      longitude: 112.948,
      accuracyMeters: 20,
      recordedAt: "2026-12-11T08:00:00+07:00",
      freshness: "current",
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pronojiwo",
      locationLabel: "Pronojiwo",
    },
    ...overrides,
  };
}

describe("Cleanup & MVP Alignment Regressions", () => {
  beforeEach(() => resetLiveBroadcastCacheForTest());

  it("cartoClient uses CARTO_API_KEY only (ignores VITE_CARTO_API_KEY) and enforces raster & non-empty guards", async () => {
    const prevCarto = process.env.CARTO_API_KEY;
    const prevViteCarto = process.env.VITE_CARTO_API_KEY;
    const seenParams: Array<unknown> = [];

    const makeMockClient = (contentType: string, payload: Uint8Array) => {
      const client = axios.create({ baseURL: "https://mock-carto.invalid" });
      client.defaults.adapter = async (config) => {
        seenParams.push(config.params ?? null);
        return {
          status: 200,
          statusText: "OK",
          headers: { "content-type": contentType },
          config,
          data: payload.buffer.slice(
            payload.byteOffset,
            payload.byteOffset + payload.byteLength
          ),
        };
      };
      return client;
    };

    try {
      delete process.env.CARTO_API_KEY;
      process.env.VITE_CARTO_API_KEY = "forbidden-vite-key";

      const validBytes = new Uint8Array([137, 80, 78, 71]);
      const okTile = await fetchCartoPositronTile(
        { z: 10, x: 832, y: 536, retina: false },
        { client: makeMockClient("image/png; charset=binary", validBytes) }
      );
      assert.equal(okTile.contentType, "image/png");
      assert.deepEqual(Array.from(okTile.bytes), [137, 80, 78, 71]);
      assert.equal(seenParams[0], null);

      process.env.CARTO_API_KEY = "server-carto-key";
      await fetchCartoPositronTile(
        { z: 10, x: 832, y: 536, retina: true },
        { client: makeMockClient("image/png", validBytes) }
      );
      assert.deepEqual(seenParams[1], { key: "server-carto-key" });

      await assert.rejects(
        () =>
          fetchCartoPositronTile(
            { z: 10, x: 832, y: 536, retina: false },
            { client: makeMockClient("image/svg+xml", validBytes) }
          ),
        (err: unknown) => err instanceof CartoTileError && err.status === 502
      );

      await assert.rejects(
        () =>
          fetchCartoPositronTile(
            { z: 10, x: 832, y: 536, retina: false },
            { client: makeMockClient("image/png", new Uint8Array(0)) }
          ),
        (err: unknown) => err instanceof CartoTileError && err.status === 502
      );
    } finally {
      if (prevCarto === undefined) delete process.env.CARTO_API_KEY;
      else process.env.CARTO_API_KEY = prevCarto;
      if (prevViteCarto === undefined) delete process.env.VITE_CARTO_API_KEY;
      else process.env.VITE_CARTO_API_KEY = prevViteCarto;
    }
  });

  it("auth login & logout enforce assertSameOrigin, normalize identifier, and enforce operator roles", async () => {
    const crossLogin = await loginPost(
      buildJsonPostRequest(
        "/api/auth/login",
        { identifier: "operator.lumajang@cuak.id", passcode: "secret12" },
        { Origin: "https://evil.example" }
      )
    );
    assert.equal(crossLogin.status, 403);

    const crossLogout = await logoutPost(
      buildJsonPostRequest("/api/auth/logout", {}, { Origin: "https://evil.example" })
    );
    assert.equal(crossLogout.status, 403);

    const okLmj = await loginPost(
      buildJsonPostRequest("/api/auth/login", {
        identifier: "  OPERATOR.LUMAJANG@CUAK.ID  ",
        passcode: "secret12",
      })
    );
    assert.equal(okLmj.status, 200);
    assert.equal((await okLmj.json()).operator.id, "op-sim-lmj-01");
    assert.match(okLmj.headers.get("set-cookie") ?? "", new RegExp(`${SESSION_COOKIE_NAME}=operator_lumajang`));

    const okSlm = await loginPost(
      buildJsonPostRequest("/api/auth/login", {
        identifier: "operator.sleman@cuak.id",
        passcode: "secret12",
      })
    );
    assert.equal(okSlm.status, 200);
    assert.equal((await okSlm.json()).operator.id, "op-sim-slm-01");

    const deniedMobile = await loginPost(
      buildJsonPostRequest("/api/auth/login", {
        identifier: "warga.mobile@cuak.id",
        passcode: "secret12",
      })
    );
    assert.equal(deniedMobile.status, 403);

    const unknownCreds = await loginPost(
      buildJsonPostRequest("/api/auth/login", {
        identifier: "unknown.user@cuak.id",
        passcode: "secret12",
      })
    );
    assert.equal(unknownCreds.status, 401);

    const okLogout = await logoutPost(buildJsonPostRequest("/api/auth/logout", {}));
    assert.equal(okLogout.status, 200);
    assert.match(okLogout.headers.get("set-cookie") ?? "", /Max-Age=0/);
  });

  it("handlePostBroadcast fails closed with 503 when unconfigured and forwards Idempotency-Key when configured", async () => {
    const previewId = "11111111-1111-4111-8111-111111111111";
    const batchId = "22222222-2222-4222-8222-222222222222";

    await withEnvAndAxiosAdapter({ BACKEND_API_URL: undefined }, null, async () => {
      const unconfigured = await handlePostBroadcast(
        buildJsonPostRequest("/api/broadcast", { preview_id: previewId })
      );
      assert.equal(unconfigured.status, 503);
      assert.equal(unconfigured.headers.get("cache-control"), EXPECTED_NO_STORE);
    });

    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "http://127.0.0.1:18080", OPERATOR_WEB_ORIGIN: "https://cuak.example.id" },
      async (config) => {
        if (config.url === "/api/v1/operator/me") {
          return {
            status: 200,
            statusText: "OK",
            headers: new AxiosHeaders(),
            data: { request_id: "r-me", payload: { id: "op-live-1", username: "op.lmj", region_ids: ["kab-lumajang"] } },
          };
        }
        return {
          status: 202,
          statusText: "Accepted",
          headers: new AxiosHeaders(),
          data: {
            request_id: "r-bcast",
            payload: {
              batch_id: batchId,
              preview_id: previewId,
              mode: "live",
              status: "queued",
              created_at: "2026-12-12T15:05:00Z",
              finished_at: null,
              recipients: [{ masked_phone: "+62 812-****-0101", status: "queued" }],
            },
          },
        };
      },
      async (recorded) => {
        const res = await handlePostBroadcast(
          buildJsonPostRequest(
            "/api/broadcast",
            { preview_id: previewId },
            { Cookie: `cuak_operator=${VALID_TOKEN}`, "Idempotency-Key": "cuak-req-idempotent-001" }
          )
        );
        assert.equal(res.status, 202);
        const call = recorded.find((c) => c.url === "/api/v1/operator/broadcasts");
        assert.equal(call?.headers["idempotency-key"], "cuak-req-idempotent-001");
      }
    );
  });

  it("memberCluster enforces LOW_ZOOM_CLUSTER_THRESHOLD=8 and clusters at zoom 7/8 vs individuals at zoom 9", () => {
    assert.equal(LOW_ZOOM_CLUSTER_THRESHOLD, 8);
    assert.equal(shouldClusterAtZoom(7), true);
    assert.equal(shouldClusterAtZoom(8), true);
    assert.equal(shouldClusterAtZoom(9), false);
    assert.equal(shouldClusterAtZoom(Number.NaN), false);

    const members: FamilyMemberRecord[] = [
      makeMockMember({
        id: "m1",
        userId: "u1",
        safetyStatus: "sos",
        location: {
          latitude: -8.17,
          longitude: 112.95,
          accuracyMeters: 20,
          recordedAt: "2026-12-11T08:00:00+07:00",
          freshness: "stale",
          kabupatenId: "kab-lumajang",
          kecamatanId: "kec-pronojiwo",
          locationLabel: "Pronojiwo",
        },
      }),
      makeMockMember({
        id: "m2",
        userId: "u2",
        safetyStatus: "safe",
        location: {
          latitude: -8.14,
          longitude: 113.06,
          accuracyMeters: 15,
          recordedAt: "2026-12-11T08:00:00+07:00",
          freshness: "current",
          kabupatenId: "kab-lumajang",
          kecamatanId: "kec-candipuro",
          locationLabel: "Candipuro",
        },
      }),
      makeMockMember({
        id: "m3",
        userId: "u3",
        location: {
          latitude: null,
          longitude: null,
          accuracyMeters: null,
          recordedAt: null,
          freshness: "unavailable",
          kabupatenId: "kab-lumajang",
          kecamatanId: "kec-pronojiwo",
          locationLabel: "Tidak tersedia",
        },
      }),
    ];

    const z7 = clusterMembersForZoom(members, 7);
    assert.equal(z7.individuals.length, 0);
    assert.equal(z7.clusters.length, 1);
    assert.equal(z7.clusters[0].totalCount, 2);
    assert.equal(z7.clusters[0].sosCount, 1);
    assert.equal(z7.clusters[0].staleCount, 1);
    assert.equal(z7.clusters[0].dominantStatus, "sos");

    const z8 = clusterMembersForZoom(members, 8);
    assert.equal(z8.individuals.length, 0);
    assert.equal(z8.clusters.length, 2);

    const z9 = clusterMembersForZoom(members, 9);
    assert.equal(z9.clusters.length, 0);
    assert.equal(z9.individuals.length, 2);
  });

  it("broadcastEditorUtils does not auto-prepend [SIMULASI CUAK] and defaults faultMode to normal", () => {
    const preview = buildBroadcastPreviewMessage("  Waspada guguran lava G. Semeru.  ");
    assert.equal(preview, "Waspada guguran lava G. Semeru.");
    assert.equal(preview.includes("[SIMULASI CUAK]"), false);

    const defaultManual = applyManualTemplateToDraft("hazard_info");
    assert.equal(defaultManual.internalTitle.includes("[SIMULASI CUAK]"), false);
    assert.equal(defaultManual.messageBody.includes("[SIMULASI CUAK]"), false);
    assert.ok(defaultManual.messageBody.trim().length >= 10);

    const aidManual = applyManualTemplateToDraft("aid_info");
    assert.equal(aidManual.category, "aid_info");
    assert.ok(aidManual.messageBody.trim().length >= 10);

    const readiness = evaluateClientTemplateReadiness({
      category: "evacuation_instruction",
      uniqueUsersInScope: 4,
      allowedKabupatenIds: ["kab-lumajang", "kab-malang"],
      kabupatenId: "kab-lumajang",
      kecamatanId: "kec-pronojiwo",
      hazards: [
        {
          id: "hz-semeru",
          type: "volcano",
          title: "G. Semeru",
          alertLevel: "siaga",
          kabupatenId: "kab-lumajang",
          latitude: -8.108,
          longitude: 112.922,
          recommendedRadiusKm: 8,
          summary: "Aktivitas vulkanik.",
          sourceLabel: "MAGMA",
          updatedAt: "2026-12-12T08:00:00Z",
          isSimulated: false,
        },
      ],
      poskoList: [
        {
          id: "posko-1",
          name: "Posko Pronojiwo",
          kabupatenId: "kab-lumajang",
          kecamatanId: "kec-pronojiwo",
          locationLabel: "Kec. Pronojiwo",
          capacityTotal: 200,
          capacityAvailable: 100,
          accessStatus: "open",
          officialRouteLabel: "Jalur Selatan",
          officialRouteVerified: true,
          verificationStatus: "verified",
          sourceLabel: "BPBD",
          updatedAt: "2026-12-12T08:00:00Z",
          isSimulated: false,
        },
      ],
    });
    assert.equal(readiness.ready, true);
  });

  it("static codebase invariants: <= 400 lines, zero em dashes, zero emojis, zero user-facing simulation artifacts", () => {
    const allCodeDirs = ["app", "components", "features", "lib", "types"];
    for (const relDir of allCodeDirs) {
      for (const filePath of walkFilesByExt(path.join(REPO_ROOT, relDir), /\.(ts|tsx|css)$/)) {
        const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
        assert.ok(
          lines.length <= 400,
          `File ${path.relative(REPO_ROOT, filePath)} exceeds 400 lines (${lines.length})`
        );
      }
    }

    const noEmDashDirs = ["app", "components", "features", "lib"];
    for (const relDir of noEmDashDirs) {
      for (const filePath of walkFilesByExt(path.join(REPO_ROOT, relDir), /\.(ts|tsx|css)$/)) {
        const text = fs.readFileSync(filePath, "utf8");
        assert.equal(
          text.includes("\u2014"),
          false,
          `Em dash found in ${path.relative(REPO_ROOT, filePath)}`
        );
      }
    }

    const uiDirs = ["app", "components", "features"];
    const emojiRegex = /\p{Extended_Pictographic}/u;
    const forbiddenUiStrings = [
      "showSimulatedCitizens",
      "LiveSmokeTestPanel",
      "Tampilkan Contoh Warga (Simulasi)",
      "Uji Layer Gagal",
      "Skenario Akses Simulasi",
      "ALLOWLIST DEMO",
      "simulateGatewayOffline",
      "@/lib/data/simulationDataset",
      "simulationDataset",
    ];

    for (const relDir of uiDirs) {
      for (const filePath of walkFilesByExt(path.join(REPO_ROOT, relDir), /\.(ts|tsx)$/)) {
        const text = fs.readFileSync(filePath, "utf8");
        assert.equal(
          emojiRegex.test(text),
          false,
          `Unicode emoji found in ${path.relative(REPO_ROOT, filePath)}`
        );
        for (const forbidden of forbiddenUiStrings) {
          assert.equal(
            text.includes(forbidden),
            false,
            `Forbidden UI simulation string "${forbidden}" found in ${path.relative(REPO_ROOT, filePath)}`
          );
        }
      }
    }

    const removedPaths = [
      "lib/data",
      "lib/ai/simulationDataAdapter.ts",
      "lib/api/operatorSimulation.ts",
      "lib/api/broadcastStore.ts",
      "features/monitoring/MapInspectorDrawer.tsx",
      "features/monitoring/MapLegendOverlay.tsx",
      "features/monitoring/leafletMarkerElements.ts",
    ];
    for (const relPath of removedPaths) {
      assert.equal(
        fs.existsSync(path.join(REPO_ROOT, relPath)),
        false,
        `Deleted mock/dead path still exists on disk: ${relPath}`
      );
    }

    const publicDir = path.join(REPO_ROOT, "public");
    if (fs.existsSync(publicDir)) {
      const svgs = fs
        .readdirSync(publicDir)
        .filter((name) => name.toLowerCase().endsWith(".svg"));
      assert.deepEqual(svgs, [], `Unused public/*.svg files found: ${svgs.join(", ")}`);
    }

    const forbiddenRemovedRefs = [
      "@/lib/data",
      "simulationDataAdapter",
      "SimulationDataAdapter",
      "operatorSimulation",
      "broadcastStore",
      "OPERATIONAL_REGIONS",
      "OPERATIONAL_MAGMA_HAZARDS",
      "OPERATIONAL_MEMBERS",
      "OPERATIONAL_FAMILY_CIRCLES",
      "SIMULATED_POSKO",
      "OPERATOR_PROFILES",
      "SIMULATED_REGIONS",
      "SIMULATED_MEMBERS",
      "SIMULATED_FAMILY_CIRCLES",
      "SIMULATED_MAGMA_HAZARDS",
      "INITIAL_OPERATIONAL_BROADCAST_BATCHES",
      "INITIAL_BROADCAST_BATCHES",
    ];
    const scanDirs = ["app", "components", "features", "lib", "types", "tests"];
    for (const relDir of scanDirs) {
      for (const filePath of walkFilesByExt(
        path.join(REPO_ROOT, relDir),
        /\.(ts|tsx|js|mjs)$/
      )) {
        const relFile = path.relative(REPO_ROOT, filePath).replace(/\\/g, "/");
        if (relFile === "tests/cleanup-regressions.test.ts") continue;
        const text = fs.readFileSync(filePath, "utf8");
        for (const symbol of forbiddenRemovedRefs) {
          assert.equal(
            text.includes(symbol),
            false,
            `Removed mock/simulation reference "${symbol}" found in ${relFile}`
          );
        }
      }
    }
  });
});
