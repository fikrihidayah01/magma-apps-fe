import { mapBackendFamilyDetailToOperatorDetail } from "@/lib/api/mappers/operatorMappers";
import {
  handleBackendRouteError,
  jsonNoStore,
  parseFilterQueryFromUrl,
  toBackendFilterParams,
} from "@/lib/api/operatorBffHelpers";
import { backendRequest, isBackendConfigured } from "@/lib/api/server";
import { getLiveOperatorToken } from "@/lib/auth/session";
import {
  backendMonitoringFamilyDetailPayloadSchema,
  operatorFamilyIdUuidSchema,
} from "@/lib/validation/operatorSchemas";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isBackendConfigured()) {
    return jsonNoStore(
      { message: "Layanan backend belum dikonfigurasi." },
      503
    );
  }

  const { id: rawId } = await context.params;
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
