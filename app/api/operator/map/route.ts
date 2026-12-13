import { mapBackendMapToSnapshot } from "@/lib/api/mappers/operatorMappers";
import {
  handleBackendRouteError,
  jsonNoStore,
  parseMapQueryFromUrl,
  toBackendFilterParams,
} from "@/lib/api/operatorBffHelpers";
import { backendRequest, isBackendConfigured } from "@/lib/api/server";
import { getLiveOperatorToken } from "@/lib/auth/session";
import {
  backendMonitoringMapPayloadSchema,
  DEFAULT_BBOX_TUPLE,
  parseBboxString,
} from "@/lib/validation/operatorSchemas";

export async function GET(request: Request) {
  if (!isBackendConfigured()) {
    return jsonNoStore(
      { message: "Layanan backend belum dikonfigurasi." },
      503
    );
  }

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
