import { mapBackendDashboardToSnapshot } from "@/lib/api/mappers/operatorMappers";
import {
  handleBackendRouteError,
  jsonNoStore,
  parseFilterQueryFromUrl,
  toBackendFilterParams,
} from "@/lib/api/operatorBffHelpers";
import {
  buildSimulationDashboardSnapshot,
  resolveSimulationScope,
  validateSimulationFilterScope,
} from "@/lib/api/operatorSimulation";
import { backendRequest, isBackendConfigured } from "@/lib/api/server";
import { getLiveOperatorToken, getOperatorSession } from "@/lib/auth/session";
import { backendMonitoringDashboardPayloadSchema } from "@/lib/validation/operatorSchemas";

export async function GET(request: Request) {
  if (isBackendConfigured()) {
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

  const session = await getOperatorSession(request);
  if (!session || session.role !== "operator") {
    return jsonNoStore(
      { message: "Sesi operator tidak aktif atau tidak berwenang." },
      401
    );
  }

  const parsedQuery = parseFilterQueryFromUrl(request.url);
  if (!parsedQuery.ok) {
    return jsonNoStore({ message: parsedQuery.message }, 422);
  }

  const scope = resolveSimulationScope(session.allowedKabupatenIds);
  const scopeError = validateSimulationFilterScope(parsedQuery.data, scope);
  if (scopeError) {
    return jsonNoStore({ message: scopeError.message }, scopeError.status);
  }

  return jsonNoStore(
    buildSimulationDashboardSnapshot(parsedQuery.data, session, scope),
    200
  );
}
