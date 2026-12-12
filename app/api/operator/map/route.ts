import { mapBackendMapToSnapshot } from "@/lib/api/mappers/operatorMappers";
import {
  handleBackendRouteError,
  jsonNoStore,
  parseMapQueryFromUrl,
  toBackendFilterParams,
} from "@/lib/api/operatorBffHelpers";
import {
  buildSimulationMapSnapshot,
  resolveSimulationScope,
  validateSimulationFilterScope,
} from "@/lib/api/operatorSimulation";
import { backendRequest, isBackendConfigured } from "@/lib/api/server";
import { getLiveOperatorToken, getOperatorSession } from "@/lib/auth/session";
import {
  backendMonitoringMapPayloadSchema,
  DEFAULT_BBOX_TUPLE,
  parseBboxString,
} from "@/lib/validation/operatorSchemas";

export async function GET(request: Request) {
  if (isBackendConfigured()) {
    const token = await getLiveOperatorToken(request);
    if (!token) {
      return jsonNoStore(
        { message: "Sesi operator tidak aktif atau tidak berwenang." },
        401
      );
    }

    const parsedQuery = parseMapQueryFromUrl(request.url);
    if (!parsedQuery.ok) {
      return jsonNoStore({ message: parsedQuery.message }, 422);
    }

    const bboxTuple = parseBboxString(parsedQuery.data.bbox) ?? DEFAULT_BBOX_TUPLE;
    const params: Record<string, string | number | undefined> = {
      ...toBackendFilterParams(parsedQuery.data),
      bbox: bboxTuple.join(","),
      zoom: parsedQuery.data.zoom,
    };

    try {
      const res = await backendRequest<unknown>({
        method: "GET",
        path: "/api/v1/operator/map",
        operatorToken: token,
        params,
        fallbackMessage: "Gagal memuat data peta pemantauan operator.",
      });

      const parsedPayload = backendMonitoringMapPayloadSchema.safeParse(
        res.payload
      );
      if (!parsedPayload.success) {
        return jsonNoStore(
          { message: "Format data peta dari backend tidak valid." },
          502
        );
      }

      return jsonNoStore(
        mapBackendMapToSnapshot(
          parsedPayload.data,
          parsedQuery.data.zoom,
          "live"
        ),
        200
      );
    } catch (error: unknown) {
      return handleBackendRouteError(
        error,
        "Gagal memuat data peta pemantauan operator."
      );
    }
  }

  const session = await getOperatorSession(request);
  if (!session || session.role !== "operator") {
    return jsonNoStore(
      { message: "Sesi operator tidak aktif atau tidak berwenang." },
      401
    );
  }

  const parsedQuery = parseMapQueryFromUrl(request.url);
  if (!parsedQuery.ok) {
    return jsonNoStore({ message: parsedQuery.message }, 422);
  }

  const scope = resolveSimulationScope(session.allowedKabupatenIds);
  const scopeError = validateSimulationFilterScope(parsedQuery.data, scope);
  if (scopeError) {
    return jsonNoStore({ message: scopeError.message }, scopeError.status);
  }

  const bboxTuple = parseBboxString(parsedQuery.data.bbox) ?? DEFAULT_BBOX_TUPLE;
  return jsonNoStore(
    buildSimulationMapSnapshot(
      parsedQuery.data,
      bboxTuple,
      parsedQuery.data.zoom,
      session,
      scope
    ),
    200
  );
}
