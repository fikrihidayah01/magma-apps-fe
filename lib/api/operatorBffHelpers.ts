import { NextResponse } from "next/server";
import { BackendApiError } from "@/lib/api/server";
import { NO_STORE_HEADERS } from "@/lib/auth/constants";
import {
  monitoringFilterQuerySchema,
  normalizeOptionalQueryString,
  operatorFamiliesQuerySchema,
  operatorMapQuerySchema,
  parseOptionalQueryInt,
  parseOptionalQueryNumber,
  type MonitoringFilterQuery,
  type OperatorFamiliesQuery,
  type OperatorMapQuery,
} from "@/lib/validation/operatorSchemas";

export function jsonNoStore(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): NextResponse {
  const headers = extraHeaders
    ? { ...NO_STORE_HEADERS, ...extraHeaders }
    : NO_STORE_HEADERS;
  return NextResponse.json(body, { status, headers });
}

export function handleBackendRouteError(
  error: unknown,
  fallbackMessage: string
): NextResponse {
  if (error instanceof BackendApiError) {
    const extra = error.retryAfter
      ? { "Retry-After": error.retryAfter }
      : undefined;
    return jsonNoStore({ message: error.message }, error.status, extra);
  }
  return jsonNoStore({ message: fallbackMessage }, 500);
}

function extractBaseFilterInput(searchParams: URLSearchParams) {
  return {
    city_id: normalizeOptionalQueryString(searchParams.get("city_id")),
    district_id: normalizeOptionalQueryString(searchParams.get("district_id")),
    center_lat: parseOptionalQueryNumber(searchParams.get("center_lat")),
    center_lng: parseOptionalQueryNumber(searchParams.get("center_lng")),
    radius_m: parseOptionalQueryNumber(searchParams.get("radius_m")),
    context_id: normalizeOptionalQueryString(searchParams.get("context_id")),
  };
}

export type QueryParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

export function parseFilterQueryFromUrl(
  url: string
): QueryParseResult<MonitoringFilterQuery> {
  const { searchParams } = new URL(url);
  const parsed = monitoringFilterQuerySchema.safeParse(
    extractBaseFilterInput(searchParams)
  );
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Parameter filter tidak valid.",
    };
  }
  return { ok: true, data: parsed.data };
}

export function parseMapQueryFromUrl(
  url: string
): QueryParseResult<OperatorMapQuery> {
  const { searchParams } = new URL(url);
  const parsed = operatorMapQuerySchema.safeParse({
    ...extractBaseFilterInput(searchParams),
    bbox: normalizeOptionalQueryString(searchParams.get("bbox")),
    zoom: parseOptionalQueryInt(searchParams.get("zoom")),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Parameter peta tidak valid.",
    };
  }
  return { ok: true, data: parsed.data };
}

export function parseFamiliesQueryFromUrl(
  url: string
): QueryParseResult<OperatorFamiliesQuery> {
  const { searchParams } = new URL(url);
  const parsed = operatorFamiliesQuerySchema.safeParse({
    ...extractBaseFilterInput(searchParams),
    limit: parseOptionalQueryInt(searchParams.get("limit")),
    cursor: normalizeOptionalQueryString(searchParams.get("cursor")),
    status: normalizeOptionalQueryString(searchParams.get("status")),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Parameter daftar keluarga tidak valid.",
    };
  }
  return { ok: true, data: parsed.data };
}

export function toBackendFilterParams(
  filter: MonitoringFilterQuery
): Record<string, string | number | undefined> {
  const params: Record<string, string | number | undefined> = {};
  if (filter.city_id !== undefined) params.city_id = filter.city_id;
  if (filter.district_id !== undefined) params.district_id = filter.district_id;
  if (filter.context_id !== undefined) params.context_id = filter.context_id;
  if (
    filter.center_lat !== undefined &&
    filter.center_lng !== undefined &&
    filter.radius_m !== undefined
  ) {
    params.center_lat = filter.center_lat;
    params.center_lng = filter.center_lng;
    params.radius_m = filter.radius_m;
  }
  return params;
}
