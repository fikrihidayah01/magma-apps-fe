import { apiClient } from "@/lib/api/client";
import { mapBackendRegionsToKabupatenOptions } from "@/lib/api/mappers/operatorMappers";
import type { BackendOperatorRegion } from "@/lib/auth/backendSchemas";
import type {
  KabupatenOption,
  OperatorDashboardSnapshot,
  OperatorDataSourceMode,
  OperatorHazardLayersSnapshot,
  OperatorMapSnapshot,
  RegionFilterState,
} from "@/types/cuak";

export function isOperatorRequestAborted(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") {
    return true;
  }
  if (typeof error === "object" && error !== null) {
    const record = error as { name?: unknown; code?: unknown };
    if (record.name === "CanceledError" || record.code === "ERR_CANCELED") {
      return true;
    }
  }
  return false;
}

export function extractOperatorApiError(
  error: unknown,
  fallbackMessage: string
): { status: number; message: string } {
  if (typeof error === "object" && error !== null) {
    const response = (
      error as {
        response?: { status?: unknown; data?: { message?: unknown } };
      }
    ).response;
    if (response) {
      const status =
        typeof response.status === "number" ? response.status : 502;
      const rawMessage = response.data?.message;
      const message =
        typeof rawMessage === "string" && rawMessage.trim().length > 0
          ? rawMessage.trim()
          : fallbackMessage;
      return { status, message };
    }
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return { status: 500, message: error.message };
  }
  return { status: 500, message: fallbackMessage };
}

function isDistrictAsKabupaten(
  kabupatenId: string,
  allowedRegions?: KabupatenOption[]
): boolean {
  if (kabupatenId.startsWith("kec-")) {
    return true;
  }
  return Boolean(
    allowedRegions?.some((region) =>
      region.kecamatan.some((kec) => kec.id === kabupatenId)
    )
  );
}

export function buildMonitoringFilterParams(
  filter: RegionFilterState,
  allowedRegions?: KabupatenOption[]
): Record<string, string | number> {
  const params: Record<string, string | number> = {};

  if (filter.kabupatenId !== "all") {
    if (isDistrictAsKabupaten(filter.kabupatenId, allowedRegions)) {
      if (filter.kecamatanId === "all") {
        params.district_id = filter.kabupatenId;
      }
    } else {
      params.city_id = filter.kabupatenId;
    }
  }
  if (filter.kecamatanId !== "all") {
    params.district_id = filter.kecamatanId;
  }

  if (
    filter.useRadiusFilter &&
    filter.radiusCenterLat !== null &&
    filter.radiusCenterLng !== null &&
    Number.isFinite(filter.radiusCenterLat) &&
    Number.isFinite(filter.radiusCenterLng) &&
    Number.isFinite(filter.radiusKm)
  ) {
    const radiusMeters = Math.round(filter.radiusKm * 1000);
    if (radiusMeters >= 1 && radiusMeters <= 100000) {
      params.center_lat = filter.radiusCenterLat;
      params.center_lng = filter.radiusCenterLng;
      params.radius_m = radiusMeters;
    }
  }

  return params;
}

export interface OperatorRegionsFetchResult {
  regions: KabupatenOption[];
  rawRegions: BackendOperatorRegion[];
  sourceMode: OperatorDataSourceMode;
}

export async function fetchOperatorRegions(
  signal?: AbortSignal
): Promise<OperatorRegionsFetchResult> {
  const response = await apiClient.get<{
    regions: BackendOperatorRegion[];
    sourceMode?: OperatorDataSourceMode;
  }>("/operator/regions", { signal });

  const rawRegions = Array.isArray(response.data?.regions)
    ? response.data.regions
    : [];
  const regions = mapBackendRegionsToKabupatenOptions(rawRegions);
  return {
    regions,
    rawRegions,
    sourceMode: response.data?.sourceMode ?? "live",
  };
}

export async function fetchOperatorDashboard(
  filter: RegionFilterState,
  signal?: AbortSignal,
  allowedRegions?: KabupatenOption[]
): Promise<OperatorDashboardSnapshot> {
  const response = await apiClient.get<OperatorDashboardSnapshot>(
    "/operator/dashboard",
    {
      params: buildMonitoringFilterParams(filter, allowedRegions),
      signal,
    }
  );
  return response.data;
}

export async function fetchOperatorMap(
  filter: RegionFilterState,
  options: {
    bbox?: string;
    zoom?: number;
    allowedRegions?: KabupatenOption[];
  } = {},
  signal?: AbortSignal
): Promise<OperatorMapSnapshot> {
  const params: Record<string, string | number> = {
    ...buildMonitoringFilterParams(filter, options.allowedRegions),
  };
  if (options.bbox && options.bbox.trim().length > 0) {
    params.bbox = options.bbox.trim();
  }
  if (options.zoom !== undefined && Number.isFinite(options.zoom)) {
    params.zoom = Math.max(0, Math.min(24, Math.round(options.zoom)));
  }

  const response = await apiClient.get<OperatorMapSnapshot>("/operator/map", {
    params,
    signal,
  });
  return response.data;
}

export async function fetchOperatorHazardLayers(
  signal?: AbortSignal
): Promise<OperatorHazardLayersSnapshot> {
  const response = await apiClient.get<OperatorHazardLayersSnapshot>(
    "/operator/hazard-layers",
    { signal }
  );
  return response.data;
}
