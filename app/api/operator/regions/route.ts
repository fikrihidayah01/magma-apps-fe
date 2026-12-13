import { NextResponse } from "next/server";
import {
  BackendApiError,
  backendRequest,
  isBackendConfigured,
} from "@/lib/api/server";
import {
  backendOperatorRegionsPayloadSchema,
  operatorRegionsQuerySchema,
} from "@/lib/auth/backendSchemas";
import { NO_STORE_HEADERS } from "@/lib/auth/constants";
import { getLiveOperatorToken } from "@/lib/auth/session";

export async function GET(request: Request) {
  if (!isBackendConfigured()) {
    return NextResponse.json(
      { message: "Layanan backend belum dikonfigurasi." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const rawRegionId = new URL(request.url).searchParams.get("region_id");
  const normalizedRegionId =
    rawRegionId !== null && rawRegionId.trim().length > 0
      ? rawRegionId
      : undefined;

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
