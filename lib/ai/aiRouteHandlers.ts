import { NextResponse } from "next/server";
import {
  generateBroadcastTemplate,
  generateEvacuationAnalysis,
  GeminiWrapperError,
  type GenerateContentFn,
} from "@/lib/ai/geminiClient";
import {
  BackendUnavailableError,
  checkTemplateDataReadiness,
  getDataContextAdapter,
  PiiLeakDetectedError,
  type DataContextAdapter,
} from "@/lib/ai/knowledgeAdapter";
import { isRegionInOperatorScope } from "@/lib/ai/aiScopeGuard";
import { BackendApiError, isBackendConfigured } from "@/lib/api/server";
import { NO_STORE_HEADERS } from "@/lib/auth/constants";
import { assertSameOrigin, OriginGuardError } from "@/lib/auth/originGuard";
import {
  getLiveOperatorToken,
  getOperatorSession,
  verifyLiveOperatorSession,
} from "@/lib/auth/session";
import {
  aiAnalyzeRequestSchema,
  aiTemplateRequestSchema,
} from "@/lib/validation/schemas";
import type { OperatorSession } from "@/types/cuak";

export { NO_STORE_HEADERS };

export interface AiRouteDeps {
  getSession?: (request?: Request) => Promise<OperatorSession | null>;
  getOperatorToken?: (request?: Request) => Promise<string | null>;
  dataAdapter?: DataContextAdapter;
  generateContentFn?: GenerateContentFn;
}

function errorJson(
  status: number,
  msg: string,
  extra?: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): NextResponse {
  const headers = extraHeaders
    ? { ...NO_STORE_HEADERS, ...extraHeaders }
    : NO_STORE_HEADERS;
  return NextResponse.json(
    { error: msg, message: msg, ...extra },
    { status, headers }
  );
}

async function authorizeOperatorPost(
  request: Request,
  deps?: AiRouteDeps
): Promise<
  | { session: OperatorSession; operatorToken?: string }
  | { response: NextResponse }
> {
  try {
    assertSameOrigin(request);
  } catch (error: unknown) {
    if (error instanceof OriginGuardError) {
      return { response: errorJson(403, error.message) };
    }
    return { response: errorJson(403, "Origin permintaan tidak diizinkan.") };
  }

  let session: OperatorSession | null = null;
  if (deps?.getSession) {
    session = await deps.getSession(request);
  } else if (isBackendConfigured()) {
    const result = await verifyLiveOperatorSession({ request });
    if (result.status === "unavailable") {
      return {
        response: errorJson(
          503,
          "Layanan verifikasi sesi backend sedang tidak tersedia."
        ),
      };
    }
    if (result.status === "unauthenticated") {
      return {
        response: errorJson(401, "Sesi operator tidak aktif atau belum login."),
      };
    }
    session = result.session;
  } else {
    session = await getOperatorSession(request);
  }

  if (!session) {
    return {
      response: errorJson(401, "Sesi operator tidak aktif atau belum login."),
    };
  }
  if (session.role !== "operator") {
    return {
      response: errorJson(
        403,
        "Akses ditolak: hanya akun operator resmi yang berwenang."
      ),
    };
  }

  const rawToken = deps?.getOperatorToken
    ? await deps.getOperatorToken(request)
    : await getLiveOperatorToken(request);

  return {
    session,
    operatorToken: rawToken?.trim() ? rawToken.trim() : undefined,
  };
}

function mapAiErrorToResponse(error: unknown): NextResponse {
  if (error instanceof BackendUnavailableError) {
    return errorJson(503, error.message);
  }
  if (error instanceof BackendApiError) {
    const mappedStatus =
      error.status === 400 ||
      error.status === 401 ||
      error.status === 403 ||
      error.status === 422 ||
      error.status === 429 ||
      error.status === 503
        ? error.status
        : error.status >= 500
          ? 502
          : error.status;
    const retryHeaders = error.retryAfter
      ? { "Retry-After": error.retryAfter }
      : undefined;
    return errorJson(mappedStatus, error.message, undefined, retryHeaders);
  }
  if (error instanceof PiiLeakDetectedError) {
    return errorJson(
      500,
      "Pengiriman ke layanan AI diblokir oleh pemeriksaan privasi internal."
    );
  }
  if (error instanceof GeminiWrapperError) {
    if (error.status === 500) {
      return errorJson(
        500,
        "Pengiriman ke layanan AI diblokir oleh pemeriksaan privasi internal."
      );
    }
    return errorJson(error.status, error.message);
  }
  return errorJson(
    500,
    "Terjadi kesalahan internal pada layanan asisten AI; alur broadcast manual tetap tersedia."
  );
}

export async function handlePostAiAnalyze(
  request: Request,
  deps?: AiRouteDeps
): Promise<NextResponse> {
  const auth = await authorizeOperatorPost(request, deps);
  if ("response" in auth) {
    return auth.response;
  }
  const { session, operatorToken } = auth;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorJson(400, "Payload permintaan analisis AI tidak valid.");
  }

  const parsed = aiAnalyzeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return errorJson(
      400,
      parsed.error.issues[0]?.message ?? "Validasi permintaan analisis AI gagal."
    );
  }

  const input = parsed.data;

  try {
    const adapter = deps?.dataAdapter ?? getDataContextAdapter();
    const scopeCheck = await isRegionInOperatorScope(
      input,
      session,
      adapter.mode === "live",
      operatorToken
    );
    if (!scopeCheck.allowed) {
      return errorJson(
        403,
        "Wilayah yang dipilih berada di luar cakupan izin operator."
      );
    }

    const knowledge = await adapter.getRegionSnapshot({
      allowedKabupatenIds: session.allowedKabupatenIds,
      kabupatenId: input.kabupatenId,
      kecamatanId: input.kecamatanId,
      useRadiusFilter: input.useRadiusFilter,
      radiusKm: input.radiusKm,
      radiusCenterLat: input.radiusCenterLat,
      radiusCenterLng: input.radiusCenterLng,
      faultMode: input.faultMode,
      operatorToken,
      kabupatenLevel: scopeCheck.kabupatenLevel,
      allowedCityIds: scopeCheck.allowedCityIds,
      districtIds: scopeCheck.districtIds,
      districtNamesById: scopeCheck.districtNamesById,
    });

    const analysis = await generateEvacuationAnalysis(
      knowledge,
      deps?.generateContentFn
    );

    return NextResponse.json(
      {
        analysis,
        knowledgeSummary: {
          regionLabel: knowledge.regionLabel,
          dataSourceMode: knowledge.dataSourceMode,
          magmaAvailable: knowledge.magmaAvailable,
          poskoCount: knowledge.poskoList.length,
          verifiedPoskoCount: knowledge.poskoList.filter(
            (p) => p.verificationStatus === "verified"
          ).length,
          telemetryUnavailable: knowledge.telemetryUnavailable,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    return mapAiErrorToResponse(error);
  }
}

export async function handlePostAiTemplate(
  request: Request,
  deps?: AiRouteDeps
): Promise<NextResponse> {
  const auth = await authorizeOperatorPost(request, deps);
  if ("response" in auth) {
    return auth.response;
  }
  const { session, operatorToken } = auth;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorJson(400, "Payload permintaan template AI tidak valid.");
  }

  const parsed = aiTemplateRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return errorJson(
      400,
      parsed.error.issues[0]?.message ?? "Validasi permintaan template AI gagal."
    );
  }

  const input = parsed.data;

  try {
    const adapter = deps?.dataAdapter ?? getDataContextAdapter();
    const scopeCheck = await isRegionInOperatorScope(
      input,
      session,
      adapter.mode === "live",
      operatorToken
    );
    if (!scopeCheck.allowed) {
      return errorJson(
        403,
        "Wilayah yang dipilih berada di luar cakupan izin operator."
      );
    }

    const knowledge = await adapter.getRegionSnapshot({
      allowedKabupatenIds: session.allowedKabupatenIds,
      kabupatenId: input.kabupatenId,
      kecamatanId: input.kecamatanId,
      useRadiusFilter: input.useRadiusFilter,
      radiusKm: input.radiusKm,
      radiusCenterLat: input.radiusCenterLat,
      radiusCenterLng: input.radiusCenterLng,
      faultMode: input.faultMode,
      operatorToken,
      kabupatenLevel: scopeCheck.kabupatenLevel,
      allowedCityIds: scopeCheck.allowedCityIds,
      districtIds: scopeCheck.districtIds,
      districtNamesById: scopeCheck.districtNamesById,
    });

    const readiness = checkTemplateDataReadiness(knowledge, input.category);
    if (!readiness.ready) {
      return errorJson(422, readiness.message, {
        code: "MISSING_REQUIRED_DATA",
        missingFields: readiness.missingFields,
      });
    }

    const template = await generateBroadcastTemplate(
      knowledge,
      input.category,
      deps?.generateContentFn
    );

    return NextResponse.json(
      { template },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    return mapAiErrorToResponse(error);
  }
}
