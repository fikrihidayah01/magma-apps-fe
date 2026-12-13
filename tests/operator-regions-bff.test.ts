import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as regionsGet } from "@/app/api/operator/regions/route";
import { BACKEND_SESSION_COOKIE_NAME } from "@/lib/api/server";
import {
  EXPECTED_NO_STORE,
  VALID_TOKEN,
  withEnvAndAxiosAdapter,
} from "./helpers/mockBackendAdapter";

describe("Operator Regions BFF (/api/operator/regions)", () => {
  it("enforces auth, validates region_id, proxies live MultiPolygon regions, and handles 403 scope errors", async () => {
    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: "http://localhost:8080", NODE_ENV: "test" },
      async (config) => {
        const params = (config.params ?? {}) as { region_id?: string };
        if (params.region_id === "outside-scope") {
          return {
            status: 403,
            statusText: "Forbidden",
            headers: {},
            data: {
              request_id: "req-403",
              payload: { error: { code: 403, message: "access outside scope" } },
            },
          };
        }
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          data: {
            request_id: "req-reg",
            payload: {
              regions: [
                {
                  id: "3508",
                  parent_id: null,
                  name: "Kab. Lumajang",
                  level: "city",
                  source: "kemendagri",
                  boundary_version: "2024",
                  data_mode: "live",
                  boundary: {
                    type: "MultiPolygon",
                    coordinates: [[[[112.9, -8.1], [113.0, -8.1], [113.0, -8.2], [112.9, -8.1]]]],
                  },
                },
              ],
            },
          },
        };
      },
      async (recorded) => {
        const unauthRes = await regionsGet(
          new Request("http://localhost:3000/api/operator/regions")
        );
        assert.equal(unauthRes.status, 401);
        assert.equal(unauthRes.headers.get("cache-control"), EXPECTED_NO_STORE);
        assert.equal(recorded.length, 0);

        const tooLongId = "x".repeat(129);
        const invalidRes = await regionsGet(
          new Request(`http://localhost:3000/api/operator/regions?region_id=${tooLongId}`, {
            headers: { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` },
          })
        );
        assert.equal(invalidRes.status, 422);
        assert.equal(recorded.length, 0);

        const okRes = await regionsGet(
          new Request("http://localhost:3000/api/operator/regions?region_id=3508", {
            headers: { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` },
          })
        );
        assert.equal(okRes.status, 200);
        assert.equal(okRes.headers.get("cache-control"), EXPECTED_NO_STORE);
        const body = (await okRes.json()) as {
          regions: Array<{ id: string; boundary: { type: string } }>;
          sourceMode: string;
        };
        assert.equal(body.sourceMode, "live");
        assert.equal(body.regions[0].id, "3508");
        assert.equal(body.regions[0].boundary.type, "MultiPolygon");
        assert.equal(recorded[0].params?.region_id, "3508");
        assert.equal(
          recorded[0].headers.cookie,
          `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}`
        );

        const forbiddenRes = await regionsGet(
          new Request("http://localhost:3000/api/operator/regions?region_id=outside-scope", {
            headers: { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` },
          })
        );
        assert.equal(forbiddenRes.status, 403);
      }
    );
  });

  it("fails closed with 503 and NO_STORE_HEADERS when BACKEND_API_URL is unset", async () => {
    await withEnvAndAxiosAdapter(
      { BACKEND_API_URL: undefined, NODE_ENV: "test" },
      null,
      async (recorded) => {
        const unauthRes = await regionsGet(
          new Request("http://localhost:3000/api/operator/regions")
        );
        assert.equal(unauthRes.status, 503);
        assert.equal(unauthRes.headers.get("cache-control"), EXPECTED_NO_STORE);

        const authRes = await regionsGet(
          new Request("http://localhost:3000/api/operator/regions", {
            headers: { Cookie: `${BACKEND_SESSION_COOKIE_NAME}=${VALID_TOKEN}` },
          })
        );
        assert.equal(authRes.status, 503);
        assert.equal(authRes.headers.get("cache-control"), EXPECTED_NO_STORE);
        assert.equal(recorded.length, 0);
      }
    );
  });
});
