import { mapBackendHazardLayersToSnapshot } from "@/lib/api/mappers/operatorMappers";
import { handleBackendRouteError, jsonNoStore } from "@/lib/api/operatorBffHelpers";
import { buildSimulationHazardLayersSnapshot } from "@/lib/api/operatorSimulation";
import { backendRequest, isBackendConfigured } from "@/lib/api/server";
import { getLiveOperatorToken, getOperatorSession } from "@/lib/auth/session";
import { backendHazardLayersPayloadSchema } from "@/lib/validation/operatorSchemas";

export async function GET(request: Request) {
  if (isBackendConfigured()) {
    const token = await getLiveOperatorToken(request);
    if (!token) {
      return jsonNoStore(
        { message: "Sesi operator tidak aktif atau tidak berwenang." },
        401
      );
    }

    try {
      const res = await backendRequest<unknown>({
        method: "GET",
        path: "/api/v1/operator/hazard-layers",
        operatorToken: token,
        fallbackMessage: "Gagal memuat layer bahaya operator.",
      });

      const parsedPayload = backendHazardLayersPayloadSchema.safeParse(
        res.payload
      );
      if (!parsedPayload.success) {
        return jsonNoStore(
          { message: "Format layer bahaya dari backend tidak valid." },
          502
        );
      }

      return jsonNoStore(
        mapBackendHazardLayersToSnapshot(parsedPayload.data, "live"),
        200
      );
    } catch (error: unknown) {
      return handleBackendRouteError(
        error,
        "Gagal memuat layer bahaya operator."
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

  return jsonNoStore(buildSimulationHazardLayersSnapshot(), 200);
}
