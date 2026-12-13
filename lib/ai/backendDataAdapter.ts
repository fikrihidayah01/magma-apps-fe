import {
  buildMonitoringFilterParams,
  mapLiveHazards,
  resolveLiveDistrictName,
  resolveLiveRegionLabel,
  sanitizeNonPiiText,
} from "@/lib/ai/backendDataMappers";
import {
  assertNoPiiInString,
  BackendUnavailableError,
  type DataContextAdapter,
  type RegionContextInput,
} from "@/lib/ai/knowledgeContracts";
import { findRegionForCoordinate } from "@/lib/api/mappers/operatorGeoJsonHelpers";
import { mapHazardExposure } from "@/lib/api/mappers/operatorMappers";
import {
  BackendApiError,
  backendRequest,
  isBackendConfigured,
} from "@/lib/api/server";
import {
  backendHazardLayersPayloadSchema,
  backendMonitoringDashboardPayloadSchema,
  backendMonitoringMapPayloadSchema,
  type BackendMonitoringMapFeature,
  type BackendMonitoringMapPayload,
} from "@/lib/validation/operatorSchemas";
import {
  piiSafeDynamicKnowledgeSchema,
  type PiiSafeDynamicKnowledge,
} from "@/lib/validation/schemas";

export { buildMonitoringFilterParams };

const DEFAULT_REGION_INPUT: RegionContextInput = {
  allowedKabupatenIds: [],
  kabupatenId: "all",
  kecamatanId: "all",
  useRadiusFilter: false,
  radiusKm: 10,
  radiusCenterLat: null,
  radiusCenterLng: null,
};

function buildMapRequestParams(
  resolvedInput: RegionContextInput,
  filterParams: Record<string, string | number>
): Record<string, string | number> {
  let bbox = "-180,-90,180,90";
  if (
    resolvedInput.useRadiusFilter &&
    resolvedInput.radiusCenterLat !== null &&
    resolvedInput.radiusCenterLng !== null &&
    Number.isFinite(resolvedInput.radiusCenterLat) &&
    Number.isFinite(resolvedInput.radiusCenterLng) &&
    Number.isFinite(resolvedInput.radiusKm)
  ) {
    const latDelta = Math.max(0.01, (resolvedInput.radiusKm * 1.15) / 111.32);
    const cosLat = Math.max(
      0.2,
      Math.cos((resolvedInput.radiusCenterLat * Math.PI) / 180)
    );
    const lngDelta = Math.max(0.01, latDelta / cosLat);
    const west = Math.max(
      -180,
      Number((resolvedInput.radiusCenterLng - lngDelta).toFixed(5))
    );
    const south = Math.max(
      -90,
      Number((resolvedInput.radiusCenterLat - latDelta).toFixed(5))
    );
    const east = Math.min(
      180,
      Number((resolvedInput.radiusCenterLng + lngDelta).toFixed(5))
    );
    const north = Math.min(
      90,
      Number((resolvedInput.radiusCenterLat + latDelta).toFixed(5))
    );
    if (west < east && south < north) {
      bbox = `${west},${south},${east},${north}`;
    }
  }
  return { ...filterParams, zoom: 12, bbox };
}

export class BackendDataAdapter implements DataContextAdapter {
  readonly mode = "live" as const;
  private readonly requestFn: typeof backendRequest;

  constructor(deps?: { requestFn?: typeof backendRequest }) {
    this.requestFn = deps?.requestFn ?? backendRequest;
  }

  async getRegionSnapshot(
    input?: RegionContextInput
  ): Promise<PiiSafeDynamicKnowledge> {
    if (!isBackendConfigured()) {
      throw new BackendUnavailableError(
        "BACKEND_API_URL belum dikonfigurasi untuk mode data live."
      );
    }

    const resolvedInput = input ?? DEFAULT_REGION_INPUT;
    const token = resolvedInput.operatorToken?.trim();
    if (!token) {
      throw new BackendApiError(
        401,
        "Sesi operator tidak aktif atau token backend tidak tersedia."
      );
    }

    const filterParams = buildMonitoringFilterParams(resolvedInput);
    const mapParams = buildMapRequestParams(resolvedInput, filterParams);

    const requestWithDistrictRetry = async (
      path: string,
      baseParams: Record<string, string | number>,
      fallbackMessage: string
    ): Promise<unknown> => {
      try {
        const res = await this.requestFn<unknown>({
          method: "GET",
          path,
          params: baseParams,
          operatorToken: token,
          fallbackMessage,
        });
        return res.payload;
      } catch (error: unknown) {
        const canRetryAsDistrict =
          error instanceof BackendApiError &&
          error.status === 403 &&
          typeof filterParams.city_id === "string" &&
          resolvedInput.kecamatanId === "all" &&
          resolvedInput.allowedKabupatenIds.includes(resolvedInput.kabupatenId) &&
          resolvedInput.kabupatenLevel !== "city" &&
          !resolvedInput.allowedCityIds?.includes(resolvedInput.kabupatenId);
        if (!canRetryAsDistrict) throw error;
        const retryParams: Record<string, string | number> = {
          ...baseParams,
          district_id: resolvedInput.kabupatenId,
        };
        delete retryParams.city_id;
        const retryRes = await this.requestFn<unknown>({
          method: "GET",
          path,
          params: retryParams,
          operatorToken: token,
          fallbackMessage,
        });
        return retryRes.payload;
      }
    };

    const fetchMapBestEffort =
      async (): Promise<BackendMonitoringMapPayload | null> => {
        try {
          const raw = await requestWithDistrictRetry(
            "/api/v1/operator/map",
            mapParams,
            "Gagal memuat peta sebaran operator dari backend."
          );
          const parsed = backendMonitoringMapPayloadSchema.safeParse(raw);
          return parsed.success ? parsed.data : null;
        } catch (error: unknown) {
          if (
            error instanceof BackendApiError &&
            (error.status === 401 || error.status === 403 || error.status === 503)
          ) {
            throw error;
          }
          return null;
        }
      };

    let dashboardRaw: unknown;
    let hazardsRaw: unknown;
    let mapPayload: BackendMonitoringMapPayload | null = null;
    try {
      const [dashPayload, hazardsRes, resolvedMap] = await Promise.all([
        requestWithDistrictRetry(
          "/api/v1/operator/dashboard",
          filterParams,
          "Gagal memuat ringkasan dashboard operator dari backend."
        ),
        this.requestFn<unknown>({
          method: "GET",
          path: "/api/v1/operator/hazard-layers",
          operatorToken: token,
          fallbackMessage: "Gagal memuat data bahaya MAGMA dari backend.",
        }),
        fetchMapBestEffort(),
      ]);
      dashboardRaw = dashPayload;
      hazardsRaw = hazardsRes.payload;
      mapPayload = resolvedMap;
    } catch (error: unknown) {
      if (error instanceof BackendApiError && error.status === 503) {
        throw new BackendUnavailableError(error.message);
      }
      throw error;
    }

    const parsedDashboard =
      backendMonitoringDashboardPayloadSchema.safeParse(dashboardRaw);
    const parsedHazards =
      backendHazardLayersPayloadSchema.safeParse(hazardsRaw);
    if (!parsedDashboard.success || !parsedHazards.success) {
      throw new BackendApiError(
        502,
        "Format respons data backend tidak sesuai kontrak."
      );
    }

    const dashboard = parsedDashboard.data;
    const hazardLayers = parsedHazards.data;

    const regionNamesById: Record<string, string> = {};
    const districtNamesById: Record<string, string> = {
      ...(resolvedInput.districtNamesById ?? {}),
    };
    if (mapPayload) {
      for (const region of mapPayload.regions) {
        const cleanName = sanitizeNonPiiText(region.name);
        if (cleanName) {
          regionNamesById[region.id] = cleanName;
          if (region.level === "district" && !districtNamesById[region.id]) {
            districtNamesById[region.id] = cleanName;
          }
        }
      }
    }

    const magmaAvailable = hazardLayers.feeds.some(
      (feed) => feed.status !== "unavailable"
    );
    const magmaHazards = magmaAvailable
      ? mapLiveHazards(
          hazardLayers.feeds,
          resolvedInput,
          dashboard.as_of,
          regionNamesById
        )
      : [];

    let sosWithStaleGpsCount = 0;
    let exposedUsers = 0;
    let outsideZoneUsers = 0;
    let unknownRiskUsers = dashboard.kpi.users;
    const exposedByDistrict: Record<string, number> = {};

    if (mapPayload) {
      const uniqueFeatures = new Map<string, BackendMonitoringMapFeature>();
      for (const feature of mapPayload.members.features) {
        if (!uniqueFeatures.has(feature.properties.user_id)) {
          uniqueFeatures.set(feature.properties.user_id, feature);
        }
      }
      if (uniqueFeatures.size > 0) {
        let mapUnknownRiskUsers = 0;
        for (const feature of uniqueFeatures.values()) {
          if (
            feature.properties.safety_status === "sos" &&
            feature.properties.location_freshness === "stale"
          ) {
            sosWithStaleGpsCount += 1;
          }
          const exposure = mapHazardExposure(feature.properties.hazard_exposure);
          if (exposure === "exposed") {
            exposedUsers += 1;
            const [lng, lat] = feature.geometry.coordinates;
            const matched = findRegionForCoordinate(lat, lng, mapPayload.regions);
            if (matched) {
              exposedByDistrict[matched.id] =
                (exposedByDistrict[matched.id] ?? 0) + 1;
            }
          } else if (exposure === "outside_mapped_zone") {
            outsideZoneUsers += 1;
          } else {
            mapUnknownRiskUsers += 1;
          }
        }
        sosWithStaleGpsCount = Math.min(dashboard.kpi.sos, sosWithStaleGpsCount);
        const unmappedUsers = Math.max(0, dashboard.kpi.users - uniqueFeatures.size);
        unknownRiskUsers = mapUnknownRiskUsers + unmappedUsers;
      }
    }

    const kecamatanBreakdown = Object.entries(dashboard.districts).map(
      ([districtId, counts]) => ({
        kecamatanName: resolveLiveDistrictName(districtId, districtNamesById),
        totalUsers: counts.users,
        sosCount: counts.sos,
        unconfirmedCount: counts.unconfirmed,
        safeCount: counts.safe,
        staleGpsCount: counts.gps_stale,
        exposedCount: exposedByDistrict[districtId] ?? 0,
      })
    );

    const snapshot: PiiSafeDynamicKnowledge = {
      dataSourceMode: "live_backend",
      regionLabel: resolveLiveRegionLabel(resolvedInput, regionNamesById),
      radiusFilterSummary: {
        active: resolvedInput.useRadiusFilter,
        radiusKm: resolvedInput.useRadiusFilter ? resolvedInput.radiusKm : null,
      },
      magmaAvailable,
      magmaHazards,
      aggregateStats: {
        totalUniqueUsers: dashboard.kpi.users,
        totalFamiliesInScope: dashboard.kpi.families,
        sosUsers: dashboard.kpi.sos,
        sosWithStaleGpsCount,
        unconfirmedUsers: dashboard.kpi.unconfirmed,
        safeUsers: dashboard.kpi.safe,
        currentGpsUsers: Math.max(0, dashboard.kpi.users - dashboard.kpi.gps_stale),
        staleGpsUsers: dashboard.kpi.gps_stale,
        unavailableGpsUsers: Math.max(0, dashboard.location_unknown ?? 0),
        exposedUsers,
        outsideZoneUsers,
        unknownRiskUsers,
        // Go BE exposes GPS recorded_at on /operator/families/{id} only, not check-in timestamps.
        latestCheckInAt: null,
      },
      kecamatanBreakdown,
      // Go BE currently has no verified evacuation posko/route endpoint.
      poskoList: [],
      telemetryUnavailable: dashboard.kpi.users === 0,
    };

    const validated = piiSafeDynamicKnowledgeSchema.parse(snapshot);
    assertNoPiiInString(JSON.stringify(validated));
    return validated;
  }
}
