import { mapBackendFamilyDetailToOperatorDetail } from "@/lib/api/mappers/operatorMappers";
import {
  handleBackendRouteError,
  jsonNoStore,
  parseFilterQueryFromUrl,
  toBackendFilterParams,
} from "@/lib/api/operatorBffHelpers";
import {
  buildSimulationFamilyDetail,
  resolveSimulationScope,
  validateSimulationFilterScope,
} from "@/lib/api/operatorSimulation";
import { backendRequest, isBackendConfigured } from "@/lib/api/server";
import { getLiveOperatorToken, getOperatorSession } from "@/lib/auth/session";
import {
  backendMonitoringFamilyDetailPayloadSchema,
  operatorFamilyIdSimSchema,
  operatorFamilyIdUuidSchema,
} from "@/lib/validation/operatorSchemas";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;

  if (isBackendConfigured()) {
    const token = await getLiveOperatorToken(request);
    if (!token) {
      return jsonNoStore(
        { message: "Sesi operator tidak aktif atau tidak berwenang." },
        401
      );
    }

    const parsedId = operatorFamilyIdUuidSchema.safeParse(rawId);
    if (!parsedId.success) {
      return jsonNoStore(
        {
          message:
            parsedId.error.issues[0]?.message ??
            "ID keluarga harus berupa UUID yang valid.",
        },
        422
      );
    }

    const parsedQuery = parseFilterQueryFromUrl(request.url);
    if (!parsedQuery.ok) {
      return jsonNoStore({ message: parsedQuery.message }, 422);
    }

    try {
      const res = await backendRequest<unknown>({
        method: "GET",
        path: `/api/v1/operator/families/${parsedId.data}`,
        operatorToken: token,
        params: toBackendFilterParams(parsedQuery.data),
        fallbackMessage: "Gagal memuat detail Family Circle.",
      });

      const parsedPayload =
        backendMonitoringFamilyDetailPayloadSchema.safeParse(res.payload);
      if (!parsedPayload.success) {
        return jsonNoStore(
          { message: "Format detail Family Circle dari backend tidak valid." },
          502
        );
      }

      return jsonNoStore(
        mapBackendFamilyDetailToOperatorDetail(parsedPayload.data, [], "live"),
        200
      );
    } catch (error: unknown) {
      return handleBackendRouteError(
        error,
        "Gagal memuat detail Family Circle."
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

  const parsedId = operatorFamilyIdSimSchema.safeParse(rawId);
  if (!parsedId.success) {
    return jsonNoStore(
      {
        message:
          parsedId.error.issues[0]?.message ?? "Format ID keluarga tidak valid.",
      },
      422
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

  const detail = buildSimulationFamilyDetail(
    parsedId.data,
    parsedQuery.data,
    session,
    scope
  );
  if (!detail) {
    return jsonNoStore(
      {
        message:
          "Family Circle tidak ditemukan atau berada di luar cakupan operator.",
      },
      404
    );
  }

  return jsonNoStore(detail, 200);
}
