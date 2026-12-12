import { NextResponse } from "next/server";
import {
  BackendApiError,
  backendRequest,
  isBackendConfigured,
} from "@/lib/api/server";
import {
  backendOperatorRegionsPayloadSchema,
  operatorRegionsQuerySchema,
  type BackendOperatorRegion,
} from "@/lib/auth/backendSchemas";
import { NO_STORE_HEADERS } from "@/lib/auth/constants";
import {
  getLiveOperatorToken,
  getOperatorSession,
} from "@/lib/auth/session";
import { OPERATIONAL_REGIONS } from "@/lib/data/operatorRegions";

function buildSimulationRegions(
  allowedKabupatenIds: string[]
): BackendOperatorRegion[] {
  const allowedSet = new Set(allowedKabupatenIds);
  const regions: BackendOperatorRegion[] = [];

  for (const kab of OPERATIONAL_REGIONS) {
    if (!allowedSet.has(kab.id)) continue;

    regions.push({
      id: kab.id,
      parent_id: null,
      name: kab.name,
      level: "city",
      source: "local_reference",
      boundary_version: "sim-v1",
      data_mode: "simulation",
      boundary: null,
    });

    for (const kec of kab.kecamatan) {
      regions.push({
        id: kec.id,
        parent_id: kab.id,
        name: kec.name,
        level: "district",
        source: "local_reference",
        boundary_version: "sim-v1",
        data_mode: "simulation",
        boundary: null,
      });
    }
  }

  return regions;
}

export async function GET(request: Request) {
  const rawRegionId = new URL(request.url).searchParams.get("region_id");
  const normalizedRegionId =
    rawRegionId !== null && rawRegionId.trim().length > 0
      ? rawRegionId
      : undefined;

  if (isBackendConfigured()) {
    const token = await getLiveOperatorToken(request);
    if (!token) {
      return NextResponse.json(
        { message: "Sesi operator tidak aktif atau tidak berwenang." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const parsedQuery = operatorRegionsQuerySchema.safeParse({
      region_id: normalizedRegionId,
    });
    if (!parsedQuery.success) {
      return NextResponse.json(
        {
          message:
            parsedQuery.error.issues[0]?.message ??
            "Parameter region_id tidak valid.",
        },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    const regionId = parsedQuery.data.region_id;

    try {
      const res = await backendRequest<unknown>({
        method: "GET",
        path: "/api/v1/operator/regions",
        operatorToken: token,
        params: regionId ? { region_id: regionId } : undefined,
        fallbackMessage: "Gagal memuat daftar wilayah operator.",
      });

      const parsedPayload = backendOperatorRegionsPayloadSchema.safeParse(
        res.payload
      );
      if (!parsedPayload.success) {
        return NextResponse.json(
          { message: "Format daftar wilayah dari backend tidak valid." },
          { status: 502, headers: NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        {
          regions: parsedPayload.data.regions,
          sourceMode: "live",
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    } catch (error: unknown) {
      if (error instanceof BackendApiError) {
        return NextResponse.json(
          { message: error.message },
          { status: error.status, headers: NO_STORE_HEADERS }
        );
      }
      return NextResponse.json(
        { message: "Gagal memuat daftar wilayah operator." },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }
  }

  const session = await getOperatorSession(request);
  if (!session || session.role !== "operator") {
    return NextResponse.json(
      { message: "Sesi operator tidak aktif atau tidak berwenang." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const parsedQuery = operatorRegionsQuerySchema.safeParse({
    region_id: normalizedRegionId,
  });
  if (!parsedQuery.success) {
    return NextResponse.json(
      {
        message:
          parsedQuery.error.issues[0]?.message ??
          "Parameter region_id tidak valid.",
      },
      { status: 422, headers: NO_STORE_HEADERS }
    );
  }

  const regionId = parsedQuery.data.region_id;
  const scopedRegions = buildSimulationRegions(session.allowedKabupatenIds);

  if (regionId) {
    const matched = scopedRegions.filter((region) => region.id === regionId);
    if (matched.length === 0) {
      return NextResponse.json(
        { message: "Wilayah yang diminta berada di luar cakupan operator." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { regions: matched, sourceMode: "simulation" },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { regions: scopedRegions, sourceMode: "simulation" },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
