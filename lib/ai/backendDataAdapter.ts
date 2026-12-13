import {
  buildMonitoringFilterParams,
  mapLiveHazards,
  resolveLiveDistrictName,
  resolveLiveRegionLabel,
} from "@/lib/ai/backendDataMappers";
import {
  assertNoPiiInString,
  BackendUnavailableError,
  type DataContextAdapter,
  type RegionContextInput,
} from "@/lib/ai/knowledgeContracts";
import {
  BackendApiError,
  backendRequest,
  isBackendConfigured,
} from "@/lib/api/server";
import { OPERATIONAL_REGIONS } from "@/lib/data/operatorRegions";
import {
  backendHazardLayersPayloadSchema,
  backendMonitoringDashboardPayloadSchema,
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
  radiusCenterLat: 0,
  radiusCenterLng: 0,
};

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
    const fetchDashboard = async (): Promise<unknown> => {
      try {
        const res = await this.requestFn<unknown>({
          method: "GET",
          path: "/api/v1/operator/dashboard",
          params: filterParams,
          operatorToken: token,
          fallbackMessage: "Gagal memuat ringkasan dashboard operator dari backend.",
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
          !OPERATIONAL_REGIONS.some((r) => r.id === resolvedInput.kabupatenId);
        if (!canRetryAsDistrict) throw error;
        const retryParams: Record<string, string | number> = {
          ...filterParams,
          district_id: resolvedInput.kabupatenId,
        };
        delete retryParams.city_id;
        const retryRes = await this.requestFn<unknown>({
          method: "GET",
          path: "/api/v1/operator/dashboard",
          params: retryParams,
          operatorToken: token,
          fallbackMessage: "Gagal memuat ringkasan dashboard operator dari backend.",
        });
        return retryRes.payload;
      }
    };

    let dashboardRaw: unknown;
    let hazardsRaw: unknown;
    try {
      const [dashPayload, hazardsRes] = await Promise.all([
        fetchDashboard(),
        this.requestFn<unknown>({
          method: "GET",
          path: "/api/v1/operator/hazard-layers",
          operatorToken: token,
          fallbackMessage: "Gagal memuat data bahaya MAGMA dari backend.",
        }),
      ]);
      dashboardRaw = dashPayload;
      hazardsRaw = hazardsRes.payload;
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
    const magmaAvailable = hazardLayers.feeds.some(
      (feed) => feed.status !== "unavailable"
    );
    const magmaHazards = magmaAvailable
      ? mapLiveHazards(hazardLayers.feeds, resolvedInput, dashboard.as_of)
      : [];

    const kecamatanBreakdown = Object.entries(dashboard.districts).map(
      ([districtId, counts]) => ({
        kecamatanName: resolveLiveDistrictName(
          districtId,
          resolvedInput.districtNamesById
        ),
        totalUsers: counts.users,
        sosCount: counts.sos,
        unconfirmedCount: counts.unconfirmed,
        safeCount: counts.safe,
        staleGpsCount: counts.gps_stale,
        exposedCount: 0,
      })
    );

    const snapshot: PiiSafeDynamicKnowledge = {
      dataSourceMode: "live_backend",
      regionLabel: resolveLiveRegionLabel(resolvedInput),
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
        sosWithStaleGpsCount: 0,
        unconfirmedUsers: dashboard.kpi.unconfirmed,
        safeUsers: dashboard.kpi.safe,
        currentGpsUsers: Math.max(0, dashboard.kpi.users - dashboard.kpi.gps_stale),
        staleGpsUsers: dashboard.kpi.gps_stale,
        unavailableGpsUsers: Math.max(0, dashboard.location_unknown ?? 0),
        exposedUsers: 0,
        outsideZoneUsers: 0,
        unknownRiskUsers: dashboard.kpi.users,
        latestCheckInAt: null,
      },
      kecamatanBreakdown,
      poskoList: [],
      telemetryUnavailable: dashboard.kpi.users === 0,
    };

    const validated = piiSafeDynamicKnowledgeSchema.parse(snapshot);
    assertNoPiiInString(JSON.stringify(validated));
    return validated;
  }
}
