import { mapBackendDashboardToSnapshot } from "@/lib/api/mappers/operatorMappers";
import {
  handleBackendRouteError,
  jsonNoStore,
  parseFilterQueryFromUrl,
  toBackendFilterParams,
} from "@/lib/api/operatorBffHelpers";
import { backendRequest, isBackendConfigured } from "@/lib/api/server";
import { getLiveOperatorToken } from "@/lib/auth/session";
import { backendMonitoringDashboardPayloadSchema } from "@/lib/validation/operatorSchemas";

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

  const parsedQuery = parseFilterQueryFromUrl(request.url);
  if (!parsedQuery.ok) {
    return jsonNoStore({ message: parsedQuery.message }, 422);
  }

  try {
    const res = await backendRequest<unknown>({
      method: "GET",
      path: "/api/v1/operator/dashboard",
      operatorToken: token,
      params: toBackendFilterParams(parsedQuery.data),
      fallbackMessage: "Gagal memuat ringkasan dasbor operator.",
    });

    const parsedPayload = backendMonitoringDashboardPayloadSchema.safeParse(
      res.payload
    );
    if (!parsedPayload.success) {
      return jsonNoStore(
        { message: "Format ringkasan dasbor dari backend tidak valid." },
        502
      );
    }

    return jsonNoStore(
      mapBackendDashboardToSnapshot(parsedPayload.data, "live"),
      200
    );
  } catch (error: unknown) {
    return handleBackendRouteError(
      error,
      "Gagal memuat ringkasan dasbor operator."
    );
  }
}
